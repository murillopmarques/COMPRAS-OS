// Teste do pipeline de ingestão sem chamar a IA (extração simulada).
// Uso: npx tsx scripts/test-ingest.ts
import { prisma } from "../src/lib/db";
import { ingest } from "../src/lib/ingest";
import { runReminders, runLateDeliveries } from "../src/lib/jobs";
import type { Extraction } from "../src/lib/ai";

async function main() {
  const tech = await prisma.user.upsert({
    where: { username: "teste-tec" },
    update: {},
    create: { name: "Técnico Teste", username: "teste-tec", passwordHash: "x", apiToken: "t-" + Date.now() },
  });
  const r1 = await prisma.request.create({ data: { osNumber: "9001", part: "Teclado ABNT2", model: "Lenovo IdeaPad 3 15", requesterId: tech.id } });
  const r2 = await prisma.request.create({ data: { osNumber: "9002", part: "Bateria", model: "Acer Aspire 5 AP18C8K", requesterId: tech.id } });

  const order = "TEST" + Date.now();
  const base: Extraction = {
    tipo: "compra",
    plataforma: "MERCADO_LIVRE",
    numero_pedido: order,
    vendedor: "LOJA PEÇAS",
    itens: [
      { descricao: "Teclado Lenovo Ideapad 3-15 ABNT2", quantidade: 1, preco_unitario: 89.9, solicitacao_id: r1.id, confianca: 95 },
      { descricao: "Bateria Acer AP18C8K", quantidade: 1, preco_unitario: 199, solicitacao_id: r2.id, confianca: 90 },
    ],
    total: 288.9,
    frete: 0,
    data_compra: "2026-11-28",
    previsao_entrega_inicio: "2026-12-01",
    previsao_entrega_fim: "2026-12-03",
    previsao_texto: "Chega entre segunda e quarta",
    codigo_rastreio: null,
    observacoes: null,
  };

  const a = await ingest({ source: "PRINT", extraction: base });
  console.log("1) compra com 2 OS:", a.kind, "linked" in a ? a.linked : a);
  const st = await prisma.request.findMany({ where: { id: { in: [r1.id, r2.id] } }, select: { osNumber: true, status: true } });
  console.log("   status:", st);

  const b = await ingest({ source: "EMAIL", extraction: { ...base, tipo: "envio", codigo_rastreio: "BR123", itens: [] } });
  console.log("2) e-mail de envio:", b.kind, (await prisma.request.findUnique({ where: { id: r1.id } }))?.status);

  const c = await ingest({ source: "EMAIL", extraction: { ...base, tipo: "outro" } });
  console.log("3) propaganda:", c.kind, "reason" in c ? c.reason : "");

  const d = await ingest({ source: "EMAIL", extraction: { ...base, tipo: "cancelamento", itens: [] } });
  console.log("4) cancelamento:", d.kind, (await prisma.request.findMany({ where: { id: { in: [r1.id, r2.id] } }, select: { status: true } })).map((x) => x.status));

  const e = await ingest({
    source: "PRINT",
    extraction: { ...base, numero_pedido: order + "B", itens: [{ ...base.itens[0], solicitacao_id: r1.id, confianca: 40 }] },
  });
  const p = await prisma.purchase.findUnique({ where: { id: "purchaseId" in e ? e.purchaseId : "" } });
  console.log("5) baixa confiança fica sem vínculo:", p?.status);

  const f = await ingest({ source: "PRINT", forceRequestId: r2.id, extraction: { ...base, numero_pedido: order + "C", itens: [{ ...base.itens[1], solicitacao_id: null, confianca: 0 }] } });
  console.log("6) print enviado de dentro da solicitação:", "linked" in f ? f.linked : f, (await prisma.request.findUnique({ where: { id: r2.id } }))?.status);

  console.log("7) cobranças:", await runReminders());
  console.log("8) atrasos:", await runLateDeliveries());
  await prisma.$disconnect();
}
main();
