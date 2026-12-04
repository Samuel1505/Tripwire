"use client";
import { useCallback, useState } from "react";

export type Toast = { id: number; kind: "ok" | "err" | "info"; text: string; href?: string };
export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback((kind: Toast["kind"], text: string, href?: string) => {
    const id = Math.random();
    setToasts((t) => [...t.slice(-3), { id, kind, text, href }]);
    if (kind !== "err") setTimeout(() => dismiss(id), 9000);
    return id;
  }, [dismiss]);
  return { toasts, push, dismiss };
}

const tone = { ok: "border-[#9dbf8e]/50", err: "border-accent/70", info: "border-[#ece7da]/25" } as const;
export default function ToastHost({ toasts, dismiss }: { toasts: Toast[]; dismiss: (id: number) => void }) {
  return (
    <div className="fixed bottom-6 right-6 z-40 flex w-[min(24rem,calc(100vw-3rem))] flex-col gap-3" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`glass toast-in border ${tone[t.kind]} bg-[#14150f]/95 p-4 text-sm`}>
          <div className="flex items-start gap-3">
            <span className={`eyebrow mt-0.5 ${t.kind === "err" ? "text-accent" : t.kind === "ok" ? "text-[#9dbf8e]" : "text-[#ece7da]/60"}`}>{t.kind === "err" ? "Error" : t.kind === "ok" ? "Done" : "…"}</span>
            <div className="flex-1 text-[#ece7da]/90">{t.text}{t.href && <> <a className="underline" href={t.href} target="_blank" rel="noreferrer">View on Explorer ↗</a></>}</div>
            <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="text-[#ece7da]/40 hover:text-[#ece7da]">✕</button>
          </div>
        </div>
      ))}
    </div>
  );
}
