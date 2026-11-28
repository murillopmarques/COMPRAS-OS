import { NextResponse } from "next/server";
import { userFromRequest } from "@/lib/auth";
import { canManagePurchases } from "@/lib/perm";
import { normalizeImage } from "@/lib/image";
import { ingest, type IngestResult } from "@/lib/ingest";
import { aiEnabled } from "@/lib/ai";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * Recebe um print de compra. Aceita:
 *  - multipart/form-data com campo "file" (ou qualquer arquivo)
 *  - corpo binário da imagem (o Atalho do iPhone envia assim)
 * Autenticação: cabeçalho Authorization: Bearer <token pessoal> ou sessão do navegador.
 */
export async function POST(req: Request) {
  const user = await userFromRequest(req);
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  if (!canManagePurchases(user)) return NextResponse.json({ error: "Apenas comprador ou admin registra compras" }, { status: 403 });
  if (!aiEnabled()) return NextResponse.json({ error: "IA não configurada (ANTHROPIC_API_KEY)" }, { status: 500 });

  let buffers: Buffer[] = [];
  let forceRequestId: string | null = new URL(req.url).searchParams.get("req");
  const type = req.headers.get("content-type") || "";
  if (type.includes("multipart/form-data")) {
    const form = await req.formData();
    for (const [k, v] of form.entries()) {
      if (typeof v !== "string") buffers.push(Buffer.from(await v.arrayBuffer()));
      else if (k === "req" && v) forceRequestId = v;
    }
  } else {
    buffers = [Buffer.from(await req.arrayBuffer())];
  }
  buffers = buffers.filter((b) => b.length > 100);
  if (!buffers.length) return NextResponse.json({ error: "Nenhuma imagem recebida" }, { status: 400 });

  const results: (IngestResult | { kind: "error"; reason: string })[] = [];
  for (const buf of buffers.slice(0, 10)) {
    try {
      const image = await normalizeImage(buf);
      const r = await ingest({ source: "PRINT", actorId: user.id, image, forceRequestId });
      results.push(r);
    } catch (err) {
      console.error("[upload]", err);
      results.push({ kind: "error" as const, reason: (err as Error).message });
    }
  }

  const ok = results.filter((r) => r.kind === "created" || r.kind === "updated");
  const summary = results
    .map((r) => {
      if (r.kind === "created" || r.kind === "updated") {
        const first = r.extraction.itens[0]?.descricao?.slice(0, 50) ?? "Compra";
        return `${r.kind === "created" ? "✅ Registrada" : "🔄 Atualizada"}: ${first}${r.linked ? ` (vinculada a ${r.linked} OS)` : " — falta vincular à OS"}`;
      }
      return `⚠️ ${"reason" in r ? r.reason : "não processado"}`;
    })
    .join("\n");

  const base = process.env.APP_URL || new URL(req.url).origin;
  const firstId = ok[0] && "purchaseId" in ok[0] ? ok[0].purchaseId : null;
  // `message` é exibido pelo Atalho do iPhone como notificação
  return NextResponse.json({
    ok: ok.length > 0,
    message: summary,
    url: firstId ? `${base}/compras/${firstId}` : base,
    results: results.map((r) => ("extraction" in r ? { ...r, extraction: undefined } : r)),
  });
}
