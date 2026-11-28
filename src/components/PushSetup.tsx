"use client";

import { useEffect, useState } from "react";

type Status = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

function usePush(vapidKey: string) {
  const [status, setStatus] = useState<Status>("loading");

  useEffect(() => {
    (async () => {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      const standalone =
        window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone;
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        setStatus(ios && !standalone ? "ios-install" : "unsupported");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      if (Notification.permission === "denied") return setStatus("denied");
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        // reenvia para garantir que o servidor conhece este aparelho
        fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub) });
        setStatus("on");
      } else setStatus("off");
    })().catch(() => setStatus("unsupported"));
  }, []);

  async function enable() {
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setStatus(perm === "denied" ? "denied" : "off");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidKey) });
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub),
      });
      setStatus(res.ok ? "on" : "off");
    } catch (e) {
      alert("Não foi possível ativar: " + (e as Error).message);
    }
  }
  return { status, enable };
}

export function PushBanner({ vapidKey }: { vapidKey: string }) {
  const { status, enable } = usePush(vapidKey);
  if (!vapidKey || status === "loading" || status === "on" || status === "unsupported") return null;
  return <PushCard status={status} enable={enable} />;
}

export function PushToggle({ vapidKey }: { vapidKey: string }) {
  const { status, enable } = usePush(vapidKey);
  if (!vapidKey) return <div className="card p-4 text-sm text-muted">Push não configurado no servidor (VAPID).</div>;
  if (status === "on") return <div className="card p-4 text-sm">✅ Notificações ativas neste aparelho.</div>;
  if (status === "loading") return null;
  if (status === "unsupported") return <div className="card p-4 text-sm text-muted">Este navegador não suporta notificações push.</div>;
  return <PushCard status={status} enable={enable} />;
}

function PushCard({ status, enable }: { status: Status; enable: () => void }) {
  if (status === "ios-install")
    return (
      <div className="card border-brand p-4 text-sm">
        <b>📲 Instale o app para receber notificações</b>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted">
          <li>Abra este site no <b>Safari</b></li>
          <li>Toque em <b>Compartilhar</b> (quadrado com seta ↑)</li>
          <li>Escolha <b>Adicionar à Tela de Início</b></li>
          <li>Abra o app pelo ícone e ative as notificações</li>
        </ol>
      </div>
    );
  if (status === "denied")
    return (
      <div className="card border-red-300 p-4 text-sm">
        🔕 Notificações bloqueadas. No iPhone: Ajustes → Notificações → Compras OS → Permitir.
      </div>
    );
  return (
    <div className="card flex items-center gap-3 border-brand p-4">
      <div className="flex-1 text-sm">
        <b>Ative as notificações</b>
        <div className="text-muted">Para saber na hora quando uma peça for pedida, comprada ou chegar.</div>
      </div>
      <button onClick={enable} className="btn-primary px-3 py-2 text-sm">
        Ativar
      </button>
    </div>
  );
}
