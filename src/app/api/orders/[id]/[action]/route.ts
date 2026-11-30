import { z } from "zod";
import { orderActionSchema } from "@/core/actions";
import { resolveClarification, runCommand } from "@/server/commands";
import { body, idParam, route } from "@/server/http";
import { applyActions, cancelOrder, generateBill, OrderError, recordPayment, setDiscount, undoLast } from "@/server/orders";
import { getOrderDetail } from "@/server/queries";
import { getOrderSink } from "@/server/sink";

type Context = { params: Promise<{ id: string; action: string }> };

const schemas = {
  actions: z.object({ actions: z.array(orderActionSchema).min(1).max(30) }),
  command: z.object({ text: z.string().max(500), source: z.enum(["voice", "text"]).default("text") }),
  clarify: z.object({ index: z.number().int().min(0) }),
  discount: z.object({ type: z.enum(["percent", "flat"]), value: z.number().min(0).max(100000) }),
  pay: z.object({ method: z.string(), reference: z.string().max(60).default("") }),
};

export async function POST(request: Request, { params }: Context) {
  const { id, action } = await params;
  const input = await body(request);
  return route(async () => {
    const orderId = idParam(id);
    switch (action) {
      case "actions": {
        const { actions } = schemas.actions.parse(input);
        const result = applyActions(orderId, actions, { source: "manual", provider: "manual" });
        return { ...result, detail: getOrderDetail(orderId) };
      }
      case "command": {
        const { text, source } = schemas.command.parse(input);
        return { result: await runCommand(orderId, text, source), detail: getOrderDetail(orderId) };
      }
      case "clarify": {
        const { index } = schemas.clarify.parse(input);
        return { result: resolveClarification(orderId, index), detail: getOrderDetail(orderId) };
      }
      case "undo":
        return { ...undoLast(orderId), detail: getOrderDetail(orderId) };
      case "send": {
        const sent = getOrderSink().submit(orderId);
        return { status: sent.status, kots: sent.kots, detail: getOrderDetail(orderId) };
      }
      case "discount": {
        const { type, value } = schemas.discount.parse(input);
        setDiscount(orderId, type, value);
        return { detail: getOrderDetail(orderId) };
      }
      case "bill":
        generateBill(orderId);
        return { detail: getOrderDetail(orderId) };
      case "pay": {
        const { method, reference } = schemas.pay.parse(input);
        recordPayment(orderId, method, reference);
        return { detail: getOrderDetail(orderId) };
      }
      case "cancel":
        cancelOrder(orderId);
        return { detail: getOrderDetail(orderId) };
      default:
        throw new OrderError("Unknown action", 404);
    }
  });
}
