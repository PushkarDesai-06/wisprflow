import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import type { OrderAction } from "@/core/actions";
import { computeBill } from "@/core/money";
import { summarizeChange } from "@/core/summary";
import { publish } from "./bus";
import { getDb, schema } from "./db";
import { getSettings, type MenuItem } from "./menu";
import type { ConversationContext, KotType, OrderLineSnapshot, PendingClarification } from "./schema";

export class OrderError extends Error {
  constructor(
    message: string,
    public status = 400,
    public details: string[] = [],
  ) {
    super(message);
  }
}

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type Line = typeof schema.orderLines.$inferSelect;
type Order = typeof schema.orders.$inferSelect;

const ACTIVE_STATUSES = ["open", "billed"] as const;

function startOfToday() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function loadOrder(tx: Tx, orderId: number): Order {
  const order = tx.select().from(schema.orders).where(eq(schema.orders.id, orderId)).get();
  if (!order) throw new OrderError("Order not found", 404);
  return order;
}

function loadLines(tx: Tx, orderId: number): Line[] {
  return tx.select().from(schema.orderLines).where(eq(schema.orderLines.orderId, orderId)).orderBy(schema.orderLines.id).all();
}

export function toSnapshot(lines: Line[]): OrderLineSnapshot[] {
  return lines.map((line) => ({
    lineId: line.id,
    itemId: line.itemId,
    name: line.name,
    variantId: line.variantId,
    variantName: line.variantName,
    qty: line.qty,
    customisations: [...line.customisations].sort(),
    note: line.note,
  }));
}

function customisationNameLookup(items: Map<number, MenuItem>) {
  const names = new Map<string, string>();
  for (const item of items.values()) for (const c of item.customisations) names.set(c.id, c.name);
  return (id: string) => names.get(id) ?? id;
}

function allMenuItems(tx: Tx) {
  return new Map(tx.select().from(schema.menuItems).all().map((item) => [item.id, item]));
}

function recomputeTotals(tx: Tx, order: Order, lines: { unitPrice: number; qty: number }[]) {
  const settings = getSettings();
  const bill = computeBill({
    lines,
    discountType: order.discountType,
    discountValue: order.discountValue,
    taxes: settings.taxes,
    serviceChargeRate: settings.serviceChargeRate,
  });
  return {
    subtotal: bill.subtotal,
    discountAmount: bill.discountAmount,
    taxAmount: bill.taxAmount,
    serviceCharge: bill.serviceCharge,
    roundOff: bill.roundOff,
    total: bill.total,
  };
}

export function getOrCreateOpenOrder(tableId: number) {
  const db = getDb();
  const result = db.transaction((tx) => {
    const table = tx.select().from(schema.diningTables).where(eq(schema.diningTables.id, tableId)).get();
    if (!table || !table.active) throw new OrderError("Table not found", 404);
    const existing = tx
      .select()
      .from(schema.orders)
      .where(and(eq(schema.orders.tableId, tableId), inArray(schema.orders.status, [...ACTIVE_STATUSES])))
      .orderBy(desc(schema.orders.id))
      .get();
    if (existing) return { order: existing, created: false };
    const maxNo = tx.select({ max: sql<number>`coalesce(max(${schema.orders.orderNo}), 1000)` }).from(schema.orders).get();
    const order = tx
      .insert(schema.orders)
      .values({ tableId, orderNo: (maxNo?.max ?? 1000) + 1, orderType: "dine_in" })
      .returning()
      .get();
    return { order, created: true };
  });
  if (result.created) publish({ type: "order.updated", orderId: result.order.id, tableId });
  return result.order;
}

type WorkingLine = {
  id: number | null;
  tempKey: number;
  itemId: number;
  name: string;
  variantId: string | null;
  variantName: string | null;
  unitPrice: number;
  qty: number;
  customisations: string[];
  note: string;
};

function priceFor(item: MenuItem, variantId: string | null, customisations: string[]) {
  const variant = variantId ? item.variants.find((v) => v.id === variantId) : null;
  const base = variant ? variant.price : item.price;
  const extras = customisations.reduce((sum, id) => sum + (item.customisations.find((c) => c.id === id)?.price ?? 0), 0);
  return base + extras;
}

