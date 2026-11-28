import { prisma } from "./db";
import { getSettings } from "./settings";
import { adminIds, buyerIds, notifyUsers } from "./notify";
import { TZ } from "./format";
import { pollEmail } from "./email";

function nowInSP() {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23", weekday: "short" }).formatToParts(
    new Date(),
  );
  return {
    hour: Number(parts.find((p) => p.type === "hour")?.value),
    weekday: parts.find((p) => p.type === "weekday")?.value,
  };
}

/** Cobra o comprador pelas peças pendentes e escala para os admins. */
export async function runReminders() {
  const s = await getSettings();
  const { hour, weekday } = nowInSP();
  const workday = weekday !== "Sun" && (weekday !== "Sat" || s.workSaturday);
  if (!workday || hour < s.businessStartHour || hour >= s.businessEndHour) return { skipped: "fora do expediente" };

  const pending = await prisma.request.findMany({ where: { status: "PENDENTE" }, orderBy: { createdAt: "asc" } });
  const now = Date.now();
  const due = pending.filter((r) => {
    const interval = (r.urgency === "URGENTE" ? s.reminderMinutes / 2 : s.reminderMinutes) * 60000;
    return now - (r.lastReminderAt ?? r.createdAt).getTime() >= interval;
  });

  if (due.length) {
    const buyers = await buyerIds();
    const urgent = pending.filter((r) => r.urgency === "URGENTE").length;
    const msg =
      pending.length === 1
        ? {
            title: `🛒 Comprar peça — OS ${pending[0].osNumber}`,
            body: `${pending[0].part}${pending[0].model ? ` (${pending[0].model})` : ""} está aguardando compra.`,
            url: `/solicitacoes/${pending[0].id}`,
          }
        : {
            title: `🛒 ${pending.length} peças aguardando compra${urgent ? ` (${urgent} urgente${urgent > 1 ? "s" : ""})` : ""}`,
            body: pending
              .slice(0, 4)
              .map((r) => `OS ${r.osNumber}: ${r.part}`)
              .join(" • "),
            url: "/?f=PENDENTE",
          };
    await notifyUsers(buyers, msg);
    await prisma.request.updateMany({ where: { id: { in: pending.map((r) => r.id) } }, data: { lastReminderAt: new Date() } });
  }

  const late = pending.filter((r) => !r.escalatedAt && now - r.createdAt.getTime() >= s.escalateAfterHours * 3600000);
  if (late.length) {
    await notifyUsers(await adminIds(), {
      title: `⚠️ ${late.length} peça(s) sem compra há mais de ${s.escalateAfterHours}h`,
      body: late
        .slice(0, 4)
        .map((r) => `OS ${r.osNumber}: ${r.part}`)
        .join(" • "),
      url: "/?f=PENDENTE",
    });
    await prisma.request.updateMany({ where: { id: { in: late.map((r) => r.id) } }, data: { escalatedAt: new Date() } });
  }
  return { reminded: due.length ? pending.length : 0, escalated: late.length };
}

/** Avisa quando a previsão de entrega passou e a peça não chegou. */
export async function runLateDeliveries() {
  const startOfToday = new Date(new Date().toLocaleDateString("sv-SE", { timeZone: TZ }) + "T00:00:00-03:00");
  const dayAgo = new Date(Date.now() - 24 * 3600000);
  const late = await prisma.purchase.findMany({
    where: {
      status: { in: ["COMPRADO", "A_CAMINHO"] },
      deliveryTo: { lt: startOfToday },
      OR: [{ lateNotifiedAt: null }, { lateNotifiedAt: { lt: dayAgo } }],
    },
    include: { items: { include: { request: true } } },
  });
  for (const p of late) {
    const reqs = p.items.map((i) => i.request).filter((r) => r !== null);
    const os = [...new Set(reqs.map((r) => r.osNumber))].join(", ");
    await notifyUsers([...(await buyerIds()), ...(await adminIds()), ...reqs.map((r) => r.requesterId)], {
      title: `⏰ Entrega atrasada${os ? ` — OS ${os}` : ""}`,
      body: `${p.items[0]?.description.slice(0, 70) ?? "Pedido"} deveria ter chegado. Verifique com o vendedor.`,
      url: `/compras/${p.id}`,
    });
    await prisma.purchase.update({ where: { id: p.id }, data: { lateNotifiedAt: new Date() } });
  }
  return { late: late.length };
}

export async function runAllJobs() {
  const out: Record<string, unknown> = {};
  for (const [name, fn] of [
    ["email", pollEmail],
    ["reminders", runReminders],
    ["late", runLateDeliveries],
  ] as const) {
    try {
      out[name] = await fn();
    } catch (err) {
      console.error(`[jobs] ${name}`, err);
      out[name] = { error: (err as Error).message };
    }
  }
  return out;
}
