import type { ReactNode } from "react";
/** The one panel style used on every app page: hairline surface, mono-caps title, optional right-side tag. */
export default function Panel({ title, tag, children, className = "" }: { title: string; tag?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section data-panel className={`glass p-6 sm:p-7 ${className}`} aria-label={title}>
      <div className="eyebrow mb-6 flex items-center justify-between text-[#ece7da]/50"><span>{title}</span>{tag && <span>{tag}</span>}</div>
      {children}
    </section>
  );
}
export const Row = ({ k, v, accent }: { k: string; v: ReactNode; accent?: boolean }) => (
  <div className="flex items-baseline justify-between gap-4 border-t border-[#ece7da]/10 py-2.5 first:border-t-0">
    <dt className="text-sm text-[#ece7da]/55">{k}</dt><dd className={`font-mono text-sm tabular-nums ${accent ? "text-accent" : "text-[#ece7da]"}`}>{v}</dd>
  </div>
);
