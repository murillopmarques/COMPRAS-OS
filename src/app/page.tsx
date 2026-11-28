import Link from "next/link";
import type { Prisma, RequestStatus } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { canConfirmArrival, canManagePurchases, requestScope, seesAll } from "@/lib/perm";
import { Shell } from "@/components/Shell";
import { RequestCard } from "@/components/RequestCard";
import { PushBanner } from "@/components/PushSetup";

const FILTERS: { key: string; label: string; status?: RequestStatus[] }[] = [
  { key: "ABERTOS", label: "Em aberto", status: ["PENDENTE", "COMPRADO", "A_CAMINHO", "CHEGOU"] },
  { key: "PENDENTE", label: "Comprar", status: ["PENDENTE"] },
  { key: "COMPRADO", label: "Comprados", status: ["COMPRADO", "A_CAMINHO"] },
  { key: "CHEGOU", label: "Chegaram", status: ["CHEGOU"] },
  { key: "RECEBIDO", label: "Concluídos", status: ["RECEBIDO"] },
  { key: "CANCELADO", label: "Cancelados", status: ["CANCELADO"] },
  { key: "TODOS", label: "Todos" },
];

export default async function Home({ searchParams }: { searchParams: Promise<{ f?: string; q?: string; meus?: string }> }) {
  const user = await requireUser();
  const settings = await getSettings();
  const { f = "ABERTOS", q, meus } = await searchParams;
  const filter = FILTERS.find((x) => x.key === f) ?? FILTERS[0];

  const where: Prisma.RequestWhereInput = {
    ...requestScope(user, settings),
    ...(filter.status ? { status: { in: filter.status } } : {}),
    ...(meus ? { requesterId: user.id } : {}),
    ...(q
      ? {
          OR: [
            { osNumber: { contains: q, mode: "insensitive" } },
            { part: { contains: q, mode: "insensitive" } },
            { model: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [rows, pendingCount, toLink, toArrive] = await Promise.all([
    prisma.request.findMany({
      where,
      include: {
        requester: { select: { name: true } },
        items: { take: 1, include: { purchase: { select: { deliveryFrom: true, deliveryTo: true, deliveryText: true, platform: true } } } },
      },
      orderBy: [{ status: "asc" }, { urgency: "desc" }, { createdAt: "desc" }],
      take: 200,
    }),
    prisma.request.count({ where: { ...requestScope(user, settings), status: "PENDENTE" } }),
    canManagePurchases(user) ? prisma.purchase.count({ where: { status: "A_VINCULAR" } }) : 0,
    canConfirmArrival(user) ? prisma.purchase.count({ where: { status: { in: ["COMPRADO", "A_CAMINHO"] } } }) : 0,
  ]);

  const qs = (k: string) => `/?f=${k}${q ? `&q=${encodeURIComponent(q)}` : ""}${meus ? "&meus=1" : ""}`;

  return (
    <Shell
      user={user}
      title={`Olá, ${user.name.split(" ")[0]}`}
      action={
        <Link href="/solicitacoes/nova" className="btn-primary px-3 py-2 text-sm">
          + Peça
        </Link>
      }
    >
      <PushBanner vapidKey={process.env.VAPID_PUBLIC_KEY || ""} />

      {canManagePurchases(user) && (
        <div className="grid grid-cols-2 gap-3">
          <Link href="/?f=PENDENTE" className={`card p-4 ${pendingCount ? "border-amber-400" : ""}`}>
            <div className="text-3xl font-bold">{pendingCount}</div>
            <div className="text-sm text-muted">peça(s) para comprar</div>
          </Link>
          <Link href="/compras?f=A_VINCULAR" className={`card p-4 ${toLink ? "border-orange-400" : ""}`}>
            <div className="text-3xl font-bold">{toLink}</div>
            <div className="text-sm text-muted">compra(s) sem OS</div>
          </Link>
        </div>
      )}
      {!canManagePurchases(user) && canConfirmArrival(user) && toArrive > 0 && (
        <Link href="/compras?f=A_CAMINHO" className="card block border-indigo-400 p-4">
          <b>{toArrive}</b> encomenda(s) a caminho — toque para confirmar chegada
        </Link>
      )}

      <form className="flex gap-2">
        <input type="hidden" name="f" value={filter.key} />
        <input name="q" defaultValue={q} placeholder="Buscar OS, peça ou modelo" className="input" inputMode="search" />
        {meus && <input type="hidden" name="meus" value="1" />}
      </form>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {FILTERS.map((x) => (
          <Link
            key={x.key}
            href={qs(x.key)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium ${
              x.key === filter.key ? "border-brand bg-brand text-brand-fg" : "border-line bg-card"
            }`}
          >
            {x.label}
            {x.key === "PENDENTE" && pendingCount > 0 && ` (${pendingCount})`}
          </Link>
        ))}
        {seesAll(user, settings) && (
          <Link
            href={meus ? `/?f=${filter.key}` : `/?f=${filter.key}&meus=1`}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium ${meus ? "border-brand bg-brand text-brand-fg" : "border-line bg-card"}`}
          >
            Só as minhas
          </Link>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="card p-8 text-center text-muted">
          Nada por aqui.
          <div className="mt-4">
            <Link href="/solicitacoes/nova" className="btn-primary">
              + Solicitar peça
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <RequestCard key={r.id} r={r} />
          ))}
        </div>
      )}
    </Shell>
  );
}
