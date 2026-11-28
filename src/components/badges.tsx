import type { PurchaseStatus, RequestStatus } from "@prisma/client";
import { purchaseStatusLabel, requestStatusLabel } from "@/lib/format";

const reqColor: Record<RequestStatus, string> = {
  PENDENTE: "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200",
  COMPRADO: "bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-200",
  A_CAMINHO: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-200",
  CHEGOU: "bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-200",
  RECEBIDO: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  CANCELADO: "bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-200",
};

const purColor: Record<PurchaseStatus, string> = {
  A_VINCULAR: "bg-orange-100 text-orange-800 dark:bg-orange-900/50 dark:text-orange-200",
  COMPRADO: reqColor.COMPRADO,
  A_CAMINHO: reqColor.A_CAMINHO,
  CHEGOU: reqColor.CHEGOU,
  CANCELADO: reqColor.CANCELADO,
};

const base = "inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold";

export function RequestBadge({ status }: { status: RequestStatus }) {
  return <span className={`${base} ${reqColor[status]}`}>{requestStatusLabel[status]}</span>;
}

export function PurchaseBadge({ status }: { status: PurchaseStatus }) {
  return <span className={`${base} ${purColor[status]}`}>{purchaseStatusLabel[status]}</span>;
}

export function UrgentBadge() {
  return <span className={`${base} bg-red-600 text-white`}>URGENTE</span>;
}
