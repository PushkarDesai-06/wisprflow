import { updateSettings } from "@/server/admin";
import { body, route } from "@/server/http";
import { getSettings } from "@/server/menu";

export const dynamic = "force-dynamic";

export function GET() {
  return route(() => getSettings());
}

export async function PATCH(request: Request) {
  const input = await body(request);
  return route(() => updateSettings(input));
}
