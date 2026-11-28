"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Result = { kind: string; purchaseId?: string; linked?: number; reason?: string };

export function UploadPrints({ requestId }: { requestId?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [results, setResults] = useState<Result[]>([]);

  async function send(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setMsg(`Lendo ${files.length} print(s) com IA…`);
    setResults([]);
    const form = new FormData();
    [...files].forEach((f, i) => form.append(`file${i}`, f));
    if (requestId) form.append("req", requestId);
    try {
      const res = await fetch("/api/upload", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Falha no envio");
      setMsg(data.message);
      setResults(data.results);
      const ok = (data.results as Result[]).filter((r) => r.purchaseId);
      if (ok.length === 1) router.push(`/compras/${ok[0].purchaseId}?lida=1`);
    } catch (e) {
      setMsg("❌ " + (e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="space-y-3">
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => send(e.target.files)} />
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className="btn-primary w-full py-6 text-lg">
        {busy ? "⏳ Processando…" : "📷 Enviar print(s) da compra"}
      </button>
      {msg && <div className="card whitespace-pre-wrap p-3 text-sm">{msg}</div>}
      {results
        .filter((r) => r.purchaseId)
        .map((r) => (
          <a key={r.purchaseId} href={`/compras/${r.purchaseId}`} className="btn-ghost w-full">
            Abrir compra →
          </a>
        ))}
    </div>
  );
}
