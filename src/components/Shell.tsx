import Link from "next/link";
import type { User } from "@prisma/client";
import { prisma } from "@/lib/db";
import { canManagePurchases } from "@/lib/perm";

export async function Shell({
  user,
  title,
  back,
  children,
  action,
}: {
  user: User;
  title: string;
  back?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  const unread = await prisma.notification.count({ where: { userId: user.id, readAt: null } });
  const manager = canManagePurchases(user);
  return (
    <div className="mx-auto min-h-dvh max-w-2xl pb-28">
      <header className="sticky top-0 z-20 border-b border-line bg-bg/90 px-4 pb-3 pt-[max(env(safe-area-inset-top),12px)] backdrop-blur">
        <div className="flex items-center gap-3">
          {back && (
            <Link href={back} className="-ml-1 rounded-lg px-1 text-2xl leading-none text-brand" aria-label="Voltar">
              ‹
            </Link>
          )}
          <h1 className="min-w-0 flex-1 truncate text-xl font-bold">{title}</h1>
          {action}
        </div>
      </header>
      <main className="space-y-4 px-4 pt-4">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card/95 pb-[max(env(safe-area-inset-bottom),8px)] backdrop-blur">
        <div className="mx-auto grid max-w-2xl grid-cols-5 text-center text-[11px] font-medium text-muted">
          <NavItem href="/" icon="📋" label="Pedidos" />
          <NavItem href="/compras" icon="🛍️" label="Compras" />
          <Link href={manager ? "/compras/nova" : "/solicitacoes/nova"} className="-mt-5 flex flex-col items-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-brand text-3xl text-brand-fg shadow-lg">
              {manager ? "📷" : "+"}
            </span>
            <span className="mt-0.5">{manager ? "Registrar" : "Solicitar"}</span>
          </Link>
          <NavItem href="/notificacoes" icon="🔔" label="Alertas" badge={unread} />
          <NavItem href="/menu" icon="☰" label="Menu" />
        </div>
      </nav>
    </div>
  );
}

function NavItem({ href, icon, label, badge }: { href: string; icon: string; label: string; badge?: number }) {
  return (
    <Link href={href} className="relative flex flex-col items-center gap-0.5 py-2">
      <span className="text-xl leading-none">{icon}</span>
      <span>{label}</span>
      {!!badge && (
        <span className="absolute right-[22%] top-1 min-w-[18px] rounded-full bg-red-600 px-1 text-[10px] font-bold leading-[18px] text-white">
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </Link>
  );
}
