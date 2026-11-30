import { eq } from "drizzle-orm";
import { publish } from "./bus";
import { getDb, schema } from "./db";
import type { KotItemStatus, KotStatus } from "./schema";
import { OrderError } from "./orders";

function deriveKotStatus(items: { status: KotItemStatus }[], current: KotStatus): KotStatus {
  if (current === "served") return current;
  if (items.length && items.every((item) => item.status === "ready")) return "ready";
  if (items.some((item) => item.status !== "pending")) return "preparing";
  return "new";
}

export function updateKotStatus(kotId: number, status: KotStatus) {
  const db = getDb();
  const kot = db.transaction((tx) => {
    const kot = tx.select().from(schema.kots).where(eq(schema.kots.id, kotId)).get();
    if (!kot) throw new OrderError("Ticket not found", 404);
    if (kot.type !== "void") {
      if (status === "preparing")
        tx.update(schema.kotItems).set({ status: "preparing" }).where(eq(schema.kotItems.kotId, kotId)).run();
      if (status === "ready" || status === "served")
        tx.update(schema.kotItems).set({ status: "ready" }).where(eq(schema.kotItems.kotId, kotId)).run();
      if (status === "new") tx.update(schema.kotItems).set({ status: "pending" }).where(eq(schema.kotItems.kotId, kotId)).run();
    }
    tx.update(schema.kots).set({ status, updatedAt: Date.now() }).where(eq(schema.kots.id, kotId)).run();
    return kot;
  });
  publish({ type: "kot.updated", kotId, orderId: kot.orderId }, { type: "order.updated", orderId: kot.orderId, tableId: kot.tableId });
}

export function updateKotItemStatus(itemId: number, status: KotItemStatus) {
  const db = getDb();
  const kot = db.transaction((tx) => {
    const item = tx.select().from(schema.kotItems).where(eq(schema.kotItems.id, itemId)).get();
    if (!item) throw new OrderError("Ticket item not found", 404);
    const kot = tx.select().from(schema.kots).where(eq(schema.kots.id, item.kotId)).get();
    if (!kot) throw new OrderError("Ticket not found", 404);
    if (kot.type === "void") throw new OrderError("Void tickets have no preparation status");
    tx.update(schema.kotItems).set({ status }).where(eq(schema.kotItems.id, itemId)).run();
    const items = tx.select().from(schema.kotItems).where(eq(schema.kotItems.kotId, kot.id)).all();
    const next = deriveKotStatus(items, kot.status);
    tx.update(schema.kots).set({ status: next, updatedAt: Date.now() }).where(eq(schema.kots.id, kot.id)).run();
    return kot;
  });
  publish({ type: "kot.updated", kotId: kot.id, orderId: kot.orderId }, { type: "order.updated", orderId: kot.orderId, tableId: kot.tableId });
}
