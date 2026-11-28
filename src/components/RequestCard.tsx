import Link from "next/link";
import type { Request, User } from "@prisma/client";
import { RequestBadge, UrgentBadge } from "./badges";
import { ago, fmtDelivery } from "@/lib/format";

type Row = Request & {
  requester: Pick<User, "name">;
  items: { purchase: { deliveryFrom: Date | null; deliveryTo: Date | null; deliveryText: string | null; platform: string } }[];
};

export function RequestCard({ r }: { r: Row }) {
  const p = r.items[0]?.purchase;
  return (
    <Link href={`/solicitacoes/${r.id}`} className="card block p-4 active:bg-line/40">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted">OS {r.osNumber}</div>
          <div className="mt-0.5 font-semibold leading-snug">
            {r.quantity > 1 && <span className="text-brand">{r.quantity}× </span>}
            {r.part}
          </div>
          {r.model && <div className="truncate text-sm text-muted">{r.model}</div>}
        </div>
        <div className="flex flex-col items-end gap-1">
          <RequestBadge status={r.status} />
          {r.urgency === "URGENTE" && r.status === "PENDENTE" && <UrgentBadge />}
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between text-xs text-muted">
        <span>
          {r.requester.name} • {ago(r.createdAt)}
        </span>
        {p && (r.status === "COMPRADO" || r.status === "A_CAMINHO") && (
          <span className="font-medium text-fg">🚚 {fmtDelivery(p.deliveryFrom, p.deliveryTo, p.deliveryText)}</span>
        )}
      </div>
    </Link>
  );
}
