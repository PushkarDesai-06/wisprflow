import { createCategory } from "@/server/admin";
import { body, route } from "@/server/http";

export async function POST(request: Request) {
  const input = await body(request);
  return route(() => createCategory(input));
}
