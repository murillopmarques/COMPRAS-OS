import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Shell } from "@/components/Shell";
import { PushToggle } from "@/components/PushSetup";
import { Submit } from "@/components/ui";
import { ago } from "@/lib/format";
import { markAllReadAction, testPushAction } from "../actions";

export default async function Notifications() {
  const user = await requireUser();
  const list = await prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 100 });
  const unread = list.filter((n) => !n.readAt).length;
  return (
    <Shell
      user={user}
      title="Alertas"
      action={
        unread > 0 && (
          <form action={markAllReadAction}>
            <Submit className="btn-ghost px-3 py-2 text-sm" pendingText="…">
              Marcar lidas
            </Submit>
          </form>
        )
      }
    >
      <PushToggle vapidKey={process.env.VAPID_PUBLIC_KEY || ""} />
      {list.length === 0 && <div className="card p-8 text-center text-muted">Sem notificações.</div>}
      <ul className="space-y-2">
        {list.map((n) => (
          <li key={n.id}>
            <Link href={n.url} className={`card block p-3 ${n.readAt ? "opacity-60" : "border-brand"}`}>
              <div className="flex justify-between gap-2">
                <b className="text-sm">{n.title}</b>
                <span className="shrink-0 text-xs text-muted">{ago(n.createdAt)}</span>
              </div>
              <div className="text-sm text-muted">{n.body}</div>
            </Link>
          </li>
        ))}
      </ul>
      <form action={testPushAction}>
        <Submit className="btn-ghost w-full text-sm" pendingText="Enviando…">
          Enviar notificação de teste
        </Submit>
      </form>
    </Shell>
  );
}
