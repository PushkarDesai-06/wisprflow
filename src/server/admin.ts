import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { publish } from "./bus";
import { getDb, schema } from "./db";
import { OrderError } from "./orders";

const slug = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "") || "option";

const paise = z.number().min(0).max(100000).transform((rupees) => Math.round(rupees * 100));

const menuItemFields = {
  name: z.string().trim().min(2).max(60),
  categoryId: z.number().int(),
  price: paise,
  shortCode: z.string().trim().max(8),
  isVeg: z.boolean(),
  available: z.boolean(),
  description: z.string().max(200),
  aliases: z.array(z.string().trim().min(1).max(60)).max(20),
  variants: z.array(z.object({ id: z.string().optional(), name: z.string().trim().min(1).max(30), price: paise })).max(8),
  customisations: z.array(z.object({ id: z.string().optional(), name: z.string().trim().min(1).max(40), price: paise })).max(20),
};

export const menuItemInput = z.object({
  ...menuItemFields,
  shortCode: menuItemFields.shortCode.default(""),
  isVeg: menuItemFields.isVeg.default(true),
  available: menuItemFields.available.default(true),
  description: menuItemFields.description.default(""),
  aliases: menuItemFields.aliases.default([]),
  variants: menuItemFields.variants.default([]),
  customisations: menuItemFields.customisations.default([]),
});

const menuItemPatch = z.object(menuItemFields).partial();

function normaliseOptions<T extends { id?: string; name: string; price: number }>(options: T[]) {
  const seen = new Set<string>();
  return options.map((option) => {
    let id = option.id?.trim() || slug(option.name);
    while (seen.has(id)) id = `${id}_2`;
    seen.add(id);
    return { id, name: option.name, price: option.price };
  });
}

export function createMenuItem(raw: unknown) {
  const input = menuItemInput.parse(raw);
  const db = getDb();
  const category = db.select().from(schema.categories).where(eq(schema.categories.id, input.categoryId)).get();
  if (!category) throw new OrderError("Category not found", 404);
  const maxSort = db.select({ max: sql<number>`coalesce(max(${schema.menuItems.sortOrder}), 0)` }).from(schema.menuItems).where(eq(schema.menuItems.categoryId, input.categoryId)).get();
  const item = db
    .insert(schema.menuItems)
    .values({
      ...input,
      variants: normaliseOptions(input.variants),
      customisations: normaliseOptions(input.customisations),
      sortOrder: (maxSort?.max ?? 0) + 1,
    })
    .returning()
    .get();
  publish({ type: "menu.updated" });
  return item;
}

export function updateMenuItem(id: number, raw: unknown) {
  const input = menuItemPatch.parse(raw);
  const db = getDb();
  const existing = db.select().from(schema.menuItems).where(eq(schema.menuItems.id, id)).get();
  if (!existing || existing.deleted) throw new OrderError("Dish not found", 404);
  const values: Partial<typeof schema.menuItems.$inferInsert> = { ...input } as never;
  if (input.variants) values.variants = normaliseOptions(input.variants);
  if (input.customisations) values.customisations = normaliseOptions(input.customisations);
  const item = db.update(schema.menuItems).set(values).where(eq(schema.menuItems.id, id)).returning().get();
  publish({ type: "menu.updated" });
  return item;
}

export function deleteMenuItem(id: number) {
  const db = getDb();
  db.update(schema.menuItems).set({ deleted: true, available: false }).where(eq(schema.menuItems.id, id)).run();
  publish({ type: "menu.updated" });
}

export const categoryInput = z.object({ name: z.string().trim().min(2).max(40), sortOrder: z.number().int().optional() });

export function createCategory(raw: unknown) {
  const input = categoryInput.parse(raw);
  const db = getDb();
  const maxSort = db.select({ max: sql<number>`coalesce(max(${schema.categories.sortOrder}), 0)` }).from(schema.categories).get();
  const category = db
    .insert(schema.categories)
    .values({ name: input.name, sortOrder: input.sortOrder ?? (maxSort?.max ?? 0) + 1 })
    .returning()
    .get();
  publish({ type: "menu.updated" });
  return category;
}

