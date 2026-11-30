import { route } from "@/server/http";
import { getDashboard } from "@/server/reports";

export const dynamic = "force-dynamic";

export function GET() {
  return route(() => getDashboard());
}
