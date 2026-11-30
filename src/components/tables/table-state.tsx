import type { TableState } from "@/lib/types";

export const TABLE_STATE_STYLE: Record<TableState, { label: string; card: string; dot: string }> = {
  available: { label: "Blank", card: "border-2 border-dashed border-gray-300 bg-white text-slate", dot: "border border-dashed border-gray-400 bg-white" },
  running: { label: "Running", card: "border-2 border-state-running-border bg-state-running text-blue-900", dot: "bg-state-running-border" },
  running_kot: { label: "Running KOT", card: "border-2 border-state-kot-border bg-state-kot text-amber-900", dot: "bg-state-kot-border" },
  billed: { label: "Printed", card: "border-2 border-state-printed-border bg-state-printed text-emerald-900", dot: "bg-state-printed-border" },
};

export function TableLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate">
      {(Object.keys(TABLE_STATE_STYLE) as TableState[]).map((state) => (
        <span key={state} className="flex items-center gap-1.5">
          <span className={`size-3 rounded-full ${TABLE_STATE_STYLE[state].dot}`} />
          {TABLE_STATE_STYLE[state].label}
        </span>
      ))}
    </div>
  );
}