function sameSignature(a: WorkingLine, b: { itemId: number; variantId: string | null; customisations: string[]; note: string }) {
  return (
    a.itemId === b.itemId &&
    (a.variantId ?? null) === (b.variantId ?? null) &&
    [...a.customisations].sort().join("|") === [...b.customisations].sort().join("|") &&
    a.note.trim().toLowerCase() === b.note.trim().toLowerCase()
  );
}

export function validateAndApply(lines: Line[], actions: OrderAction[], items: Map<number, MenuItem>) {
  const errors: string[] = [];
  let tempCounter = -1;
  const working: WorkingLine[] = lines.map((line) => ({
    id: line.id,
    tempKey: line.id,
    itemId: line.itemId,
    name: line.name,
    variantId: line.variantId,
    variantName: line.variantName,
    unitPrice: line.unitPrice,
    qty: line.qty,
    customisations: [...line.customisations],
    note: line.note,
  }));
  const touched = new Set<number>();

  const findLine = (lineId: number) => working.find((line) => line.tempKey === lineId);

  const resolveItem = (itemId: number, variantId: string | null | undefined) => {
    const item = items.get(itemId);
    if (!item || item.deleted) {
      errors.push(`Item #${itemId} is not on the menu`);
      return null;
    }
    if (!item.available) {
      errors.push(`${item.name} is not available right now`);
      return null;
    }
    let variant = variantId ? item.variants.find((v) => v.id === variantId) : undefined;
    if (variantId && !variant) {
      errors.push(`${item.name} has no variant "${variantId}"`);
      return null;
    }
    if (!variant && item.variants.length > 0) variant = item.variants[0];
    return { item, variant: variant ?? null };
  };

  const checkCustomisations = (item: MenuItem, ids: string[]) => {
    const invalid = ids.filter((id) => !item.customisations.some((c) => c.id === id));
    if (invalid.length) errors.push(`${item.name} does not allow: ${invalid.join(", ")}`);
    return invalid.length === 0;
  };

  for (const action of actions) {
    switch (action.type) {
      case "add": {
        const resolved = resolveItem(action.itemId, action.variantId);
        if (!resolved) break;
        const customisations = [...new Set(action.customisations ?? [])];
        if (!checkCustomisations(resolved.item, customisations)) break;
        const candidate = {
          itemId: resolved.item.id,
          variantId: resolved.variant?.id ?? null,
          customisations,
          note: action.note?.trim() ?? "",
        };
        const existing = working.find((line) => sameSignature(line, candidate));
        if (existing) {
          if (existing.qty + action.qty > 99) {
            errors.push(`${existing.name} quantity cannot exceed 99`);
            break;
          }
          existing.qty += action.qty;
          touched.add(existing.tempKey);
        } else {
          const tempKey = tempCounter--;
          working.push({
            id: null,
            tempKey,
            itemId: resolved.item.id,
            name: resolved.item.name,
            variantId: candidate.variantId,
            variantName: resolved.variant?.name ?? null,
            unitPrice: priceFor(resolved.item, candidate.variantId, customisations),
            qty: action.qty,
            customisations,
            note: candidate.note,
          });
          touched.add(tempKey);
        }
        break;
      }
      case "remove": {
        const line = findLine(action.lineId);
        if (!line) {
          errors.push(`Line ${action.lineId} is not in this order`);
          break;
        }
        if (action.qty && action.qty < line.qty) {
          line.qty -= action.qty;
          touched.add(line.tempKey);
        } else {
          working.splice(working.indexOf(line), 1);
        }
        break;
      }
      case "set_quantity":
      case "change_quantity": {
        const line = findLine(action.lineId);
        if (!line) {
          errors.push(`Line ${action.lineId} is not in this order`);
          break;
        }
        const next = action.type === "set_quantity" ? action.qty : line.qty + action.delta;
        const lineItem = items.get(line.itemId);
        if (next > line.qty && (!lineItem || lineItem.deleted || !lineItem.available)) {
          errors.push(`${line.name} is not available right now`);
          break;
        }
        if (next > 99) {
          errors.push(`${line.name} quantity cannot exceed 99`);
          break;
        }
        if (next <= 0) working.splice(working.indexOf(line), 1);
        else {
          line.qty = next;
          touched.add(line.tempKey);
        }
        break;
      }
      case "customise": {
        const line = findLine(action.lineId);
        if (!line) {
          errors.push(`Line ${action.lineId} is not in this order`);
          break;
        }
        const item = items.get(line.itemId);
        if (!item) {
          errors.push(`${line.name} is no longer on the menu`);
          break;
        }
        const add = action.add ?? [];
        const remove = action.remove ?? [];
        if (!checkCustomisations(item, [...add, ...remove])) break;
        const conflicting = new Map<string, string>([
          ["less_spicy", "extra_spicy"],
          ["extra_spicy", "less_spicy"],
        ]);
        let next = line.customisations.filter((id) => !remove.includes(id));
        for (const id of add) {
          const opposite = conflicting.get(id);
          if (opposite) next = next.filter((existing) => existing !== opposite);
          if (!next.includes(id)) next.push(id);
        }
        line.customisations = next;
        line.unitPrice = priceFor(item, line.variantId, next);
        touched.add(line.tempKey);
        break;
      }
      case "set_note": {
        const line = findLine(action.lineId);
        if (!line) {
          errors.push(`Line ${action.lineId} is not in this order`);
          break;
        }
        line.note = action.note.trim();
        touched.add(line.tempKey);
        break;
      }
      case "set_variant": {
        const line = findLine(action.lineId);
        if (!line) {
          errors.push(`Line ${action.lineId} is not in this order`);
          break;
        }
        const resolved = resolveItem(line.itemId, action.variantId);
        if (!resolved) break;
        line.variantId = resolved.variant?.id ?? null;
        line.variantName = resolved.variant?.name ?? null;
        line.unitPrice = priceFor(resolved.item, line.variantId, line.customisations);
        touched.add(line.tempKey);
        break;
      }
      case "replace": {
        const line = findLine(action.lineId);
        if (!line) {
          errors.push(`Line ${action.lineId} is not in this order`);
          break;
        }
        const resolved = resolveItem(action.itemId, action.variantId);
        if (!resolved) break;
        const keptCustoms = line.customisations.filter((id) => resolved.item.customisations.some((c) => c.id === id));
        line.itemId = resolved.item.id;
        line.name = resolved.item.name;
        line.variantId = resolved.variant?.id ?? null;
        line.variantName = resolved.variant?.name ?? null;
        line.customisations = keptCustoms;
        line.unitPrice = priceFor(resolved.item, line.variantId, keptCustoms);
        touched.add(line.tempKey);
        break;
      }
    }
  }

  return { errors, working, touched };
}

