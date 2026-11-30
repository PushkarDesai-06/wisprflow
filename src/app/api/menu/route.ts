import { route } from "@/server/http";
import { listCategories, listMenuItems } from "@/server/menu";

export const dynamic = "force-dynamic";

export function GET() {
  return route(() => ({ categories: listCategories(), items: listMenuItems() }));
}
