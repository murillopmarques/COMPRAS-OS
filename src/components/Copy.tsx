"use client";

import { useState } from "react";

export function CopyField({ value, label }: { value: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div>
      <div className="label">{label}</div>
      <div className="flex gap-2">
        <input readOnly value={value} className="input font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <button
          type="button"
          className="btn-ghost px-3 py-2 text-sm"
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            setOk(true);
            setTimeout(() => setOk(false), 1500);
          }}
        >
          {ok ? "✓" : "Copiar"}
        </button>
      </div>
    </div>
  );
}