export type ApplyMeta = {
  source: "voice" | "text" | "manual" | "system";
  provider?: string;
  transcript?: string;
  context?: Partial<ConversationContext>;
};

export function applyActions(orderId: number, actions: OrderAction[], meta: ApplyMeta) {
  const db = getDb();
  const result = db.transaction((tx) => {
    const order = loadOrder(tx, orderId);
    if (order.status === "paid" || order.status === "cancelled") throw new OrderError("This order is already closed", 409);
    const lines = loadLines(tx, orderId);
    const items = allMenuItems(tx);
    const { errors, working, touched } = validateAndApply(lines, actions, items);
    if (errors.length) throw new OrderError(errors[0], 422, errors);

    const before = toSnapshot(lines);
    const keptIds = new Set(working.filter((line) => line.id !== null).map((line) => line.id as number));
    const removedIds = lines.filter((line) => !keptIds.has(line.id)).map((line) => line.id);
    if (removedIds.length) tx.delete(schema.orderLines).where(inArray(schema.orderLines.id, removedIds)).run();

    const tempToReal = new Map<number, number>();
    for (const line of working) {
      const values = {
        itemId: line.itemId,
        name: line.name,
        variantId: line.variantId,
        variantName: line.variantName,
        unitPrice: line.unitPrice,
        qty: line.qty,
        customisations: line.customisations,
        note: line.note,
      };
      if (line.id === null) {
        const inserted = tx
          .insert(schema.orderLines)
          .values({ ...values, orderId })
          .returning({ id: schema.orderLines.id })
          .get();
        tempToReal.set(line.tempKey, inserted.id);
      } else {
        tx.update(schema.orderLines).set(values).where(eq(schema.orderLines.id, line.id)).run();
        tempToReal.set(line.tempKey, line.id);
      }
    }

    const afterLines = loadLines(tx, orderId);
    const after = toSnapshot(afterLines);
    const summary = summarizeChange(before, after, customisationNameLookup(items));
    const touchedIds = [...touched].map((key) => tempToReal.get(key)).filter((id): id is number => id !== undefined);
    const previousContext = order.context;
    const context: ConversationContext = {
      lastLineIds: touchedIds.length ? touchedIds : previousContext.lastLineIds.filter((id) => keptIds.has(id)),
      pending: meta.context?.pending ?? null,
      turns: [
        ...previousContext.turns,
        ...(meta.transcript ? [{ transcript: meta.transcript, summary: summary.text, at: Date.now() }] : []),
      ].slice(-6),
    };

    const totals = recomputeTotals(tx, order, afterLines);
    const changed = summary.changed;
    tx.update(schema.orders)
      .set({
        ...totals,
        context,
        status: changed && order.status === "billed" ? "open" : order.status,
        version: changed ? order.version + 1 : order.version,
        updatedAt: Date.now(),
      })
      .where(eq(schema.orders.id, orderId))
      .run();

    if (changed) {
      tx.insert(schema.orderEvents)
        .values({
          orderId,
          source: meta.source,
          provider: meta.provider ?? "",
          transcript: meta.transcript ?? "",
          summary: summary.text,
          actions,
          before,
        })
        .run();
    }
    return { orderId, tableId: order.tableId, summary: summary.text, changedLineIds: touchedIds, changed };
  });
  publish({ type: "order.updated", orderId, tableId: result.tableId });
  return result;
}

