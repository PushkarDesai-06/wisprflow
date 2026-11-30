import { providerStatus } from "@/server/config";
import { getDb } from "@/server/db";

export const dynamic = "force-dynamic";

export function GET() {
  getDb();
  return Response.json({ ok: true, providers: providerStatus() });
}
