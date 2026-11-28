import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { canManagePurchases } from "@/lib/perm";
import { Shell } from "@/components/Shell";
import { StateForm, Submit } from "@/components/ui";
import { createRequestAction } from "../../actions";

export default async function NewRequest() {
  const user = await requireUser();
  const users = canManagePurchases(user)
    ? await prisma.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } })
    : [];
  return (
    <Shell user={user} title="Solicitar peça" back="/">
      <StateForm action={createRequestAction}>
        <div className="grid grid-cols-[1fr_90px] gap-3">
          <div>
            <label className="label">Nº da OS (INFOR OS) *</label>
            <input name="osNumber" className="input text-lg font-semibold" inputMode="numeric" required autoFocus />
          </div>
          <div>
            <label className="label">Qtd</label>
            <input name="quantity" type="number" min={1} defaultValue={1} className="input" inputMode="numeric" />
          </div>
        </div>
        <div>
          <label className="label">Peça *</label>
          <input name="part" className="input" placeholder="Ex: Tela 15.6 slim 30 pinos" required />
        </div>
        <div>
          <label className="label">Modelo do equipamento / part number</label>
          <input name="model" className="input" placeholder="Ex: Dell Inspiron 3501 — NT156WHM-N42" />
        </div>
        <div>
          <label className="label">Link sugerido (opcional)</label>
          <input name="link" type="url" className="input" placeholder="Cole o link do anúncio" />
        </div>
        <div>
          <label className="label">Observações</label>
          <textarea name="notes" rows={2} className="input" placeholder="Cor, versão, vendedor preferido…" />
        </div>
        <fieldset className="grid grid-cols-2 gap-2">
          <label className="card flex items-center gap-2 p-3">
            <input type="radio" name="urgency" value="NORMAL" defaultChecked /> Normal
          </label>
          <label className="card flex items-center gap-2 border-red-300 p-3 text-red-600">
            <input type="radio" name="urgency" value="URGENTE" /> 🔴 Urgente
          </label>
        </fieldset>
        {users.length > 0 && (
          <div>
            <label className="label">Técnico solicitante</label>
            <select name="requesterId" defaultValue={user.id} className="input">
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <Submit pendingText="Enviando…">Solicitar compra</Submit>
        <p className="text-center text-xs text-muted">O comprador será notificado na hora e cobrado até a compra ser registrada.</p>
      </StateForm>
    </Shell>
  );
}