export function setConversation(orderId: number, update: { pending?: PendingClarification | null; transcript?: string; summary?: string }) {
  const db = getDb();
  const order = db.select().from(schema.orders).where(eq(schema.orders.id, orderId)).get();
  if (!order) return;
  const context: ConversationContext = {
    ...order.context,
    pending: update.pending === undefined ? order.context.pending : update.pending,
    turns: update.transcript
      ? [...order.context.turns, { transcript: update.transcript, summary: update.summary ?? "", at: Date.now() }].slice(-6)
      : order.context.turns,
  };
  db.update(schema.orders).set({ context }).where(eq(schema.orders.id, orderId)).run();
  publish({ type: "order.updated", orderId, tableId: order.tableId });
}

export function undoLast(orderId: number) {
  const db = getDb();
  const result = db.transaction((tx) => {
    const order = loadOrder(tx, orderId);
    if (order.status !== "open" && order.status !== "billed") throw new OrderError("This order is already closed", 409);
    const event = tx
      .select()
      .from(schema.orderEvents)
      .where(and(eq(schema.orderEvents.orderId, orderId), eq(schema.orderEvents.undone, false)))
      .orderBy(desc(schema.orderEvents.id))
      .get();
    if (!event || !event.before) throw new OrderError("Nothing to undo", 409);
    const items = allMenuItems(tx);
    const currentLines = loadLines(tx, orderId);
    tx.delete(schema.orderLines).where(eq(schema.orderLines.orderId, orderId)).run();
    for (const line of event.before) {
      const item = items.get(line.itemId);
      const currentPrice = currentLines.find((existing) => existing.id === line.lineId)?.unitPrice;
      tx.insert(schema.orderLines)
        .values({
          id: line.lineId,
          orderId,
          itemId: line.itemId,
          name: line.name,
          variantId: line.variantId,
          variantName: line.variantName,
          qty: line.qty,
          customisations: line.customisations,
          note: line.note,
          unitPrice: currentPrice ?? (item ? priceFor(item, line.variantId, line.customisations) : 0),
        })
        .run();
    }
    tx.update(schema.orderEvents).set({ undone: true }).where(eq(schema.orderEvents.id, event.id)).run();
    const restored = loadLines(tx, orderId);
    const totals = recomputeTotals(tx, order, restored);
    tx.update(schema.orders)
      .set({
        ...totals,
        version: order.version + 1,
        updatedAt: Date.now(),
        status: order.status === "billed" ? "open" : order.status,
        context: { ...order.context, pending: null, lastLineIds: restored.map((line) => line.id).slice(-1) },
      })
      .where(eq(schema.orders.id, orderId))
      .run();
    return { tableId: order.tableId, summary: `Undid: ${event.summary}` };
  });
  publish({ type: "order.updated", orderId, tableId: result.tableId });
  return result;
}

