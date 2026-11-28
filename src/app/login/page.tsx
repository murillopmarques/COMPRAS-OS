import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getUser } from "@/lib/auth";
import { loginAction, setupAction } from "../actions";
import { StateForm, Submit } from "@/components/ui";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getUser()) redirect("/");
  const { next } = await searchParams;
  const firstRun = (await prisma.user.count()) === 0;
  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <div className="mb-8 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon-192.png" alt="" className="mx-auto mb-3 h-16 w-16 rounded-2xl" />
        <h1 className="text-2xl font-bold">Compras OS</h1>
        <p className="text-muted">Notebooks Goiânia</p>
      </div>
      {firstRun ? (
        <StateForm action={setupAction}>
          <p className="rounded-xl bg-card p-3 text-sm text-muted">Primeiro acesso: crie o usuário administrador.</p>
          <input name="name" placeholder="Seu nome" className="input" required />
          <input name="username" placeholder="Usuário (login)" autoCapitalize="none" className="input" required />
          <input name="password" type="password" placeholder="Senha" className="input" required />
          <Submit>Criar administrador</Submit>
        </StateForm>
      ) : (
        <StateForm action={loginAction}>
          <input type="hidden" name="next" value={next || ""} />
          <input name="username" placeholder="Usuário" autoCapitalize="none" autoComplete="username" className="input" required />
          <input name="password" type="password" placeholder="Senha" autoComplete="current-password" className="input" required />
          <Submit pendingText="Entrando…">Entrar</Submit>
        </StateForm>
      )}
    </div>
  );
}
