import { redirect } from "next/navigation";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { canManagePurchases } from "@/lib/perm";
import { aiEnabled } from "@/lib/ai";
import { Shell } from "@/components/Shell";
import { StateForm, Submit } from "@/components/ui";
import { UploadPrints } from "@/components/UploadPrints";
import { platformLabel } from "@/lib/format";
import { createManualPurchaseAction } from "../../actions";

export default async function NewPurchase({ searchParams }: { searchParams: Promise<{ req?: string }> }) {
  const user = await requireUser();
  if (!canManagePurchases(user)) redirect("/solicitacoes/nova");
  const { req } = await searchParams;
  const pending = await prisma.request.findMany({
    where: { status: "PENDENTE" },
    include: { requester: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });
  const target = pending.find((p) => p.id === req);

  return (
    <Shell user={user} title="Registrar compra" back={req ? `/solicitacoes/${req}` : "/"}>
      {target && (
        <div className="card p-3 text-sm">
          Para: <b>OS {target.osNumber}</b> — {target.part}
        </div>
      )}

      {aiEnabled() ? (
        <section className="space-y-2">
          <UploadPrints requestId={req} />
          <p className="text-center text-xs text-muted">
            A IA lê produto, valor, vendedor, nº do pedido e prazo, e vincula à OS pendente. Pode mandar vários prints.
            <br />
            Mais rápido ainda: <Link href="/atalho" className="text-brand underline">Atalho do iPhone</Link>.
          </p>
        </section>
      ) : (
        <div className="card p-3 text-sm text-muted">Leitura automática de prints desativada (configure ANTHROPIC_API_KEY).</div>
      )}

      {pending.length > 0 && !target && (
        <section>
          <h3 className="mb-2 text-sm font-semibold text-muted">Aguardando compra ({pending.length})</h3>
          <ul className="card divide-y divide-line text-sm">
            {pending.map((p) => (
              <li key={p.id}>
                <Link href={`/solicitacoes/${p.id}`} className="block px-4 py-2.5">
                  <b>OS {p.osNumber}</b> — {p.part} {p.urgency === "URGENTE" && "🔴"}
                  <div className="text-xs text-muted">{p.requester.name}</div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <details className="card p-4" open={!aiEnabled()}>
        <summary className="cursor-pointer font-semibold">✍️ Registrar manualmente (sem print)</summary>
        <StateForm action={createManualPurchaseAction} className="mt-4 space-y-3">
          <div>
            <label className="label">Solicitação / OS</label>
            <select name="requestId" defaultValue={req || ""} className="input">
              <option value="">— sem vínculo (vincular depois) —</option>
              {pending.map((p) => (
                <option key={p.id} value={p.id}>
                  OS {p.osNumber} — {p.part}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Item comprado *</label>
            <input name="description" className="input" defaultValue={target?.part} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Loja</label>
              <select name="platform" className="input">
                {Object.entries(platformLabel).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Valor total</label>
              <input name="total" className="input" inputMode="decimal" placeholder="0,00" />
            </div>
            <div>
              <label className="label">Nº do pedido</label>
              <input name="orderNumber" className="input" />
            </div>
            <div>
              <label className="label">Vendedor</label>
              <input name="seller" className="input" />
            </div>
            <div>
              <label className="label">Chega a partir de</label>
              <input name="deliveryFrom" type="date" className="input" />
            </div>
            <div>
              <label className="label">Chega até</label>
              <input name="deliveryTo" type="date" className="input" />
            </div>
          </div>
          <input type="file" name="file" accept="image/*" className="block w-full text-sm" />
          <Submit>Salvar compra</Submit>
        </StateForm>
      </details>
    </Shell>
  );
}
