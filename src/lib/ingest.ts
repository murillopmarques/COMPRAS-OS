import type { Platform, Prisma, Purchase, Source } from "@prisma/client";
import { prisma } from "./db";
import { extractPurchase, type Extraction, type OpenRequest } from "./ai";
import { adminIds, buyerIds, logEvent, notifyUsers, receiverIds } from "./notify";
import { getSettings } from "./settings";
import { fmtDelivery } from "./format";

function parseDate(s: string | null | undefined) {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  return new Date(`${s}T12:00:00-03:00`);
}

export async function openRequests(): Promise<OpenRequest[]> {
  const reqs = await prisma.request.findMany({
    where: { status: "PENDENTE" },
    include: { requester: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
  return reqs.map((r) => ({
    id: r.id,
    osNumber: r.osNumber,
    part: r.part,
    model: r.model,
    quantity: r.quantity,
    requester: r.requester.name,
    createdAt: r.createdAt,
  }));
}

type IngestInput = {
  source: Source;
  actorId?: string | null; // quem enviou (print) — null para e-mail
  forceRequestId?: string | null; // print enviado a partir de uma solicitação específica
  image?: { data: Buffer; mime: "image/jpeg" };
  email?: { subject: string; from: string; text: string; messageId?: string | null };
  extraction?: Extraction; // já extraído (testes / reprocessamento)
};

export type IngestResult =
  | { kind: "created" | "updated"; purchaseId: string; linked: number; extraction: Extraction }
  | { kind: "ignored"; reason: string; extraction?: Extraction };

/** Lê um print ou e-mail com IA e cria/atualiza a compra correspondente. */
export async function ingest(input: IngestInput): Promise<IngestResult> {
  if (input.email?.messageId) {
    const dup = await prisma.purchase.findUnique({ where: { emailMessageId: input.email.messageId } });
    if (dup) return { kind: "ignored", reason: "e-mail já processado" };
  }
  const open = await openRequests();
  const ex = input.extraction ?? (await extractPurchase({ image: input.image, email: input.email }, open));

  if (ex.tipo === "outro" && input.source === "EMAIL") return { kind: "ignored", reason: "e-mail não é de pedido", extraction: ex };

  const platform = ex.plataforma as Platform;
  const existing = ex.numero_pedido
    ? await prisma.purchase.findFirst({ where: { platform, orderNumber: ex.numero_pedido }, orderBy: { createdAt: "desc" } })
    : null;

  if (existing) return updateExisting(existing, ex, input);
  if (ex.tipo === "cancelamento" || ex.tipo === "entrega") {
    return { kind: "ignored", reason: `${ex.tipo} de pedido não cadastrado (${ex.numero_pedido ?? "sem número"})`, extraction: ex };
  }
  return createPurchase(ex, input, open);
}

async function createPurchase(ex: Extraction, input: IngestInput, open: OpenRequest[]): Promise<IngestResult> {
  const settings = await getSettings();
  const openIds = new Set(open.map((r) => r.id));
  const used = new Set<string>();

  const items = ex.itens.length
    ? ex.itens
    : [{ descricao: "Item não identificado", quantidade: 1, preco_unitario: null, solicitacao_id: null, confianca: 0 }];

  const itemData: Prisma.PurchaseItemCreateWithoutPurchaseInput[] = items.map((it) => {
    const ok =
      it.solicitacao_id && openIds.has(it.solicitacao_id) && !used.has(it.solicitacao_id) && it.confianca >= settings.autoLinkMinConfidence;
    if (ok) used.add(it.solicitacao_id!);
    return {
      description: it.descricao,
      quantity: it.quantidade || 1,
      unitPrice: it.preco_unitario ?? undefined,
      confidence: it.confianca,
      request: ok ? { connect: { id: it.solicitacao_id! } } : undefined,
    };
  });

  // Print enviado de dentro de uma solicitação: garante o vínculo com ela.
  if (input.forceRequestId && openIds.has(input.forceRequestId) && !used.has(input.forceRequestId)) {
    const free = itemData.find((d) => !d.request) ?? (itemData.length === 1 ? itemData[0] : undefined);
    if (free) {
      if (free.request?.connect?.id) used.delete(free.request.connect.id);
      free.request = { connect: { id: input.forceRequestId } };
      free.confidence = 100;
      used.add(input.forceRequestId);
    }
  }

  let buyerId = input.actorId ?? null;
  if (!buyerId) {
    const buyers = await buyerIds();
    if (buyers.length === 1) buyerId = buyers[0];
  }

  const shipped = ex.tipo === "envio";
  const purchase = await prisma.purchase.create({
    data: {
      platform: ex.plataforma as Platform,
      orderNumber: ex.numero_pedido,
      seller: ex.vendedor,
      total: ex.total ?? undefined,
      shipping: ex.frete ?? undefined,
      purchasedAt: parseDate(ex.data_compra) ?? new Date(),
      deliveryFrom: parseDate(ex.previsao_entrega_inicio),
      deliveryTo: parseDate(ex.previsao_entrega_fim),
      deliveryText: ex.previsao_texto,
      trackingCode: ex.codigo_rastreio,
      notes: ex.observacoes,
      source: input.source,
      extraction: ex as unknown as Prisma.InputJsonValue,
      emailSubject: input.email?.subject,
      emailMessageId: input.email?.messageId || undefined,
      status: used.size === 0 ? "A_VINCULAR" : shipped ? "A_CAMINHO" : "COMPRADO",
      buyerId,
      items: { create: itemData },
      attachments: input.image ? { create: { kind: "PRINT", mime: input.image.mime, data: new Uint8Array(input.image.data) } } : undefined,
    },
  });

  const origin = input.source === "EMAIL" ? "por e-mail" : input.source === "PRINT" ? "por print" : "manualmente";
  await logEvent(`Compra registrada ${origin}${ex.numero_pedido ? ` (pedido ${ex.numero_pedido})` : ""}`, {
    userId: input.actorId,
    purchaseId: purchase.id,
  });

  if (used.size) {
    await onRequestsLinked(purchase.id, [...used], input.actorId ?? null, shipped ? "A_CAMINHO" : "COMPRADO");
  }
  const unlinkedCount = itemData.filter((d) => !d.request).length;
  if (unlinkedCount > 0) {
    const who = input.actorId ? [input.actorId] : await buyerIds();
    await notifyUsers(who, {
      title: used.size === 0 ? "Compra sem OS vinculada" : "Compra com item sem OS",
      body: `${items[0].descricao.slice(0, 80)} — toque para vincular à OS.`,
      url: `/compras/${purchase.id}`,
    });
  } else if (input.source === "EMAIL") {
    await notifyUsers(await buyerIds(), {
      title: "Compra registrada automaticamente",
      body: `${items[0].descricao.slice(0, 80)} — confira o vínculo com a OS.`,
      url: `/compras/${purchase.id}`,
    });
  }
  return { kind: "created", purchaseId: purchase.id, linked: used.size, extraction: ex };
}

async function updateExisting(p: Purchase, ex: Extraction, input: IngestInput): Promise<IngestResult> {
  const data: Prisma.PurchaseUpdateInput = {};
  const from = parseDate(ex.previsao_entrega_inicio);
  const to = parseDate(ex.previsao_entrega_fim);
  if (from) data.deliveryFrom = from;
  if (to) data.deliveryTo = to;
  if (ex.previsao_texto) data.deliveryText = ex.previsao_texto;
  if (ex.codigo_rastreio) data.trackingCode = ex.codigo_rastreio;
  if (!p.seller && ex.vendedor) data.seller = ex.vendedor;
  if (!p.total && ex.total) data.total = ex.total;
  if (input.image) data.attachments = { create: { kind: "PRINT", mime: input.image.mime, data: new Uint8Array(input.image.data) } };

  const requestIds = (await prisma.purchaseItem.findMany({ where: { purchaseId: p.id, requestId: { not: null } } })).map(
    (i) => i.requestId!,
  );
  const reqs = await prisma.request.findMany({ where: { id: { in: requestIds } } });
  const requesters = reqs.map((r) => r.requesterId);
  const os = [...new Set(reqs.map((r) => r.osNumber))].join(", ");

  if (ex.tipo === "envio" && (p.status === "COMPRADO" || p.status === "A_VINCULAR")) {
    if (p.status === "COMPRADO") data.status = "A_CAMINHO";
    await prisma.request.updateMany({ where: { id: { in: requestIds }, status: "COMPRADO" }, data: { status: "A_CAMINHO" } });
    await notifyUsers(requesters, {
      title: `Peça enviada${os ? ` — OS ${os}` : ""}`,
      body: `Previsão: ${fmtDelivery(from ?? p.deliveryFrom, to ?? p.deliveryTo, ex.previsao_texto ?? p.deliveryText)}`,
      url: `/compras/${p.id}`,
    });
    await logEvent("Pedido enviado pelo vendedor", { purchaseId: p.id });
  } else if (ex.tipo === "entrega" && p.status !== "CHEGOU") {
    await notifyUsers(await receiverIds(), {
      title: "Transportadora diz que entregou",
      body: `Pedido ${p.orderNumber ?? p.number}${os ? ` (OS ${os})` : ""} — confirme se chegou na loja.`,
      url: `/compras/${p.id}`,
    });
    await logEvent("Loja informou que o pedido foi entregue", { purchaseId: p.id });
  } else if (ex.tipo === "cancelamento" && p.status !== "CANCELADO") {
    data.status = "CANCELADO";
    await prisma.purchaseItem.updateMany({ where: { purchaseId: p.id }, data: { requestId: null } });
    await prisma.request.updateMany({ where: { id: { in: requestIds } }, data: { status: "PENDENTE", lastReminderAt: null } });
    await notifyUsers([...requesters, ...(await buyerIds()), ...(await adminIds())], {
      title: `Pedido CANCELADO${os ? ` — OS ${os}` : ""}`,
      body: "A peça voltou para a fila de compra.",
      url: `/compras/${p.id}`,
    });
    await logEvent("Pedido cancelado pela loja — solicitações voltaram para pendente", { purchaseId: p.id });
  } else {
    await logEvent(input.image ? "Print adicionado à compra" : "Compra atualizada por e-mail", {
      purchaseId: p.id,
      userId: input.actorId,
    });
  }
  if (Object.keys(data).length) await prisma.purchase.update({ where: { id: p.id }, data });
  return { kind: "updated", purchaseId: p.id, linked: requestIds.length, extraction: ex };
}

/** Efeitos de vincular solicitações a uma compra: muda status e avisa técnico + admins. */
export async function onRequestsLinked(
  purchaseId: string,
  requestIds: string[],
  actorId: string | null,
  status: "COMPRADO" | "A_CAMINHO" = "COMPRADO",
) {
  if (!requestIds.length) return;
  const purchase = await prisma.purchase.findUniqueOrThrow({ where: { id: purchaseId } });
  const reqs = await prisma.request.findMany({ where: { id: { in: requestIds } } });
  const admins = await adminIds();
  for (const r of reqs) {
    if (r.status === "PENDENTE" || r.status === "COMPRADO" || r.status === "A_CAMINHO") {
      await prisma.request.update({ where: { id: r.id }, data: { status } });
    }
    await logEvent(`Vinculada à compra #${purchase.number}${purchase.orderNumber ? ` (pedido ${purchase.orderNumber})` : ""}`, {
      requestId: r.id,
      purchaseId,
      userId: actorId,
    });
    await notifyUsers(
      [r.requesterId, ...admins],
      {
        title: `✅ Peça comprada — OS ${r.osNumber}`,
        body: `${r.part} • previsão ${fmtDelivery(purchase.deliveryFrom, purchase.deliveryTo, purchase.deliveryText)}`,
        url: `/solicitacoes/${r.id}`,
      },
      actorId ?? undefined,
    );
  }
}
