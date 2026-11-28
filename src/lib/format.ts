import type { Platform, PurchaseStatus, RequestStatus } from "@prisma/client";

export const TZ = "America/Sao_Paulo";

export const requestStatusLabel: Record<RequestStatus, string> = {
  PENDENTE: "Aguardando compra",
  COMPRADO: "Comprado",
  A_CAMINHO: "A caminho",
  CHEGOU: "Chegou na loja",
  RECEBIDO: "Entregue ao técnico",
  CANCELADO: "Cancelado",
};

export const purchaseStatusLabel: Record<PurchaseStatus, string> = {
  A_VINCULAR: "Vincular à OS",
  COMPRADO: "Comprado",
  A_CAMINHO: "A caminho",
  CHEGOU: "Chegou",
  CANCELADO: "Cancelado",
};

export const platformLabel: Record<Platform, string> = {
  MERCADO_LIVRE: "Mercado Livre",
  SHOPEE: "Shopee",
  ALIEXPRESS: "AliExpress",
  AMAZON: "Amazon",
  OUTRO: "Outro",
};

export function fmtDate(d?: Date | string | null) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit" });
}

export function fmtDateTime(d?: Date | string | null) {
  if (!d) return "—";
  return new Date(d).toLocaleString("pt-BR", {
    timeZone: TZ,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function fmtMoney(v?: unknown) {
  if (v === null || v === undefined || v === "") return "—";
  const n = Number(v);
  if (Number.isNaN(n)) return "—";
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function fmtDelivery(from?: Date | null, to?: Date | null, text?: string | null) {
  if (from && to && from.getTime() !== to.getTime()) return `${fmtDate(from)} a ${fmtDate(to)}`;
  if (to || from) return fmtDate(to || from);
  return text || "—";
}

export function ago(d: Date) {
  const min = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  return `há ${Math.round(h / 24)} d`;
}
