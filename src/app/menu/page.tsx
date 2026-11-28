import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { canManagePurchases } from "@/lib/perm";
import { Shell } from "@/components/Shell";
import { StateForm, Submit } from "@/components/ui";
import { changePasswordAction, logoutAction } from "../actions";

export default async function Menu() {
  const user = await requireUser();
  const roles = [user.isAdmin && "Admin", user.isBuyer && "Comprador", user.canReceive && "Recebe encomendas", "Técnico"].filter(Boolean);
  return (
    <Shell user={user} title="Menu">
      <div className="card p-4">
        <div className="text-lg font-bold">{user.name}</div>
        <div className="text-sm text-muted">
          @{user.username} • {roles.join(" • ")}
        </div>
      </div>
      <nav className="card divide-y divide-line">
        <MenuLink href="/solicitacoes/nova" label="➕ Solicitar peça" />
        {canManagePurchases(user) && <MenuLink href="/compras/nova" label="📷 Registrar compra" />}
        {canManagePurchases(user) && <MenuLink href="/atalho" label="📲 Atalho do iPhone (enviar print rápido)" />}
        <MenuLink href="/notificacoes" label="🔔 Notificações" />
        {user.isAdmin && <MenuLink href="/config" label="⚙️ Usuários e configurações" />}
      </nav>
      <details className="card p-4">
        <summary className="cursor-pointer font-semibold">Trocar senha</summary>
        <StateForm action={changePasswordAction} className="mt-3 space-y-3" okText="Senha alterada." resetOnOk>
          <input name="current" type="password" placeholder="Senha atual" className="input" required />
          <input name="next" type="password" placeholder="Nova senha" className="input" required />
          <Submit>Salvar</Submit>
        </StateForm>
      </details>
      <form action={logoutAction}>
        <Submit className="btn-danger w-full" pendingText="Saindo…">
          Sair
        </Submit>
      </form>
    </Shell>
  );
}

function MenuLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="flex items-center justify-between px-4 py-3.5">
      {label} <span className="text-muted">›</span>
    </Link>
  );
}
