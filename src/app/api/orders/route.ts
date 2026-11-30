import { route } from "@/server/http";
import { listOrders } from "@/server/queries";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const url = new URL(request.url);
  const num = (key: string) => (url.searchParams.get(key) ? Number(url.searchParams.get(key)) : undefined);
  return route(() => listOrders({ status: url.searchParams.get("status") ?? "all", from: num("from"), to: num("to"), limit: num("limit") }));
}
