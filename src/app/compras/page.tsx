import Link from "next/link";
import type { Prisma, PurchaseStatus } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { purchaseScope } from "@/lib/perm";
import { Shell } from "@/components/Shell";
import { PurchaseBadge } from "@/components/badges";
import { fmtDate, fmtDelivery, fmtMoney, platformLabel } from "@/lib/format";

const FILTERS: { key: string; label: string; status?: PurchaseStatus[] }[] = [
  { key: "ABERTAS", label: "Em aberto", status: ["A_VINCULAR", "COMPRADO", "A_CAMINHO"] },
  { key: "A_VINCULAR", label: "Sem OS", status: ["A_VINCULAR"] },
  { key: "A_CAMINHO", label: "A caminho", status: ["COMPRADO", "A_CAMINHO"] },
  { key: "CHEGOU", label: "Chegaram", status: ["CHEGOU"] },
  { key: "CANCELADO", label: "Canceladas", status: ["CANCELADO"] },
  { key: "TODAS", label: "Todas" },
];

export default async function Purchases({ searchParams }: { searchParams: Promise<{ f?: string; q?: string }> }) {
  const user = await requireUser();
  const settings = await getSettings();
  const { f = "ABERTAS", q } = await searchParams;
  const filter = FILTERS.find((x) => x.key === f) ?? FILTERS[0];
  const where: Prisma.PurchaseWhereInput = {
    AND: [
      purchaseScope(user, settings),
      filter.status ? { status: { in: filter.status } } : {},
      q
        ? {
            OR: [
              { orderNumber: { contains: q, mode: "insensitive" } },
              { seller: { contains: q, mode: "insensitive" } },
              { items: { some: { description: { contains: q, mode: "insensitive" } } } },
              { items: { some: { request: { osNumber: { contains: q } } } } },
            ],
          }
        : {},
    ],
  };
  const rows = await prisma.purchase.findMany({
    where,
    include: {
      items: { include: { request: { select: { osNumber: true } } } },
      attachments: { where: { kind: "PRINT" }, select: { id: true }, take: 1 },
    },
    orderBy: [{ status: "asc" }, { deliveryTo: "asc" }, { createdAt: "desc" }],
    take: 200,
  });
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return (
    <Shell user={user} title="Compras">
      <form>
        <input type="hidden" name="f" value={filter.key} />
        <input name="q" defaultValue={q} placeholder="Buscar pedido, vendedor, peça ou OS" className="input" />
      </form>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {FILTERS.map((x) => (
          <Link
            key={x.key}
            href={`/compras?f=${x.key}`}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium ${
              x.key === filter.key ? "border-brand bg-brand text-brand-fg" : "border-line bg-card"
            }`}
          >
            {x.label}
          </Link>
        ))}
      </div>
      {rows.length === 0 && <div className="card p-8 text-center text-muted">Nenhuma compra.</div>}
      <div className="space-y-3">
        {rows.map((p) => {
          const os = [...new Set(p.items.map((i) => i.request?.osNumber).filter(Boolean))];
          const late = p.deliveryTo && p.deliveryTo < today && (p.status === "COMPRADO" || p.status === "A_CAMINHO");
          return (
            <Link key={p.id} href={`/compras/${p.id}`} className={`card flex gap-3 p-3 ${late ? "border-red-400" : ""}`}>
              {p.attachments[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/files/${p.attachments[0].id}`} alt="" className="h-20 w-14 shrink-0 rounded-lg object-cover object-top" />
              ) : (
                <div className="flex h-20 w-14 shrink-0 items-center justify-center rounded-lg bg-line text-xl">🛍️</div>
              )}
              <div className="min-w-0 flex-1 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase text-muted">
                    {platformLabel[p.platform]} • {fmtDate(p.purchasedAt)}
                  </span>
                  <PurchaseBadge status={p.status} />
                </div>
                <div className="line-clamp-2 font-semibold leading-snug">{p.items.map((i) => i.description).join(" + ")}</div>
                <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted">
                  <span>{os.length ? `OS ${os.join(", ")}` : "⚠️ sem OS"}</span>
                  <span className={late ? "font-bold text-red-600" : ""}>
                    🚚 {fmtDelivery(p.deliveryFrom, p.deliveryTo, p.deliveryText)}
                    {late && " (atrasada)"}
                  </span>
                  <span>{fmtMoney(p.total)}</span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </Shell>
  );
}
