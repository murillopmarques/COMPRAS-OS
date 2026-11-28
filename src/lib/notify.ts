import * as webpush from "web-push";
import { prisma } from "./db";

let configured = false;
function setup() {
  if (configured) return true;
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return false;
  webpush.setVapidDetails(VAPID_SUBJECT || "mailto:admin@example.com", VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  configured = true;
  return true;
}

export type Message = { title: string; body: string; url: string };

/** Grava a notificação no sistema e envia push para todos os aparelhos do usuário. */
export async function notifyUsers(userIds: string[], msg: Message, exceptUserId?: string) {
  const ids = [...new Set(userIds)].filter((id) => id && id !== exceptUserId);
  if (!ids.length) return;
  await prisma.notification.createMany({ data: ids.map((userId) => ({ userId, ...msg })) });
  if (!setup()) return;
  const subs = await prisma.pushSubscription.findMany({ where: { userId: { in: ids } } });
  const payload = JSON.stringify({ ...msg, tag: msg.url });
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
          TTL: 60 * 60 * 24,
          urgency: "high",
        });
      } catch (err: unknown) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
        else console.error("[push] falha", status, (err as Error).message);
      }
    }),
  );
}

export async function buyerIds() {
  return (await prisma.user.findMany({ where: { active: true, isBuyer: true }, select: { id: true } })).map((u) => u.id);
}

export async function adminIds() {
  return (await prisma.user.findMany({ where: { active: true, isAdmin: true }, select: { id: true } })).map((u) => u.id);
}

export async function receiverIds() {
  return (
    await prisma.user.findMany({
      where: { active: true, OR: [{ isAdmin: true }, { canReceive: true }] },
      select: { id: true },
    })
  ).map((u) => u.id);
}

export async function logEvent(message: string, ref: { userId?: string | null; requestId?: string; purchaseId?: string }) {
  await prisma.event.create({ data: { message, userId: ref.userId ?? null, requestId: ref.requestId, purchaseId: ref.purchaseId } });
}
