import { NextResponse } from "next/server";
import { processRawEmail } from "@/lib/email";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * Alternativa ao IMAP: serviços de e-mail de entrada (Cloudflare Email Workers, etc.)
 * podem postar aqui o e-mail bruto (RFC822). Requer Authorization: Bearer <INBOUND_SECRET>.
 */
export async function POST(req: Request) {
  const key = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!process.env.INBOUND_SECRET || key !== process.env.INBOUND_SECRET) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  }
  const raw = Buffer.from(await req.arrayBuffer());
  const r = await processRawEmail(raw);
  return NextResponse.json({ kind: r.kind, reason: "reason" in r ? r.reason : undefined });
}
