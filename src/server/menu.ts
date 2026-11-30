import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "./db";

export type MenuItem = typeof schema.menuItems.$inferSelect;
export type Category = typeof schema.categories.$inferSelect;

export function listCategories(): Category[] {
  return getDb().select().from(schema.categories).orderBy(asc(schema.categories.sortOrder), asc(schema.categories.id)).all();
}

export function listMenuItems(): MenuItem[] {
  const categoryOrder = new Map(listCategories().map((category, index) => [category.id, index]));
  return getDb()
    .select()
    .from(schema.menuItems)
    .where(eq(schema.menuItems.deleted, false))
    .orderBy(asc(schema.menuItems.sortOrder), asc(schema.menuItems.id))
    .all()
    .sort((a, b) => (categoryOrder.get(a.categoryId) ?? 99) - (categoryOrder.get(b.categoryId) ?? 99) || a.sortOrder - b.sortOrder || a.id - b.id);
}

export function getSettings() {
  const row = getDb().select().from(schema.settings).where(eq(schema.settings.id, 1)).get();
  return (
    row ?? {
      id: 1,
      restaurantName: "OrderIt Restaurant",
      address: "",
      gstin: "",
      taxes: [
        { name: "CGST", rate: 2.5 },
        { name: "SGST", rate: 2.5 },
      ],
      serviceChargeRate: 0,
      paymentMethods: ["cash", "upi", "card"],
    }
  );
}
