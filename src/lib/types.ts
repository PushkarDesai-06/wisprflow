export type { CommandResult } from "@/server/commands";
export type { KitchenTicket, OrderDetail, OrderListRow, TableOverview, TableState } from "@/server/queries";
export type { Category, MenuItem } from "@/server/menu";
export type { getDashboard, getSalesReport } from "@/server/reports";

import type { getDashboard, getSalesReport } from "@/server/reports";
import type { getSettings } from "@/server/menu";

export type Dashboard = ReturnType<typeof getDashboard>;
export type SalesReport = ReturnType<typeof getSalesReport>;
export type Settings = ReturnType<typeof getSettings>;
export type Health = {
  ok: boolean;
  providers: {
    stt: { provider: string; ready: boolean; reason: string; model: string };
    understanding: { provider: string; model: string; fallback: string };
    orderSink: string;
  };
};
