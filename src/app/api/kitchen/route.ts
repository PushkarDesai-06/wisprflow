import { route } from "@/server/http";
import { getKitchenTickets } from "@/server/queries";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const done = new URL(request.url).searchParams.get("done") === "1";
  return route(() => getKitchenTickets(done));
}
