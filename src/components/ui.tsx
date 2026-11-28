"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";

export function Submit({ children, className = "btn-primary w-full", pendingText = "Salvando…" }: { children: React.ReactNode; className?: string; pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending}>
      {pending ? pendingText : children}
    </button>
  );
}

type State = { error?: string; ok?: boolean } | undefined | void;

/** Formulário ligado a uma server action no formato (estadoAnterior, formData). */
export function StateForm({
  action,
  children,
  className = "space-y-4",
  resetOnOk = false,
  okText,
}: {
  action: (prev: State, f: FormData) => Promise<State>;
  children: React.ReactNode;
  className?: string;
  resetOnOk?: boolean;
  okText?: string;
}) {
  const [rawState, formAction] = useActionState(action, undefined);
  const state = (rawState || undefined) as { error?: string; ok?: boolean } | undefined;
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && resetOnOk) ref.current?.reset();
  }, [state, resetOnOk]);
  return (
    <form ref={ref} action={formAction} className={className}>
      {state?.error && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">{state.error}</div>
      )}
      {state?.ok && okText && (
        <div className="rounded-xl border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-950 dark:text-green-200">{okText}</div>
      )}
      {children}
    </form>
  );
}

export function ConfirmButton({ children, message, className = "btn-danger w-full" }: { children: React.ReactNode; message: string; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={className}
      disabled={pending}
      onClick={(e) => {
        if (!confirm(message)) e.preventDefault();
      }}
    >
      {pending ? "Aguarde…" : children}
    </button>
  );
}

export function AutoSubmitSelect(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}
