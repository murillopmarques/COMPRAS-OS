# Compras OS — Notebooks Goiânia

Sistema web (instalável no iPhone como app) para controlar a compra de peças pedidas pelos técnicos e ligadas às OS do INFOR OS.

## Como funciona

1. **O técnico solicita a peça**: informa o nº da OS, a peça, o modelo e a urgência. O comprador recebe uma notificação na hora.
2. **O comprador é cobrado**: enquanto a peça não for comprada, ele recebe lembretes no horário de expediente (urgentes com o dobro da frequência). Depois de X horas sem compra, os admins (recepção) também são avisados.
3. **A compra é registrada sem digitação**:
   - **E-mail automático**: os e-mails de pedido do Mercado Livre, Shopee etc. são encaminhados para uma caixa dedicada. O sistema lê, extrai os dados com IA e registra sozinho.
   - **Print pelo iPhone**: com o Atalho "Enviar compra" (compartilhar o print) ou com dois toques nas costas do iPhone.
   - **Print pelo app** ou **registro manual**.
4. **A IA lê** produto, valor, vendedor, nº do pedido e previsão de entrega, e **vincula à solicitação pendente** que corresponde. Um pedido pode atender várias OS. Se a IA não tiver certeza, o comprador vincula com um toque.
5. **Técnico e admins são notificados**: "✅ Peça comprada — OS 4521 • previsão 02/12 a 04/12". Tocar na notificação abre os detalhes da compra, o print e a OS.
6. **E-mails de envio, entrega e cancelamento** atualizam a compra sozinhos. Um cancelamento devolve a peça para a fila de compra.
7. **A recepção confirma "Encomenda chegou"**, e o técnico é avisado.
8. **O técnico confirma "Recebi a peça"**, com foto opcional.
9. Se a previsão de entrega passar sem a peça chegar, comprador, admins e técnico são alertados.

## Permissões (Menu → Usuários e configurações)

| Permissão | O que faz |
|---|---|
| Admin (recepção) | Vê tudo, configura, recebe aviso de toda compra e das cobranças escaladas |
| Comprador | Vê tudo, registra e vincula compras, recebe as cobranças |
| Confirma chegada | Pode marcar que a encomenda chegou |
| Vê todas as compras | Técnico que enxerga as solicitações de todos |
| (técnico padrão) | Solicita peças e vê só as suas |

Também existe a opção global "Todos os técnicos veem tudo".

## Encaminhamento de e-mail (somente pedidos)

1. Crie uma conta de e-mail **só para o sistema** (ex.: um Gmail novo). Ative a verificação em 2 etapas e gere uma **senha de app**. Coloque-a em `IMAP_USER`/`IMAP_PASSWORD`.
2. No Gmail da conta do Mercado Livre, crie um **filtro**:
   - **De:** `mercadolivre.com OR mercadolibre.com OR shopee OR aliexpress`
   - **Contém as palavras:** `compra OR pedido OR enviado OR entregue OR chega OR cancelado`
   - Ação: **Encaminhar para** o e-mail do sistema. O Gmail pede uma confirmação: abra o e-mail de confirmação na caixa do sistema e clique no link.
3. Propagandas são barradas em duas camadas: o filtro do Gmail e, no sistema, uma checagem de remetente e assunto seguida da classificação da IA. A IA marca ofertas como "outro" e as descarta.

## Instalação

Requisitos: Node 20+ e PostgreSQL.

```bash
cp .env.example .env   # preencha as variáveis
npm install
npx prisma migrate deploy
npm run build
npm start              # aplica migrações e sobe em :3000
```

No primeiro acesso, a tela de login pede a criação do administrador.

**Hospedagem sugerida:** Railway ou Render, com um serviço Node e um Postgres (~US$ 5–10/mês). O agendador interno roda dentro do processo. Em hospedagens sem processo contínuo (ex.: Vercel), use `SCHEDULER=off` e chame `GET /api/cron?key=CRON_SECRET` a cada 5 min (ex.: cron-job.org).

Push no iPhone exige **HTTPS** e o app **adicionado à Tela de Início** (iOS 16.4+).

## Atalho do iPhone

Menu → **Atalho do iPhone** mostra a URL, o token pessoal e o passo a passo. Resumo: o atalho faz `POST /api/upload` com a imagem no corpo e o cabeçalho `Authorization: Bearer <token>`, e depois mostra a resposta (`message`) como notificação.

## Endpoints

| Rota | Uso |
|---|---|
| `POST /api/upload` | Envia print(s) (multipart ou binário). Auth: token pessoal ou sessão |
| `GET /api/cron?key=` | Roda cobranças, leitura de e-mail e atrasos |
| `POST /api/inbound/email` | Recebe e-mail bruto (RFC822) de serviços de entrada. Auth: `INBOUND_SECRET` |

## Testes

`npx tsx scripts/test-ingest.ts` testa vínculo, envio, cancelamento, baixa confiança e cobranças com extração simulada (não usa a IA). Usa o banco configurado em `.env`.

## Stack

Next.js 15 (App Router, server actions), Prisma + PostgreSQL, Claude (Anthropic) para ler prints e e-mails, Web Push (VAPID), IMAP (imapflow).
