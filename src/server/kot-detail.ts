import { eq } from "drizzle-orm";
import { getDb, schema } from "./db";

export function getKotDetail(kotId: number) {
  const db = getDb();
  const kot = db.select().from(schema.kots).where(eq(schema.kots.id, kotId)).get();
  if (!kot) return null;
  const items = db.select().from(schema.kotItems).where(eq(schema.kotItems.kotId, kotId)).all();
  const order = db.select({ orderNo: schema.orders.orderNo }).from(schema.orders).where(eq(schema.orders.id, kot.orderId)).get();
  const menu = db.select({ customisations: schema.menuItems.customisations }).from(schema.menuItems).all();
  const names = new Map<string, string>();
  for (const item of menu) for (const c of item.customisations) names.set(c.id, c.name);
  return {
    ...kot,
    orderNo: order?.orderNo ?? 0,
    items: items.map((item) => ({ ...item, customisationNames: item.customisations.map((id) => names.get(id) ?? id) })),
  };
}

export type KotDetail = NonNullable<ReturnType<typeof getKotDetail>>;