type KotLine = { lineId: number; itemId: number; name: string; variantName: string | null; qty: number; customisations: string[]; note: string };

export function diffForKitchen(previous: OrderLineSnapshot[], current: OrderLineSnapshot[]) {
  const additions: KotLine[] = [];
  const voids: KotLine[] = [];
  const previousById = new Map(previous.map((line) => [line.lineId, line]));
  const signature = (line: OrderLineSnapshot) =>
    `${line.itemId}|${line.variantId ?? ""}|${[...line.customisations].sort().join(",")}|${line.note}`;
  const strip = ({ lineId, itemId, name, variantName, customisations, note }: OrderLineSnapshot) => ({
    lineId,
    itemId,
    name,
    variantName,
    customisations,
    note,
  });

  for (const line of current) {
    const prev = previousById.get(line.lineId);
    if (!prev) {
      additions.push({ ...strip(line), qty: line.qty });
      continue;
    }
    if (signature(prev) !== signature(line)) {
      voids.push({ ...strip(prev), qty: prev.qty });
      additions.push({ ...strip(line), qty: line.qty });
      continue;
    }
    const delta = line.qty - prev.qty;
    if (delta > 0) additions.push({ ...strip(line), qty: delta });
    if (delta < 0) voids.push({ ...strip(line), qty: -delta });
  }
  const currentIds = new Set(current.map((line) => line.lineId));
  for (const prev of previous) if (!currentIds.has(prev.lineId)) voids.push({ ...strip(prev), qty: prev.qty });
  return { additions, voids };
}

export function sendToKitchen(orderId: number) {
  const db = getDb();
  const result = db.transaction((tx) => {
    const order = loadOrder(tx, orderId);
    if (order.status === "paid" || order.status === "cancelled") throw new OrderError("This order is already closed", 409);
    const submissionKey = `${orderId}:v${order.version}`;
    const duplicate = tx.select().from(schema.kots).where(eq(schema.kots.submissionKey, submissionKey)).all();
    if (duplicate.length) return { status: "duplicate" as const, kots: duplicate, tableId: order.tableId };

    const current = toSnapshot(loadLines(tx, orderId));
    const { additions, voids } = diffForKitchen(order.sentSnapshot, current);
    if (!additions.length && !voids.length) return { status: "nothing" as const, kots: [], tableId: order.tableId };

    const table = order.tableId
      ? tx.select().from(schema.diningTables).where(eq(schema.diningTables.id, order.tableId)).get()
      : null;
    const hasPriorKot = tx
      .select({ id: schema.kots.id })
      .from(schema.kots)
      .where(and(eq(schema.kots.orderId, orderId), sql`${schema.kots.type} != 'void'`))
      .get();
    const todayCount = tx
      .select({ max: sql<number>`coalesce(max(${schema.kots.kotNo}), 0)` })
      .from(schema.kots)
      .where(gte(schema.kots.createdAt, startOfToday()))
      .get();
    let nextNo = (todayCount?.max ?? 0) + 1;

    const created: (typeof schema.kots.$inferSelect)[] = [];
    const createKot = (type: KotType, kotLines: KotLine[]) => {
      const kot = tx
        .insert(schema.kots)
        .values({
          kotNo: nextNo++,
          orderId,
          tableId: order.tableId,
          tableName: table?.name ?? "Takeaway",
          type,
          status: "new",
          submissionKey,
        })
        .returning()
        .get();
      for (const line of kotLines) tx.insert(schema.kotItems).values({ ...line, kotId: kot.id }).run();
      created.push(kot);
    };
    if (additions.length) createKot(hasPriorKot ? "supplementary" : "initial", additions);
    if (voids.length) createKot("void", voids);

    tx.update(schema.orders)
      .set({ sentSnapshot: current, updatedAt: Date.now(), context: { ...order.context, pending: null } })
      .where(eq(schema.orders.id, orderId))
      .run();
    return { status: "sent" as const, kots: created, tableId: order.tableId };
  });
  if (result.status === "sent") {
    publish(
      { type: "kot.created", kotIds: result.kots.map((kot) => kot.id), orderId, tableId: result.tableId },
      { type: "order.updated", orderId, tableId: result.tableId },
    );
  }
  return result;
}

