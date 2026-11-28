import { runAllJobs } from "./lib/jobs";

// Agendador interno: cobra o comprador, lê a caixa de e-mail e checa atrasos.
// Desative com SCHEDULER=off se usar o endpoint /api/cron por um serviço externo.
if (process.env.SCHEDULER !== "off" && process.env.NEXT_PHASE !== "phase-production-build") {
  const minutes = Number(process.env.SCHEDULER_MINUTES || 5);
  const tick = () => runAllJobs().catch((e) => console.error("[scheduler]", e));
  setTimeout(tick, 15000);
  setInterval(tick, minutes * 60000);
  console.log(`[scheduler] ativo a cada ${minutes} min`);
}
