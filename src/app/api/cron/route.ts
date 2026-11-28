import { NextResponse } from "next/server";
import { runAllJobs } from "@/lib/jobs";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Para hospedagens sem processo contínuo: chame a cada 5 min (cron-job.org, Vercel Cron...). */
export async function GET(req: Request) {
  const key = new URL(req.url).searchParams.get("key") || req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!process.env.CRON_SECRET || key !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  }
  return NextResponse.json(await runAllJobs());
}
