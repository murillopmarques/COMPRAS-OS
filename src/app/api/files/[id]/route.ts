import { getUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { seesAll } from "@/lib/perm";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return new Response("Não autorizado", { status: 401 });
  const { id } = await params;
  const file = await prisma.attachment.findUnique({
    where: { id },
    include: {
      purchase: { include: { items: { include: { request: true } } } },
      receivedRequests: true,
    },
  });
  if (!file) return new Response("Não encontrado", { status: 404 });
  if (!seesAll(user, await getSettings())) {
    const mine =
      file.purchase?.items.some((i) => i.request?.requesterId === user.id) ||
      file.receivedRequests.some((r) => r.requesterId === user.id);
    if (!mine) return new Response("Sem permissão", { status: 403 });
  }
  return new Response(Buffer.from(file.data), {
    headers: { "Content-Type": file.mime, "Cache-Control": "private, max-age=86400" },
  });
}