export function updateCategory(id: number, raw: unknown) {
  const input = categoryInput.partial().parse(raw);
  const category = getDb().update(schema.categories).set(input).where(eq(schema.categories.id, id)).returning().get();
  if (!category) throw new OrderError("Category not found", 404);
  publish({ type: "menu.updated" });
  return category;
}

export function deleteCategory(id: number) {
  const db = getDb();
  const live = db
    .select({ count: sql<number>`count(*)` })
    .from(schema.menuItems)
    .where(and(eq(schema.menuItems.categoryId, id), eq(schema.menuItems.deleted, false)))
    .get();
  if ((live?.count ?? 0) > 0) throw new OrderError("Move or delete the dishes in this category first", 409);
  const hasHistory = db.select({ id: schema.menuItems.id }).from(schema.menuItems).where(eq(schema.menuItems.categoryId, id)).get();
  if (hasHistory) throw new OrderError("Deleted dishes in this category are still referenced by past orders. Rename the category instead.", 409);
  db.delete(schema.categories).where(eq(schema.categories.id, id)).run();
  publish({ type: "menu.updated" });
}

const tableFields = {
  name: z.string().trim().min(1).max(12),
  section: z.string().trim().min(1).max(30),
  seats: z.number().int().min(1).max(30),
};

export const tableInput = z.object({
  ...tableFields,
  section: tableFields.section.default("Main Hall"),
  seats: tableFields.seats.default(4),
});

export function createTable(raw: unknown) {
  const input = tableInput.parse(raw);
  const db = getDb();
  const maxSort = db.select({ max: sql<number>`coalesce(max(${schema.diningTables.sortOrder}), 0)` }).from(schema.diningTables).get();
  const table = db.insert(schema.diningTables).values({ ...input, sortOrder: (maxSort?.max ?? 0) + 1 }).returning().get();
  publish({ type: "tables.updated" });
  return table;
}

export function updateTable(id: number, raw: unknown) {
  const input = z.object(tableFields).partial().parse(raw);
  const table = getDb().update(schema.diningTables).set(input).where(eq(schema.diningTables.id, id)).returning().get();
  if (!table) throw new OrderError("Table not found", 404);
  publish({ type: "tables.updated" });
  return table;
}

export function deleteTable(id: number) {
  const db = getDb();
  const active = db
    .select({ id: schema.orders.id })
    .from(schema.orders)
    .where(and(eq(schema.orders.tableId, id), inArray(schema.orders.status, ["open", "billed"])))
    .all();
  const busy = active.some((order) => {
    const line = db.select({ id: schema.orderLines.id }).from(schema.orderLines).where(eq(schema.orderLines.orderId, order.id)).get();
    return Boolean(line);
  });
  if (busy) throw new OrderError("This table has a running order", 409);
  for (const order of active) db.update(schema.orders).set({ status: "cancelled", closedAt: Date.now() }).where(eq(schema.orders.id, order.id)).run();
  db.update(schema.diningTables).set({ active: false }).where(eq(schema.diningTables.id, id)).run();
  publish({ type: "tables.updated" });
}

export const settingsInput = z.object({
  restaurantName: z.string().trim().min(2).max(60),
  address: z.string().trim().max(200),
  gstin: z.string().trim().max(20),
  taxes: z.array(z.object({ name: z.string().trim().min(1).max(20), rate: z.number().min(0).max(30) })).max(4),
  serviceChargeRate: z.number().min(0).max(20),
  paymentMethods: z.array(z.enum(["cash", "upi", "card"])).min(1),
});

export function updateSettings(raw: unknown) {
  const input = settingsInput.partial().parse(raw);
  const db = getDb();
  const settings = db.update(schema.settings).set(input).where(eq(schema.settings.id, 1)).returning().get();
  publish({ type: "settings.updated" });
  return settings;
}
