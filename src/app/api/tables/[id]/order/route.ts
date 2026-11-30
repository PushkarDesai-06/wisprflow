import { idParam, route } from "@/server/http";
import { getOrCreateOpenOrder } from "@/server/orders";
import { getOrderDetail } from "@/server/queries";

type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Context) {
  const { id } = await params;
  return route(() => getOrderDetail(getOrCreateOpenOrder(idParam(id)).id));
}
