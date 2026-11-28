import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { ingest } from "./ingest";
import { aiEnabled } from "./ai";

const DEFAULT_FROM = "mercadolivre,mercadolibre,shopee,aliexpress,amazon";
const ORDER_SUBJECT = /compr|pedido|envi|entreg|cheg|caminho|cancel|pagamento|aprovad|despach|rastre|order|shipped|delivered/i;

export function emailEnabled() {
  return Boolean(process.env.IMAP_HOST && process.env.IMAP_USER && process.env.IMAP_PASSWORD);
}

function htmlToText(html: string) {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

/** Processa um e-mail bruto (RFC822). Usado pelo IMAP e pelo webhook de entrada. */
export async function processRawEmail(raw: Buffer | string) {
  const mail = await simpleParser(raw);
  const subject = mail.subject || "";
  const from = mail.from?.text || "";
  // E-mail encaminhado: o remetente original aparece no corpo, então checamos ambos.
  const text = (mail.text && mail.text.trim().length > 50 ? mail.text : htmlToText(String(mail.html || mail.textAsHtml || ""))).slice(
    0,
    60000,
  );
  const allowed = (process.env.EMAIL_ALLOWED_FROM || DEFAULT_FROM).split(",").map((s) => s.trim().toLowerCase());
  const haystack = `${from}\n${text.slice(0, 3000)}`.toLowerCase();
  if (!allowed.some((d) => d && haystack.includes(d))) return { kind: "ignored" as const, reason: `remetente fora da lista: ${from}` };
  if (!ORDER_SUBJECT.test(subject)) return { kind: "ignored" as const, reason: `assunto não parece pedido: ${subject}` };
  return ingest({ source: "EMAIL", email: { subject, from, text, messageId: mail.messageId || null } });
}

let running = false;

/** Lê e-mails não lidos da caixa dedicada e processa os que são de pedidos. */
export async function pollEmail() {
  if (!emailEnabled() || !aiEnabled() || running) return { processed: 0 };
  running = true;
  const client = new ImapFlow({
    host: process.env.IMAP_HOST!,
    port: Number(process.env.IMAP_PORT || 993),
    secure: process.env.IMAP_SECURE !== "false",
    auth: { user: process.env.IMAP_USER!, pass: process.env.IMAP_PASSWORD! },
    logger: false,
  });
  let processed = 0;
  try {
    await client.connect();
    const lock = await client.getMailboxLock(process.env.IMAP_MAILBOX || "INBOX");
    try {
      const uids = (await client.search({ seen: false }, { uid: true })) || [];
      for (const uid of uids.slice(0, 30)) {
        const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
        if (!msg || !msg.source) continue;
        try {
          const r = await processRawEmail(msg.source);
          console.log("[email]", uid, r.kind, "reason" in r ? r.reason : "");
          processed++;
        } catch (err) {
          console.error("[email] erro ao processar", uid, err);
        }
        await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });
      }
    } finally {
      lock.release();
    }
    await client.logout();
  } catch (err) {
    console.error("[email] falha IMAP", (err as Error).message);
  } finally {
    running = false;
  }
  return { processed };
}
