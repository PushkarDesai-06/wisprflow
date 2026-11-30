import clsx from "clsx";
import type { ReactNode } from "react";

export function StatCard({
  label,
  value,
  hint,
  icon,
  trend,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  trend?: { value: number; label: string } | null;
}) {
  return (
    <div className="rounded-lg border border-line bg-white p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</p>
        {icon && <span className="text-brand">{icon}</span>}
      </div>
      <p className="tabular mt-1.5 text-2xl font-bold text-ink">{value}</p>
      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
        {trend && (
          <span className={clsx("rounded px-1.5 py-0.5 font-semibold", trend.value >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700")}>
            {trend.value >= 0 ? "▲" : "▼"} {Math.abs(trend.value).toFixed(0)}%
          </span>
        )}
        {trend && <span>{trend.label}</span>}
        {hint && <span>{hint}</span>}
      </div>
    </div>
  );
}
