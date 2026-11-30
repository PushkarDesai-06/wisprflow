import { z } from "zod";
import { body, idParam, route } from "@/server/http";
import { updateKotStatus } from "@/server/kitchen";
import { getKotDetail } from "@/server/kot-detail";
import { OrderError } from "@/server/orders";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  return route(() => {
    const kot = getKotDetail(idParam(id));
    if (!kot) throw new OrderError("Ticket not found", 404);
    return kot;
  });
}

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  const input = await body(request);
  return route(() => {
    const { status } = z.object({ status: z.enum(["new", "preparing", "ready", "served"]) }).parse(input);
    updateKotStatus(idParam(id), status);
  });
}
