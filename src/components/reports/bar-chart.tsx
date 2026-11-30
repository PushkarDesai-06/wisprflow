"use client";

import { formatRupees } from "@/lib/format";

export type BarDatum = { date: string; revenue: number; orders: number };

function dayLabel(date: string, compact: boolean) {
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(year, month - 1, day);
  return compact
    ? value.toLocaleDateString("en-IN", { day: "2-digit", month: "short" })
    : value.toLocaleDateString("en-IN", { weekday: "short", day: "2-digit" });
}

function compactRupees(paise: number) {
  const rupees = paise / 100;
  if (rupees >= 100000) return `₹${(rupees / 100000).toFixed(1)}L`;
  if (rupees >= 1000) return `₹${(rupees / 1000).toFixed(rupees >= 10000 ? 0 : 1)}k`;
  return `₹${Math.round(rupees)}`;
}

export function SalesBarChart({ data, height = 220, highlightLast = false }: { data: BarDatum[]; height?: number; highlightLast?: boolean }) {
  if (!data.length) return <p className="py-10 text-center text-sm text-muted">No sales in this range.</p>;
  const width = 720;
  const padTop = 24;
  const padBottom = 28;
  const padLeft = 48;
  const plotHeight = height - padTop - padBottom;
  const max = Math.max(...data.map((d) => d.revenue), 1);
  const step = (width - padLeft) / data.length;
  const barWidth = Math.max(4, Math.min(56, step * 0.62));
  const showEvery = data.length > 16 ? Math.ceil(data.length / 12) : 1;
  const compact = data.length > 10;
  const ticks = [0, 0.5, 1];

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Sales by day">
      {ticks.map((tick) => {
        const y = padTop + plotHeight * (1 - tick);
        return (
          <g key={tick}>
            <line x1={padLeft} x2={width} y1={y} y2={y} stroke="#e3e6ea" strokeDasharray={tick === 0 ? undefined : "3 3"} />
            <text x={padLeft - 6} y={y + 4} textAnchor="end" fontSize="11" fill="#7b8794">
              {compactRupees(max * tick)}
            </text>
          </g>
        );
      })}
      {data.map((d, index) => {
        const barHeight = (d.revenue / max) * plotHeight;
        const x = padLeft + step * index + (step - barWidth) / 2;
        const y = padTop + plotHeight - barHeight;
        const isLast = highlightLast && index === data.length - 1;
        return (
          <g key={d.date}>
            <title>{`${dayLabel(d.date, true)}: ${formatRupees(d.revenue)} from ${d.orders} orders`}</title>
            <rect x={padLeft + step * index} y={padTop} width={step} height={plotHeight} fill="transparent" />
            <rect
              x={x}
              y={y}
              width={barWidth}
              height={Math.max(barHeight, d.revenue > 0 ? 2 : 0)}
              rx={3}
              className={isLast ? "fill-brand" : "fill-brand/45 hover:fill-brand"}
            />
            {data.length <= 10 && d.revenue > 0 && (
              <text x={x + barWidth / 2} y={y - 6} textAnchor="middle" fontSize="11" fill="#4b5964" fontWeight="600">
                {compactRupees(d.revenue)}
              </text>
            )}
            {index % showEvery === 0 && (
              <text x={x + barWidth / 2} y={height - 8} textAnchor="middle" fontSize="11" fill="#7b8794">
                {dayLabel(d.date, compact)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function ShareBar({ value, max, tone = "brand" }: { value: number; max: number; tone?: "brand" | "slate" }) {
  const width = max > 0 ? Math.max(2, (value / max) * 100) : 0;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
      <div className={tone === "brand" ? "h-full rounded-full bg-brand/70" : "h-full rounded-full bg-slate/60"} style={{ width: `${width}%` }} />
    </div>
  );
}
