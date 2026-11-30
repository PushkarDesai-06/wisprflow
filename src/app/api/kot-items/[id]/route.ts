import { z } from "zod";
import { body, idParam, route } from "@/server/http";
import { updateKotItemStatus } from "@/server/kitchen";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  const input = await body(request);
  return route(() => {
    const { status } = z.object({ status: z.enum(["pending", "preparing", "ready"]) }).parse(input);
    updateKotItemStatus(idParam(id), status);
  });
}
