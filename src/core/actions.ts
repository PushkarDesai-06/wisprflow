import { z } from "zod";

const qty = z.number().int().min(1).max(99);

export const orderActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("add"),
    itemId: z.number().int(),
    variantId: z.string().nullish(),
    qty,
    customisations: z.array(z.string()).optional(),
    note: z.string().max(200).optional(),
  }),
  z.object({ type: z.literal("remove"), lineId: z.number().int(), qty: qty.optional() }),
  z.object({ type: z.literal("set_quantity"), lineId: z.number().int(), qty: z.number().int().min(0).max(99) }),
  z.object({ type: z.literal("change_quantity"), lineId: z.number().int(), delta: z.number().int().min(-99).max(99) }),
  z.object({
    type: z.literal("customise"),
    lineId: z.number().int(),
    add: z.array(z.string()).optional(),
    remove: z.array(z.string()).optional(),
  }),
  z.object({ type: z.literal("set_note"), lineId: z.number().int(), note: z.string().max(200) }),
  z.object({ type: z.literal("set_variant"), lineId: z.number().int(), variantId: z.string() }),
  z.object({
    type: z.literal("replace"),
    lineId: z.number().int(),
    itemId: z.number().int(),
    variantId: z.string().nullish(),
  }),
]);

export type OrderAction = z.infer<typeof orderActionSchema>;

export type ClarifyOption = { label: string; actions: OrderAction[] };

export type Clarification = { question: string; options: ClarifyOption[] };

export type Intent = "none" | "send" | "undo" | "review";

export type Understanding = {
  actions: OrderAction[];
  intent: Intent;
  clarify: Clarification | null;
  queue?: Clarification[];
  language: string;
  provider: string;
  error?: string;
};
