import { redirect } from "next/navigation";
import type { User } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { aiEnabled } from "@/lib/ai";
import { emailEnabled } from "@/lib/email";
import { Shell } from "@/components/Shell";
import { StateForm, Submit } from "@/components/ui";
import { saveSettingsAction, saveUserAction } from "../actions";

export default async function Config() {
  const user = await requireUser();
  if (!user.isAdmin) redirect("/");
  const s = await getSettings();
  const users = await prisma.user.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }] });

  return (
    <Shell user={user} title="Configurações" back="/menu">
      <section className="card space-y-1 p-4 text-sm">
        <h2 className="mb-1 text-base font-bold">Integrações</h2>
        <Status ok={aiEnabled()} label="Leitura de prints e e-mails por IA" hint="ANTHROPIC_API_KEY" />
        <Status ok={emailEnabled()} label={`Caixa de e-mail de compras${process.env.IMAP_USER ? ` (${process.env.IMAP_USER})` : ""}`} hint="IMAP_HOST / IMAP_USER / IMAP_PASSWORD" />
        <Status ok={Boolean(process.env.VAPID_PUBLIC_KEY)} label="Notificações push" hint="VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY" />
      </section>

      <section className="card p-4">
        <h2 className="mb-3 text-base font-bold">Usuários</h2>
        <div className="space-y-2">
          {users.map((u) => (
            <details key={u.id} className="rounded-xl border border-line">
              <summary className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2.5">
                <span className={u.active ? "" : "text-muted line-through"}>
                  <b>{u.name}</b> <span className="text-xs text-muted">@{u.username}</span>
                </span>
                <span className="text-xs text-muted">{roles(u)}</span>
              </summary>
              <div className="border-t border-line p-3">
                <UserForm u={u} />
              </div>
            </details>
          ))}
        </div>
        <details className="mt-3 rounded-xl border border-dashed border-brand">
          <summary className="cursor-pointer px-3 py-2.5 font-semibold text-brand">+ Novo usuário</summary>
          <div className="border-t border-line p-3">
            <UserForm />
          </div>
        </details>
      </section>

      <section className="card p-4">
        <h2 className="mb-3 text-base font-bold">Regras</h2>
        <form action={saveSettingsAction} className="space-y-4 text-sm">
          <label className="flex items-start gap-3">
            <input type="checkbox" name="techSeeAll" defaultChecked={s.techSeeAll} className="mt-1 h-5 w-5" />
            <span>
              <b>Todos os técnicos veem todas as solicitações e compras</b>
              <span className="block text-muted">Desligado: cada técnico vê só as suas (dá para liberar por usuário).</span>
            </span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <Num name="reminderMinutes" label="Cobrar comprador a cada (min)" v={s.reminderMinutes} hint="Urgentes: metade do tempo" />
            <Num name="escalateAfterHours" label="Avisar admins após (horas)" v={s.escalateAfterHours} />
            <Num name="businessStartHour" label="Expediente: início (h)" v={s.businessStartHour} />
            <Num name="businessEndHour" label="Expediente: fim (h)" v={s.businessEndHour} />
            <Num name="autoLinkMinConfidence" label="Vincular automático se confiança ≥ (%)" v={s.autoLinkMinConfidence} />
          </div>
          <label className="flex items-center gap-3">
            <input type="checkbox" name="workSaturday" defaultChecked={s.workSaturday} className="h-5 w-5" /> Cobrar também aos sábados
          </label>
          <Submit>Salvar regras</Submit>
        </form>
      </section>
    </Shell>
  );
}

function roles(u: User) {
  return [u.isAdmin && "Admin", u.isBuyer && "Comprador", u.canReceive && "Recebe", u.seeAll && "Vê tudo"].filter(Boolean).join(" · ") || "Técnico";
}

function UserForm({ u }: { u?: User }) {
  return (
    <StateForm action={saveUserAction} className="space-y-3 text-sm" okText="Salvo." resetOnOk={!u}>
      {u && <input type="hidden" name="id" value={u.id} />}
      <div className="grid grid-cols-2 gap-2">
        <input name="name" defaultValue={u?.name} placeholder="Nome" className="input" required />
        <input name="username" defaultValue={u?.username} placeholder="Usuário (login)" autoCapitalize="none" className="input" required />
      </div>
      <input name="password" type="password" placeholder={u ? "Nova senha (deixe vazio para manter)" : "Senha"} className="input" />
      <div className="grid grid-cols-2 gap-2">
        <Check name="isAdmin" label="Admin (recepção)" v={u?.isAdmin} />
        <Check name="isBuyer" label="Comprador" v={u?.isBuyer} />
        <Check name="canReceive" label="Confirma chegada" v={u?.canReceive} />
        <Check name="seeAll" label="Vê todas as compras" v={u?.seeAll} />
        {u && <Check name="active" label="Ativo" v={u.active} />}
      </div>
      <Submit>{u ? "Salvar" : "Criar usuário"}</Submit>
    </StateForm>
  );
}

function Check({ name, label, v }: { name: string; label: string; v?: boolean }) {
  return (
    <label className="flex items-center gap-2 rounded-lg border border-line px-2 py-2">
      <input type="checkbox" name={name} defaultChecked={v} className="h-5 w-5" /> {label}
    </label>
  );
}

function Num({ name, label, v, hint }: { name: string; label: string; v: number; hint?: string }) {
  return (
    <div>
      <label className="label">{label}</label>
      <input name={name} type="number" defaultValue={v} className="input" inputMode="numeric" />
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
}

function Status({ ok, label, hint }: { ok: boolean; label: string; hint: string }) {
  return (
    <div className="flex items-start gap-2">
      <span>{ok ? "🟢" : "⚪️"}</span>
      <span>
        {label}
        {!ok && <span className="block text-xs text-muted">Não configurado ({hint})</span>}
      </span>
    </div>
  );
}
