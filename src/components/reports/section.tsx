import type { ReactNode } from "react";

export function ReportSection({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="break-inside-avoid rounded-lg border border-line bg-white">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        {action && <div className="no-print flex items-center gap-2">{action}</div>}
      </header>
      {children}
    </section>
  );
}

export const th = "px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-muted";
export const td = "px-4 py-2 text-sm";
