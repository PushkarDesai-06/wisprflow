import { createTable } from "@/server/admin";
import { body, route } from "@/server/http";
import { getTablesOverview } from "@/server/queries";

export const dynamic = "force-dynamic";

export function GET() {
  return route(() => getTablesOverview());
}

export async function POST(request: Request) {
  const input = await body(request);
  return route(() => createTable(input));
}
