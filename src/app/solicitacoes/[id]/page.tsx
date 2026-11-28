import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { canConfirmArrival, canManagePurchases, seesAll } from "@/lib/perm";
import { Shell } from "@/components/Shell";
import { RequestBadge, UrgentBadge, PurchaseBadge } from "@/components/badges";
import { ConfirmButton, Submit } from "@/components/ui";
import { fmtDateTime, fmtDelivery, fmtMoney, platformLabel } from "@/lib/format";
import { cancelRequestAction, confirmReceivedAction, reopenRequestAction } from "../../actions";
import type { RequestStatus } from "@prisma/client";

const STEPS: { s: RequestStatus; label: string }[] = [
  { s: "PENDENTE", label: "Solicitado" },
  { s: "COMPRADO", label: "Comprado" },
  { s: "A_CAMINHO", label: "A caminho" },
  { s: "CHEGOU", label: "Chegou" },
  { s: "RECEBIDO", label: "Entregue" },
];

export default async function RequestPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ nova?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const { nova } = await searchParams;
  const r = await prisma.request.findUnique({
    where: { id },
    include: {
      requester: true,
      items: { include: { purchase: { include: { attachments: { where: { kind: "PRINT" }, select: { id: true } } } } } },
      events: { include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!r) notFound();
  if (r.requesterId !== user.id && !seesAll(user, await getSettings())) notFound();

  const manager = canManagePurchases(user);
  const mine = r.requesterId === user.id;
  const stepIdx = STEPS.findIndex((x) => x.s === r.status);

  return (
    <Shell user={user} title={`OS ${r.osNumber}`} back="/">
      {nova && (
        <div className="rounded-xl border border-green-300 bg-green-50 p-3 text-sm text-green-800 dark:bg-green-950 dark:text-green-200">
          ✅ Solicitação enviada. O comprador foi notificado.
        </div>
      )}

      <section className="card p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-xs text-muted">Solicitação #{r.number}</div>
            <h2 className="text-lg font-bold leading-snug">
              {r.quantity > 1 && `${r.quantity}× `}
              {r.part}
            </h2>
            {r.model && <div className="text-muted">{r.model}</div>}
          </div>
          <div className="flex flex-col items-end gap-1">
            <RequestBadge status={r.status} />
            {r.urgency === "URGENTE" && <UrgentBadge />}
          </div>
        </div>
        {r.notes && <p className="mt-3 whitespace-pre-wrap text-sm">{r.notes}</p>}
        {r.link && (
          <a href={r.link} target="_blank" className="mt-3 block truncate text-sm text-brand underline">
            🔗 {r.link}
          </a>
        )}
        <div className="mt-3 text-xs text-muted">
          Pedido por <b>{r.requester.name}</b> em {fmtDateTime(r.createdAt)}
        </div>

        {r.status !== "CANCELADO" && (
          <ol className="mt-4 grid grid-cols-5 gap-1 text-center text-[11px]">
            {STEPS.map((x, i) => (
              <li key={x.s}>
                <div className={`mx-auto mb-1 h-2 rounded-full ${i <= stepIdx ? "bg-brand" : "bg-line"}`} />
                <span className={i <= stepIdx ? "font-semibold" : "text-muted"}>{x.label}</span>
              </li>
            ))}
          </ol>
        )}
        {r.status === "CANCELADO" && r.cancelReason && <p className="mt-3 text-sm text-red-600">Motivo: {r.cancelReason}</p>}
      </section>

      {r.items.map(({ purchase: p, id: itemId, description }) => (
        <Link key={itemId} href={`/compras/${p.id}`} className="card flex gap-3 p-3">
          {p.attachments[0] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/files/${p.attachments[0].id}`} alt="Print da compra" className="h-24 w-16 shrink-0 rounded-lg object-cover object-top" />
          ) : (
            <div className="flex h-24 w-16 shrink-0 items-center justify-center rounded-lg bg-line text-2xl">🛍️</div>
          )}
          <div className="min-w-0 flex-1 text-sm">
            <div className="flex items-center justify-between gap-2">
              <b>{platformLabel[p.platform]}</b>
              <PurchaseBadge status={p.status} />
            </div>
            <div className="line-clamp-2 text-muted">{description}</div>
            <div className="mt-1">
              🚚 Previsão: <b>{fmtDelivery(p.deliveryFrom, p.deliveryTo, p.deliveryText)}</b>
            </div>
            <div className="text-muted">
              {p.orderNumber && `Pedido ${p.orderNumber} • `}
              {fmtMoney(p.total)}
            </div>
          </div>
        </Link>
      ))}

      {r.receivedPhotoId && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/files/${r.receivedPhotoId}`} alt="Foto do recebimento" className="card w-full" />
      )}

      <div className="space-y-3">
        {r.status === "PENDENTE" && manager && (
          <Link href={`/compras/nova?req=${r.id}`} className="btn-primary w-full">
            📷 Registrar compra desta peça
          </Link>
        )}

        {(r.status === "CHEGOU" || ((r.status === "COMPRADO" || r.status === "A_CAMINHO") && mine)) && (mine || canConfirmArrival(user)) && (
          <form action={confirmReceivedAction.bind(null, r.id)} className="card space-y-3 p-4">
            <b>{r.status === "CHEGOU" ? "📦 A peça chegou! Confirme que você pegou:" : "Já está com a peça?"}</b>
            <label className="block text-sm text-muted">
              Foto (opcional)
              <input type="file" name="photo" accept="image/*" capture="environment" className="mt-1 block w-full text-sm" />
            </label>
            <Submit pendingText="Confirmando…">✅ Recebi a peça</Submit>
          </form>
        )}

        {(mine || manager) && r.status !== "CANCELADO" && r.status !== "RECEBIDO" && (
          <form action={cancelRequestAction.bind(null, r.id)} className="space-y-2">
            <input name="reason" placeholder="Motivo do cancelamento (opcional)" className="input" />
            <ConfirmButton message="Cancelar esta solicitação?">Cancelar solicitação</ConfirmButton>
          </form>
        )}
        {(mine || manager) && r.status === "CANCELADO" && (
          <form action={reopenRequestAction.bind(null, r.id)}>
            <Submit className="btn-ghost w-full">Reabrir solicitação</Submit>
          </form>
        )}
      </div>

      <section>
        <h3 className="mb-2 text-sm font-semibold text-muted">Histórico</h3>
        <ul className="card divide-y divide-line text-sm">
          {r.events.map((e) => (
            <li key={e.id} className="px-4 py-2.5">
              <div>{e.message}</div>
              <div className="text-xs text-muted">{fmtDateTime(e.createdAt)}</div>
            </li>
          ))}
        </ul>
      </section>
    </Shell>
  );
}
