import { route } from "@/server/http";
import { getSalesReport, startOfDay } from "@/server/reports";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const url = new URL(request.url);
  const today = startOfDay();
  const from = Number(url.searchParams.get("from") ?? today - 6 * 86400000);
  const to = Number(url.searchParams.get("to") ?? today + 86400000);
  return route(() => getSalesReport(from, to));
}
