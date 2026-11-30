export { formatRupees } from "@/core/money";
export { lineLabel } from "@/core/summary";

export function elapsed(since: number, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - since) / 60000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

export function clockTime(ms: number) {
  return new Date(ms).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

export function dateTime(ms: number) {
  return new Date(ms).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function paymentLabel(method: string | null | undefined) {
  if (!method) return "-";
  return { cash: "Cash", upi: "UPI", card: "Card" }[method] ?? method;
}

export const KOT_TYPE_LABEL = { initial: "New KOT", supplementary: "Supplementary", void: "Void" } as const;
