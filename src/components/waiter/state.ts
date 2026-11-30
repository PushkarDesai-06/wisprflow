import type { TableState } from "@/lib/types";

export const TABLE_STATE_STYLE: Record<TableState, { card: string; label: string; dot: string }> = {
  available: { card: "border-dashed border-gray-300 bg-white text-slate", label: "Free", dot: "bg-gray-300" },
  running: { card: "border-state-running-border bg-state-running text-blue-900", label: "Running", dot: "bg-blue-400" },
  running_kot: { card: "border-state-kot-border bg-state-kot text-amber-900", label: "KOT sent", dot: "bg-amber-400" },
  billed: { card: "border-state-printed-border bg-state-printed text-emerald-900", label: "Billed", dot: "bg-emerald-500" },
};

export const KITCHEN_STATUS_STYLE = {
  new: { label: "Not sent", className: "bg-gray-100 text-slate" },
  pending: { label: "Sent", className: "bg-blue-100 text-blue-700" },
  preparing: { label: "Preparing", className: "bg-amber-100 text-amber-800" },
  ready: { label: "Ready", className: "bg-emerald-100 text-emerald-700" },
} as const;
