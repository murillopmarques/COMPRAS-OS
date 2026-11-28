import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";

export const ExtractionSchema = z.object({
  tipo: z
    .enum(["compra", "envio", "entrega", "cancelamento", "outro"])
    .describe(
      "compra = confirmação/print de pedido feito; envio = pedido despachado/a caminho; entrega = pedido entregue; cancelamento = pedido cancelado/devolvido; outro = propaganda, oferta, pergunta, avaliação ou qualquer coisa que não seja um pedido",
    ),
  plataforma: z.enum(["MERCADO_LIVRE", "SHOPEE", "ALIEXPRESS", "AMAZON", "OUTRO"]),
  numero_pedido: z.string().nullable().describe("Número/ID do pedido ou da compra, só dígitos/letras, sem #"),
  vendedor: z.string().nullable(),
  itens: z.array(
    z.object({
      descricao: z.string().describe("Título do produto como aparece no pedido"),
      quantidade: z.number().int(),
      preco_unitario: z.number().nullable(),
      solicitacao_id: z
        .string()
        .nullable()
        .describe("id da solicitação pendente que este item atende, ou null se nenhuma corresponder"),
      confianca: z.number().int().describe("0 a 100: certeza de que o item corresponde à solicitação escolhida"),
    }),
  ),
  total: z.number().nullable().describe("Valor total pago, em reais"),
  frete: z.number().nullable(),
  data_compra: z.string().nullable().describe("YYYY-MM-DD"),
  previsao_entrega_inicio: z.string().nullable().describe("YYYY-MM-DD"),
  previsao_entrega_fim: z.string().nullable().describe("YYYY-MM-DD"),
  previsao_texto: z.string().nullable().describe("Texto original da previsão, ex: 'Chega entre quarta e sexta'"),
  codigo_rastreio: z.string().nullable(),
  observacoes: z.string().nullable(),
});

export type Extraction = z.infer<typeof ExtractionSchema>;

export type OpenRequest = {
  id: string;
  osNumber: string;
  part: string;
  model: string | null;
  quantity: number;
  requester: string;
  createdAt: Date;
};

const SYSTEM = `Você trabalha no setor de compras de uma assistência técnica de notebooks (Notebooks Goiânia).
Você recebe prints de tela de compras feitas em apps (Mercado Livre, Shopee, AliExpress, Amazon...) ou e-mails dessas lojas, e devolve os dados estruturados.

Regras:
- Leia somente o que está no conteúdo. Não invente valores: se algo não aparece, use null.
- Datas no formato YYYY-MM-DD. Use a data de hoje informada para deduzir o ano e converter expressões como "amanhã", "quarta-feira" ou "entre 2 e 5 de dezembro". Se houver uma única data de entrega, repita-a em início e fim.
- Valores em reais como número (ex: 189.9).
- E-mails de propaganda, ofertas, carrinho abandonado, perguntas, avaliações ou "produtos que você viu" são tipo "outro".
- Vínculo: para cada item, escolha a solicitação pendente que ele atende comparando peça, modelo e part number. Use null se nenhuma servir. A confiança deve ser alta (>=80) apenas quando peça e modelo batem claramente. Um mesmo pedido pode atender solicitações de OS diferentes. Não use a mesma solicitação para dois itens, a menos que seja claramente a mesma peça dividida.`;

function describeRequests(reqs: OpenRequest[]) {
  if (!reqs.length) return "Não há solicitações pendentes.";
  return reqs
    .map(
      (r) =>
        `- id=${r.id} | OS ${r.osNumber} | peça: ${r.part}${r.model ? ` | modelo: ${r.model}` : ""} | qtd ${r.quantity} | técnico: ${r.requester} | pedida em ${r.createdAt.toISOString().slice(0, 10)}`,
    )
    .join("\n");
}

export function aiEnabled() {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

export async function extractPurchase(
  input: { image?: { data: Buffer; mime: "image/jpeg" | "image/png" }; email?: { subject: string; from: string; text: string } },
  openRequests: OpenRequest[],
): Promise<Extraction> {
  const client = new Anthropic();
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (input.image) {
    content.push({
      type: "image",
      source: { type: "base64", media_type: input.image.mime, data: input.image.data.toString("base64") },
    });
  }
  let instruction = `Hoje é ${today}.\n\nSolicitações pendentes de compra:\n${describeRequests(openRequests)}\n\n`;
  if (input.email) {
    instruction += `E-mail recebido\nDe: ${input.email.from}\nAssunto: ${input.email.subject}\n\n${input.email.text}\n\n`;
  }
  instruction += input.image ? "Extraia os dados da compra mostrada neste print." : "Extraia os dados deste e-mail.";
  content.push({ type: "text", text: instruction });

  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: betaZodOutputFormat(ExtractionSchema) },
    system: SYSTEM,
    messages: [{ role: "user", content }],
  });

  if (response.stop_reason === "refusal") throw new Error("A IA recusou processar este conteúdo.");
  if (!response.parsed_output) throw new Error(`Não foi possível ler a compra (stop_reason=${response.stop_reason}).`);
  return response.parsed_output;
}