export function setDiscount(orderId: number, discountType: "percent" | "flat", discountValue: number) {
  const db = getDb();
  const tableId = db.transaction((tx) => {
    const order = loadOrder(tx, orderId);
    if (order.status === "paid" || order.status === "cancelled") throw new OrderError("This order is already closed", 409);
    const lines = loadLines(tx, orderId);
    const totals = recomputeTotals(tx, { ...order, discountType, discountValue }, lines);
    tx.update(schema.orders)
      .set({ discountType, discountValue, ...totals, updatedAt: Date.now() })
      .where(eq(schema.orders.id, orderId))
      .run();
    return order.tableId;
  });
  publish({ type: "order.updated", orderId, tableId });
}

export function generateBill(orderId: number) {
  const db = getDb();
  const tableId = db.transaction((tx) => {
    const order = loadOrder(tx, orderId);
    if (order.status === "paid" || order.status === "cancelled") throw new OrderError("This order is already closed", 409);
    const lines = loadLines(tx, orderId);
    if (!lines.length) throw new OrderError("Add items before generating a bill");
    const totals = recomputeTotals(tx, order, lines);
    tx.update(schema.orders)
      .set({ ...totals, status: "billed", billedAt: Date.now(), updatedAt: Date.now() })
      .where(eq(schema.orders.id, orderId))
      .run();
    return order.tableId;
  });
  publish({ type: "order.updated", orderId, tableId }, { type: "tables.updated" });
}

export function recordPayment(orderId: number, method: string, reference = "") {
  const db = getDb();
  const settings = getSettings();
  if (!settings.paymentMethods.includes(method)) throw new OrderError(`Payment method "${method}" is not accepted`);
  const tableId = db.transaction((tx) => {
    const order = loadOrder(tx, orderId);
    if (order.status === "paid") throw new OrderError("This order is already paid", 409);
    if (order.status === "cancelled") throw new OrderError("This order was cancelled", 409);
    if (order.status !== "billed") throw new OrderError("Generate the bill before recording payment", 409);
    const lines = loadLines(tx, orderId);
    const totals = recomputeTotals(tx, order, lines);
    tx.insert(schema.payments).values({ orderId, method, amount: totals.total, reference }).run();
    tx.update(schema.orders)
      .set({
        ...totals,
        status: "paid",
        paymentStatus: "paid",
        paymentMethod: method,
        closedAt: Date.now(),
        updatedAt: Date.now(),
        context: { lastLineIds: [], pending: null, turns: [] },
      })
      .where(eq(schema.orders.id, orderId))
      .run();
    return order.tableId;
  });
  publish({ type: "order.updated", orderId, tableId }, { type: "tables.updated" });
}

export function cancelOrder(orderId: number) {
  const db = getDb();
  const lines = db.select().from(schema.orderLines).where(eq(schema.orderLines.orderId, orderId)).all();
  if (lines.length) {
    applyActions(
      orderId,
      lines.map((line) => ({ type: "remove" as const, lineId: line.id })),
      { source: "system", provider: "cancel" },
    );
    sendToKitchen(orderId);
  }
  const tableId = db.transaction((tx) => {
    const order = loadOrder(tx, orderId);
    if (order.status === "paid") throw new OrderError("Paid orders cannot be cancelled", 409);
    tx.update(schema.orders)
      .set({ status: "cancelled", closedAt: Date.now(), updatedAt: Date.now() })
      .where(eq(schema.orders.id, orderId))
      .run();
    return order.tableId;
  });
  publish({ type: "order.updated", orderId, tableId }, { type: "tables.updated" });
}
