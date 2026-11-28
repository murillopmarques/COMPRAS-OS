import { headers } from "next/headers";
import { requireUser } from "@/lib/auth";
import { Shell } from "@/components/Shell";
import { CopyField } from "@/components/Copy";
import { ConfirmButton } from "@/components/ui";
import { regenerateTokenAction } from "../actions";

export default async function Shortcut() {
  const user = await requireUser();
  const h = await headers();
  const base = process.env.APP_URL || `${h.get("x-forwarded-proto") || "https"}://${h.get("host")}`;
  const url = `${base}/api/upload`;
  return (
    <Shell user={user} title="Atalho do iPhone" back="/menu">
      <p className="text-sm text-muted">
        Com o atalho, você envia o print da compra em 2 toques (ou com <b>dois toques nas costas do iPhone</b>), sem abrir o sistema. A IA
        lê o print e já avisa o técnico e a recepção.
      </p>

      <section className="card space-y-3 p-4">
        <CopyField label="URL" value={url} />
        <CopyField label="Cabeçalho Authorization (seu token pessoal — não compartilhe)" value={`Bearer ${user.apiToken}`} />
      </section>

      <section className="card space-y-2 p-4 text-sm">
        <h2 className="text-base font-bold">1) Criar o atalho “Enviar compra”</h2>
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            Abra o app <b>Atalhos</b> → <b>+</b> (novo atalho) → nomeie <b>Enviar compra</b>.
          </li>
          <li>
            Toque no ⓘ (detalhes) e ative <b>Mostrar na Planilha de Compartilhamento</b>. Em “Tipos”, deixe só <b>Imagens</b>.
          </li>
          <li>
            Adicione a ação <b>Obter Conteúdo do URL</b>:
            <ul className="mt-1 list-disc space-y-1 pl-5 text-muted">
              <li>URL: cole a URL acima</li>
              <li>Método: <b>POST</b></li>
              <li>
                Cabeçalhos: <b>Authorization</b> = cole o valor acima (começa com “Bearer”)
              </li>
              <li>
                Corpo da Solicitação: <b>Arquivo</b> → escolha <b>Entrada do Atalho</b>
              </li>
            </ul>
          </li>
          <li>
            Adicione <b>Obter Valor do Dicionário</b> → chave <b>message</b>.
          </li>
          <li>
            Adicione <b>Mostrar Notificação</b> com o <b>Valor do Dicionário</b>.
          </li>
        </ol>
        <p className="rounded-lg bg-bg p-2 text-muted">
          Uso: tire o print da compra → toque na miniatura → <b>Compartilhar</b> → <b>Enviar compra</b>. Pronto.
        </p>
      </section>

      <section className="card space-y-2 p-4 text-sm">
        <h2 className="text-base font-bold">2) Ainda mais rápido: dois toques nas costas</h2>
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            Duplique o atalho e renomeie para <b>Print da compra</b>. Desative a Planilha de Compartilhamento nele.
          </li>
          <li>
            Adicione no início a ação <b>Fazer Captura de Tela</b> e, no “Obter Conteúdo do URL”, troque o arquivo para <b>Captura de Tela</b>.
          </li>
          <li>
            iPhone: <b>Ajustes → Acessibilidade → Toque → Toque Atrás → Toque Duplo</b> → escolha <b>Print da compra</b>.
          </li>
        </ol>
        <p className="rounded-lg bg-bg p-2 text-muted">
          Uso: com a tela de “Compra realizada” aberta no app do Mercado Livre, dê <b>dois toques nas costas do iPhone</b>. O print é enviado
          na hora.
        </p>
      </section>

      <section className="card space-y-2 p-4 text-sm">
        <h2 className="text-base font-bold">3) Instalar o sistema como app</h2>
        <p>
          No Safari, abra o sistema → <b>Compartilhar</b> → <b>Adicionar à Tela de Início</b>. Abra pelo ícone e ative as notificações em
          Alertas.
        </p>
      </section>

      <form action={regenerateTokenAction}>
        <ConfirmButton message="Gerar novo token? O atalho atual vai parar de funcionar até você colar o novo." className="btn-ghost w-full text-sm">
          Gerar novo token
        </ConfirmButton>
      </form>
    </Shell>
  );
}
