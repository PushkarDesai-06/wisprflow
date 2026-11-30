import { Badge } from "@/components/ui";

export const ORDER_STATUS_TONE = { open: "blue", billed: "amber", paid: "green", cancelled: "gray" } as const;

export function OrderStatusBadge({ status }: { status: keyof typeof ORDER_STATUS_TONE }) {
  return <Badge tone={ORDER_STATUS_TONE[status]}>{status === "open" ? "Running" : status}</Badge>;
}

export const KITCHEN_STATUS = {
  new: { label: "Not sent", tone: "gray" },
  pending: { label: "In queue", tone: "blue" },
  preparing: { label: "Preparing", tone: "amber" },
  ready: { label: "Ready", tone: "green" },
} as const;
