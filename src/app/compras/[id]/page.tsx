import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { canConfirmArrival, canManagePurchases, seesAll } from "@/lib/perm";
import { Shell } from "@/components/Shell";
import { PurchaseBadge, RequestBadge } from "@/components/badges";
import { AutoSubmitSelect, ConfirmButton, Submit } from "@/components/ui";
import { fmtDate, fmtDateTime, fmtDelivery, fmtMoney, platformLabel } from "@/lib/format";
import {
  addItemAction,
  addPrintAction,
  cancelPurchaseAction,
  confirmArrivalAction,
  deletePurchaseAction,
  linkItemAction,
  markShippedAction,
  removeItemAction,
  updatePurchaseAction,
} from "../../actions";

const iso = (d: Date | null) => (d ? d.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }) : "");

export default async function PurchasePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ lida?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const { lida } = await searchParams;
  const p = await prisma.purchase.findUnique({
    where: { id },
    include: {
      items: { include: { request: { include: { requester: { select: { name: true } } } } } },
      attachments: { where: { kind: "PRINT" }, select: { id: true } },
      buyer: { select: { name: true } },
      arrivedBy: { select: { name: true } },
      events: { include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!p) notFound();
  if (!seesAll(user, await getSettings()) && !p.items.some((i) => i.request?.requesterId === user.id)) notFound();

  const manager = canManagePurchases(user);
  const open = manager
    ? await prisma.request.findMany({ where: { status: "PENDENTE" }, orderBy: { createdAt: "asc" }, include: { requester: { select: { name: true } } } })
    : [];
  const active = p.status !== "CANCELADO";

  return (
    <Shell user={user} title={`Compra #${p.number}`} back="/compras">
      {lida && (
        <div className="rounded-xl border border-green-300 bg-green-50 p-3 text-sm text-green-800 dark:bg-green-950 dark:text-green-200">
          ✅ Print lido. Confira os dados e o vínculo com a OS abaixo.
        </div>
      )}

      <section className="card p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold">{platformLabel[p.platform]}</span>
          <PurchaseBadge status={p.status} />
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <Info k="Previsão de entrega" v={fmtDelivery(p.deliveryFrom, p.deliveryTo, p.deliveryText)} strong />
          <Info k="Valor total" v={fmtMoney(p.total)} strong />
          <Info k="Nº do pedido" v={p.orderNumber || "—"} />
          <Info k="Vendedor" v={p.seller || "—"} />
          <Info k="Comprado em" v={fmtDate(p.purchasedAt)} />
          <Info k="Comprador" v={p.buyer?.name || "—"} />
          {p.trackingCode && <Info k="Rastreio" v={p.trackingCode} />}
          {p.arrivedAt && <Info k="Chegou" v={`${fmtDateTime(p.arrivedAt)} (${p.arrivedBy?.name})`} />}
          <Info k="Origem" v={p.source === "EMAIL" ? `E-mail: ${p.emailSubject ?? ""}` : p.source === "PRINT" ? "Print" : "Manual"} />
        </dl>
        {p.deliveryText && <p className="mt-2 text-xs text-muted">“{p.deliveryText}”</p>}
        {p.notes && <p className="mt-2 whitespace-pre-wrap text-sm">{p.notes}</p>}
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-muted">Itens e OS vinculadas</h3>
        {p.items.map((it) => (
          <div key={it.id} className={`card p-3 ${!it.requestId && active ? "border-orange-400" : ""}`}>
            <div className="text-sm font-semibold leading-snug">
              {it.quantity > 1 && `${it.quantity}× `}
              {it.description}
            </div>
            {it.unitPrice && <div className="text-xs text-muted">{fmtMoney(it.unitPrice)} cada</div>}
            {it.request ? (
              <Link href={`/solicitacoes/${it.request.id}`} className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-bg p-2 text-sm">
                <span>
                  <b>OS {it.request.osNumber}</b> — {it.request.part}
                  <span className="block text-xs text-muted">
                    {it.request.requester.name}
                    {it.confidence != null && it.confidence < 100 && ` • vínculo automático (${it.confidence}%)`}
                  </span>
                </span>
                <RequestBadge status={it.request.status} />
              </Link>
            ) : (
              <div className="mt-2 text-sm font-medium text-orange-600">⚠️ Sem OS vinculada</div>
            )}
            {manager && active && (
              <div className="mt-2 flex gap-2">
                <form action={linkItemAction.bind(null, it.id)} className="flex-1">
                  <AutoSubmitSelect name="requestId" defaultValue={it.requestId || ""} className="input py-2 text-sm">
                    <option value="">{it.requestId ? "— desvincular —" : "Vincular à OS…"}</option>
                    {it.request && (
                      <option value={it.request.id}>
                        OS {it.request.osNumber} — {it.request.part}
                      </option>
                    )}
                    {open
                      .filter((r) => r.id !== it.requestId)
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          OS {r.osNumber} — {r.part} ({r.requester.name})
                        </option>
                      ))}
                  </AutoSubmitSelect>
                </form>
                {p.items.length > 1 && (
                  <form action={removeItemAction.bind(null, it.id)}>
                    <ConfirmButton message="Remover este item?" className="btn-ghost px-3 py-2 text-sm">
                      🗑
                    </ConfirmButton>
                  </form>
                )}
              </div>
            )}
          </div>
        ))}
        {manager && active && (
          <details className="card p-3 text-sm">
            <summary className="cursor-pointer font-medium">+ Adicionar item (pedido com peças de mais de uma OS)</summary>
            <form action={addItemAction.bind(null, p.id)} className="mt-3 grid grid-cols-[1fr_70px] gap-2">
              <input name="description" placeholder="Descrição do item" className="input" required />
              <input name="quantity" type="number" min={1} defaultValue={1} className="input" />
              <input name="unitPrice" placeholder="Preço un. (opcional)" inputMode="decimal" className="input" />
              <Submit className="btn-primary">Adicionar</Submit>
            </form>
          </details>
        )}
      </section>

      <section className="space-y-3">
        {canConfirmArrival(user) && (p.status === "COMPRADO" || p.status === "A_CAMINHO" || p.status === "A_VINCULAR") && (
          <form action={confirmArrivalAction.bind(null, p.id)}>
            <Submit className="btn w-full bg-green-600 py-4 text-white" pendingText="Confirmando…">
              📦 Encomenda chegou na loja
            </Submit>
          </form>
        )}
        {manager && p.status === "COMPRADO" && (
          <form action={markShippedAction.bind(null, p.id)}>
            <Submit className="btn-ghost w-full">🚚 Marcar como enviada pelo vendedor</Submit>
          </form>
        )}
      </section>

      {p.attachments.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-muted">Print(s) da compra</h3>
          <div className="grid grid-cols-2 gap-2">
            {p.attachments.map((a) => (
              <a key={a.id} href={`/api/files/${a.id}`} target="_blank">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/files/${a.id}`} alt="Print da compra" className="card w-full" />
              </a>
            ))}
          </div>
        </section>
      )}

      {manager && (
        <details className="card p-4">
          <summary className="cursor-pointer font-semibold">✏️ Corrigir dados / adicionar print</summary>
          <form action={updatePurchaseAction.bind(null, p.id)} className="mt-4 grid grid-cols-2 gap-3">
            <Field label="Loja">
              <select name="platform" defaultValue={p.platform} className="input">
                {Object.entries(platformLabel).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Valor total">
              <input name="total" defaultValue={p.total?.toString() ?? ""} inputMode="decimal" className="input" />
            </Field>
            <Field label="Nº do pedido">
              <input name="orderNumber" defaultValue={p.orderNumber ?? ""} className="input" />
            </Field>
            <Field label="Vendedor">
              <input name="seller" defaultValue={p.seller ?? ""} className="input" />
            </Field>
            <Field label="Chega a partir de">
              <input name="deliveryFrom" type="date" defaultValue={iso(p.deliveryFrom)} className="input" />
            </Field>
            <Field label="Chega até">
              <input name="deliveryTo" type="date" defaultValue={iso(p.deliveryTo)} className="input" />
            </Field>
            <Field label="Código de rastreio">
              <input name="trackingCode" defaultValue={p.trackingCode ?? ""} className="input" />
            </Field>
            <div className="col-span-2">
              <label className="label">Observações</label>
              <textarea name="notes" defaultValue={p.notes ?? ""} rows={2} className="input" />
            </div>
            <div className="col-span-2">
              <Submit>Salvar</Submit>
            </div>
          </form>
          <form action={addPrintAction.bind(null, p.id)} className="mt-4 flex items-center gap-2 border-t border-line pt-4">
            <input type="file" name="file" accept="image/*" className="min-w-0 flex-1 text-sm" required />
            <Submit className="btn-ghost px-3 py-2 text-sm">Anexar</Submit>
          </form>
          {active && (
            <form action={cancelPurchaseAction.bind(null, p.id)} className="mt-4 border-t border-line pt-4">
              <ConfirmButton message="Cancelar esta compra? As peças voltam para a fila de compra.">Cancelar compra</ConfirmButton>
            </form>
          )}
          {user.isAdmin && (
            <form action={deletePurchaseAction.bind(null, p.id)} className="mt-2">
              <ConfirmButton message="Excluir definitivamente este registro?" className="btn w-full text-sm text-red-600">
                Excluir registro
              </ConfirmButton>
            </form>
          )}
        </details>
      )}

      <section>
        <h3 className="mb-2 text-sm font-semibold text-muted">Histórico</h3>
        <ul className="card divide-y divide-line text-sm">
          {p.events.map((e) => (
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

function Info({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{k}</dt>
      <dd className={`break-words ${strong ? "text-base font-bold" : ""}`}>{v}</dd>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
    </div>
  );
}
