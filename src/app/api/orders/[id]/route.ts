import { idParam, route } from "@/server/http";
import { OrderError } from "@/server/orders";
import { getOrderDetail } from "@/server/queries";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  return route(() => {
    const detail = getOrderDetail(idParam(id));
    if (!detail) throw new OrderError("Order not found", 404);
    return detail;
  });
}
