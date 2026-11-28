"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { randomBytes } from "crypto";
import type { Platform, Urgency } from "@prisma/client";
import { prisma } from "@/lib/db";
import { createSession, destroySession, hashPassword, requireUser, verifyPassword } from "@/lib/auth";
import { canConfirmArrival, canManagePurchases } from "@/lib/perm";
import { adminIds, buyerIds, logEvent, notifyUsers } from "@/lib/notify";
import { onRequestsLinked } from "@/lib/ingest";
import { normalizeImage } from "@/lib/image";
import { getSettings } from "@/lib/settings";

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" && v.trim() ? v.trim() : null;
};
const num = (f: FormData, k: string) => {
  const v = str(f, k);
  if (!v) return null;
  const n = Number(v.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const date = (f: FormData, k: string) => {
  const v = str(f, k);
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T12:00:00-03:00`) : null;
};
async function fileFrom(f: FormData, k: string) {
  const v = f.get(k);
  if (!v || typeof v === "string" || v.size < 100) return null;
  return normalizeImage(Buffer.from(await v.arrayBuffer()));
}

/* ---------------- Sessão ---------------- */

export async function loginAction(_: unknown, f: FormData) {
  const username = (str(f, "username") || "").toLowerCase();
  const user = await prisma.user.findUnique({ where: { username } });
  if (!user || !user.active || !(await verifyPassword(str(f, "password") || "", user.passwordHash))) {
    return { error: "Usuário ou senha inválidos" };
  }
  await createSession(user.id);
  redirect(str(f, "next") || "/");
}

export async function setupAction(_: unknown, f: FormData) {
  if ((await prisma.user.count()) > 0) return { error: "Sistema já configurado" };
  const name = str(f, "name");
  const username = str(f, "username")?.toLowerCase();
  const password = str(f, "password");
  if (!name || !username || !password || password.length < 4) return { error: "Preencha nome, usuário e senha (mín. 4)" };
  const user = await prisma.user.create({
    data: { name, username, passwordHash: await hashPassword(password), isAdmin: true, canReceive: true, apiToken: randomBytes(24).toString("hex") },
  });
  await createSession(user.id);
  redirect("/config");
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}

/* ---------------- Solicitações ---------------- */

export async function createRequestAction(_: unknown, f: FormData) {
  const user = await requireUser();
  const osNumber = str(f, "osNumber");
  const part = str(f, "part");
  if (!osNumber || !part) return { error: "Informe a OS e a peça" };
  const requesterId = (canManagePurchases(user) && str(f, "requesterId")) || user.id;
  const r = await prisma.request.create({
    data: {
      osNumber: osNumber.replace(/^#/, ""),
      part,
      model: str(f, "model"),
      link: str(f, "link"),
      notes: str(f, "notes"),
      quantity: Math.max(1, Number(str(f, "quantity") || 1)),
      urgency: (str(f, "urgency") as Urgency) || "NORMAL",
      requesterId,
    },
  });
  await logEvent(`Solicitação criada por ${user.name}`, { userId: user.id, requestId: r.id });
  await notifyUsers(
    await buyerIds(),
    {
      title: `${r.urgency === "URGENTE" ? "🔴 URGENTE — " : "🛒 "}Nova peça para comprar — OS ${r.osNumber}`,
      body: `${r.part}${r.model ? ` (${r.model})` : ""} • pedido por ${user.name}`,
      url: `/solicitacoes/${r.id}`,
    },
    user.id,
  );
  redirect(`/solicitacoes/${r.id}?nova=1`);
}

export async function cancelRequestAction(id: string, f: FormData) {
  const user = await requireUser();
  const r = await prisma.request.findUniqueOrThrow({ where: { id } });
  if (r.requesterId !== user.id && !canManagePurchases(user)) throw new Error("Sem permissão");
  await prisma.purchaseItem.updateMany({ where: { requestId: id }, data: { requestId: null } });
  await prisma.request.update({ where: { id }, data: { status: "CANCELADO", cancelReason: str(f, "reason") } });
  await logEvent(`Cancelada por ${user.name}${str(f, "reason") ? `: ${str(f, "reason")}` : ""}`, { userId: user.id, requestId: id });
  if (r.status !== "PENDENTE") {
    await notifyUsers([...(await buyerIds()), r.requesterId], {
      title: `Solicitação cancelada — OS ${r.osNumber}`,
      body: r.part,
      url: `/solicitacoes/${id}`,
    }, user.id);
  }
  revalidatePath(`/solicitacoes/${id}`);
}

export async function reopenRequestAction(id: string) {
  const user = await requireUser();
  const r = await prisma.request.findUniqueOrThrow({ where: { id } });
  if (r.requesterId !== user.id && !canManagePurchases(user)) throw new Error("Sem permissão");
  await prisma.request.update({ where: { id }, data: { status: "PENDENTE", lastReminderAt: null, escalatedAt: null, cancelReason: null } });
  await logEvent(`Reaberta por ${user.name}`, { userId: user.id, requestId: id });
  revalidatePath(`/solicitacoes/${id}`);
}

export async function confirmReceivedAction(id: string, f: FormData) {
  const user = await requireUser();
  const r = await prisma.request.findUniqueOrThrow({ where: { id } });
  if (r.requesterId !== user.id && !canConfirmArrival(user)) throw new Error("Sem permissão");
  const photo = await fileFrom(f, "photo");
  const att = photo ? await prisma.attachment.create({ data: { kind: "FOTO_CHEGADA", mime: photo.mime, data: new Uint8Array(photo.data) } }) : null;
  await prisma.request.update({
    where: { id },
    data: { status: "RECEBIDO", receivedAt: new Date(), receivedPhotoId: att?.id ?? r.receivedPhotoId },
  });
  await logEvent(`${user.name} confirmou que recebeu a peça${att ? " (com foto)" : ""}`, { userId: user.id, requestId: id });
  revalidatePath(`/solicitacoes/${id}`);
}

/* ---------------- Compras ---------------- */

async function requireManager() {
  const user = await requireUser();
  if (!canManagePurchases(user)) throw new Error("Apenas comprador ou admin");
  return user;
}

async function refreshPurchaseStatus(purchaseId: string) {
  const p = await prisma.purchase.findUniqueOrThrow({ where: { id: purchaseId }, include: { items: true } });
  const linked = p.items.some((i) => i.requestId);
  if (p.status === "A_VINCULAR" && linked) await prisma.purchase.update({ where: { id: p.id }, data: { status: "COMPRADO" } });
  if (p.status === "COMPRADO" && !linked) await prisma.purchase.update({ where: { id: p.id }, data: { status: "A_VINCULAR" } });
  return p;
}

/** Vincula (ou desvincula) um item de compra a uma solicitação. */
export async function linkItemAction(itemId: string, f: FormData) {
  const user = await requireManager();
  const requestId = str(f, "requestId");
  const item = await prisma.purchaseItem.findUniqueOrThrow({ where: { id: itemId }, include: { purchase: true } });
  if (item.requestId === requestId) return;
  const old = item.requestId;
  await prisma.purchaseItem.update({ where: { id: itemId }, data: { requestId, confidence: null } });
  if (old) {
    const stillLinked = await prisma.purchaseItem.count({ where: { requestId: old } });
    if (!stillLinked) await prisma.request.update({ where: { id: old }, data: { status: "PENDENTE", lastReminderAt: null } });
    await logEvent(`Desvinculada da compra #${item.purchase.number} por ${user.name}`, { userId: user.id, requestId: old, purchaseId: item.purchaseId });
  }
  if (requestId) {
    const status = item.purchase.status === "A_CAMINHO" ? "A_CAMINHO" : "COMPRADO";
    await onRequestsLinked(item.purchaseId, [requestId], user.id, status);
  }
  await refreshPurchaseStatus(item.purchaseId);
  revalidatePath(`/compras/${item.purchaseId}`);
}

export async function addItemAction(purchaseId: string, f: FormData) {
  await requireManager();
  const description = str(f, "description");
  if (!description) return;
  await prisma.purchaseItem.create({
    data: { purchaseId, description, quantity: Number(str(f, "quantity") || 1), unitPrice: num(f, "unitPrice") ?? undefined },
  });
  revalidatePath(`/compras/${purchaseId}`);
}

export async function removeItemAction(itemId: string) {
  const user = await requireManager();
  const item = await prisma.purchaseItem.findUniqueOrThrow({ where: { id: itemId } });
  await prisma.purchaseItem.delete({ where: { id: itemId } });
  if (item.requestId && !(await prisma.purchaseItem.count({ where: { requestId: item.requestId } }))) {
    await prisma.request.update({ where: { id: item.requestId }, data: { status: "PENDENTE", lastReminderAt: null } });
    await logEvent(`Item removido da compra por ${user.name}`, { userId: user.id, requestId: item.requestId });
  }
  await refreshPurchaseStatus(item.purchaseId);
  revalidatePath(`/compras/${item.purchaseId}`);
}

export async function updatePurchaseAction(purchaseId: string, f: FormData) {
  const user = await requireManager();
  await prisma.purchase.update({
    where: { id: purchaseId },
    data: {
      platform: (str(f, "platform") as Platform) || undefined,
      orderNumber: str(f, "orderNumber"),
      seller: str(f, "seller"),
      total: num(f, "total"),
      deliveryFrom: date(f, "deliveryFrom"),
      deliveryTo: date(f, "deliveryTo") ?? date(f, "deliveryFrom"),
      trackingCode: str(f, "trackingCode"),
      notes: str(f, "notes"),
      lateNotifiedAt: null,
    },
  });
  await logEvent(`Dados da compra editados por ${user.name}`, { userId: user.id, purchaseId });
  revalidatePath(`/compras/${purchaseId}`);
}

export async function addPrintAction(purchaseId: string, f: FormData) {
  await requireManager();
  const img = await fileFrom(f, "file");
  if (img) await prisma.attachment.create({ data: { kind: "PRINT", mime: img.mime, data: new Uint8Array(img.data), purchaseId } });
  revalidatePath(`/compras/${purchaseId}`);
}

async function linkedRequests(purchaseId: string) {
  return (await prisma.purchaseItem.findMany({ where: { purchaseId, requestId: { not: null } }, include: { request: true } }))
    .map((i) => i.request!)
    .filter(Boolean);
}

export async function markShippedAction(purchaseId: string) {
  const user = await requireManager();
  await prisma.purchase.update({ where: { id: purchaseId }, data: { status: "A_CAMINHO" } });
  const reqs = await linkedRequests(purchaseId);
  await prisma.request.updateMany({ where: { id: { in: reqs.map((r) => r.id) }, status: "COMPRADO" }, data: { status: "A_CAMINHO" } });
  await logEvent(`Marcada como enviada por ${user.name}`, { userId: user.id, purchaseId });
  revalidatePath(`/compras/${purchaseId}`);
}

export async function confirmArrivalAction(purchaseId: string) {
  const user = await requireUser();
  if (!canConfirmArrival(user)) throw new Error("Sem permissão");
  const p = await prisma.purchase.update({
    where: { id: purchaseId },
    data: { status: "CHEGOU", arrivedAt: new Date(), arrivedById: user.id },
  });
  const reqs = await linkedRequests(purchaseId);
  for (const r of reqs) {
    if (r.status !== "RECEBIDO" && r.status !== "CANCELADO") {
      await prisma.request.update({ where: { id: r.id }, data: { status: "CHEGOU" } });
    }
    await logEvent(`Encomenda chegou na loja (confirmado por ${user.name})`, { userId: user.id, requestId: r.id });
    await notifyUsers([r.requesterId], {
      title: `📦 Sua peça chegou — OS ${r.osNumber}`,
      body: `${r.part}. Retire com ${user.name} e confirme no app.`,
      url: `/solicitacoes/${r.id}`,
    }, user.id);
  }
  await logEvent(`Chegada confirmada por ${user.name}`, { userId: user.id, purchaseId });
  if (!reqs.length) {
    await notifyUsers(await buyerIds(), { title: "Encomenda chegou (sem OS)", body: `Compra #${p.number}`, url: `/compras/${p.id}` }, user.id);
  }
  revalidatePath(`/compras/${purchaseId}`);
}

export async function cancelPurchaseAction(purchaseId: string) {
  const user = await requireManager();
  const reqs = await linkedRequests(purchaseId);
  await prisma.purchaseItem.updateMany({ where: { purchaseId }, data: { requestId: null } });
  await prisma.request.updateMany({ where: { id: { in: reqs.map((r) => r.id) } }, data: { status: "PENDENTE", lastReminderAt: null } });
  await prisma.purchase.update({ where: { id: purchaseId }, data: { status: "CANCELADO" } });
  await logEvent(`Compra cancelada por ${user.name} — solicitações voltaram para pendente`, { userId: user.id, purchaseId });
  await notifyUsers([...reqs.map((r) => r.requesterId), ...(await adminIds())], {
    title: "Compra cancelada",
    body: `A(s) peça(s) da OS ${reqs.map((r) => r.osNumber).join(", ") || "—"} voltaram para a fila.`,
    url: `/compras/${purchaseId}`,
  }, user.id);
  revalidatePath(`/compras/${purchaseId}`);
}

export async function deletePurchaseAction(purchaseId: string) {
  const user = await requireUser();
  if (!user.isAdmin) throw new Error("Apenas admin");
  const reqs = await linkedRequests(purchaseId);
  await prisma.request.updateMany({ where: { id: { in: reqs.map((r) => r.id) } }, data: { status: "PENDENTE", lastReminderAt: null } });
  await prisma.purchase.delete({ where: { id: purchaseId } });
  redirect("/compras");
}

/** Registro manual (sem IA) — útil para compras em loja física ou quando a IA não estiver configurada. */
export async function createManualPurchaseAction(_: unknown, f: FormData) {
  const user = await requireManager();
  const description = str(f, "description");
  if (!description) return { error: "Descreva o item comprado" };
  const requestId = str(f, "requestId");
  const img = await fileFrom(f, "file");
  const p = await prisma.purchase.create({
    data: {
      platform: (str(f, "platform") as Platform) || "MERCADO_LIVRE",
      orderNumber: str(f, "orderNumber"),
      seller: str(f, "seller"),
      total: num(f, "total"),
      deliveryFrom: date(f, "deliveryFrom"),
      deliveryTo: date(f, "deliveryTo") ?? date(f, "deliveryFrom"),
      source: "MANUAL",
      status: requestId ? "COMPRADO" : "A_VINCULAR",
      buyerId: user.id,
      items: { create: { description, quantity: Number(str(f, "quantity") || 1), requestId } },
      attachments: img ? { create: { kind: "PRINT", mime: img.mime, data: new Uint8Array(img.data) } } : undefined,
    },
  });
  await logEvent(`Compra registrada manualmente por ${user.name}`, { userId: user.id, purchaseId: p.id });
  if (requestId) await onRequestsLinked(p.id, [requestId], user.id);
  redirect(`/compras/${p.id}`);
}

/* ---------------- Notificações ---------------- */

export async function markAllReadAction() {
  const user = await requireUser();
  await prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
  revalidatePath("/notificacoes");
}

export async function testPushAction() {
  const user = await requireUser();
  await notifyUsers([user.id], { title: "🔔 Teste de notificação", body: "Se você está vendo isto, o push está funcionando.", url: "/notificacoes" });
}

/* ---------------- Administração ---------------- */

async function requireAdmin() {
  const user = await requireUser();
  if (!user.isAdmin) throw new Error("Apenas admin");
  return user;
}

export async function saveSettingsAction(f: FormData) {
  await requireAdmin();
  await getSettings();
  await prisma.settings.update({
    where: { id: 1 },
    data: {
      techSeeAll: f.get("techSeeAll") === "on",
      reminderMinutes: Math.max(10, Number(str(f, "reminderMinutes") || 60)),
      escalateAfterHours: Math.max(1, Number(str(f, "escalateAfterHours") || 4)),
      businessStartHour: Number(str(f, "businessStartHour") || 8),
      businessEndHour: Number(str(f, "businessEndHour") || 18),
      workSaturday: f.get("workSaturday") === "on",
      autoLinkMinConfidence: Math.min(100, Math.max(0, Number(str(f, "autoLinkMinConfidence") || 80))),
    },
  });
  revalidatePath("/config");
}

export async function saveUserAction(_: unknown, f: FormData) {
  await requireAdmin();
  const id = str(f, "id");
  const name = str(f, "name");
  const username = str(f, "username")?.toLowerCase().replace(/\s+/g, "");
  const password = str(f, "password");
  if (!name || !username) return { error: "Nome e usuário são obrigatórios" };
  const flags = {
    isAdmin: f.get("isAdmin") === "on",
    isBuyer: f.get("isBuyer") === "on",
    canReceive: f.get("canReceive") === "on",
    seeAll: f.get("seeAll") === "on",
    active: id ? f.get("active") === "on" : true,
  };
  try {
    if (id) {
      await prisma.user.update({
        where: { id },
        data: { name, username, ...flags, ...(password ? { passwordHash: await hashPassword(password) } : {}) },
      });
    } else {
      if (!password) return { error: "Defina uma senha" };
      await prisma.user.create({
        data: { name, username, passwordHash: await hashPassword(password), ...flags, active: true, apiToken: randomBytes(24).toString("hex") },
      });
    }
  } catch {
    return { error: "Usuário já existe" };
  }
  revalidatePath("/config");
  return { ok: true };
}

export async function regenerateTokenAction() {
  const user = await requireUser();
  await prisma.user.update({ where: { id: user.id }, data: { apiToken: randomBytes(24).toString("hex") } });
  revalidatePath("/atalho");
}

export async function changePasswordAction(_: unknown, f: FormData) {
  const user = await requireUser();
  const current = str(f, "current") || "";
  const next = str(f, "next") || "";
  if (!(await verifyPassword(current, user.passwordHash))) return { error: "Senha atual incorreta" };
  if (next.length < 4) return { error: "Nova senha muito curta" };
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(next) } });
  return { ok: true };
}
