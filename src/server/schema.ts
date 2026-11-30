import { sql } from "drizzle-orm";
import { integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export type Variant = { id: string; name: string; price: number };
export type Customisation = { id: string; name: string; price: number };
export type TaxRule = { name: string; rate: number };
export type OrderLineSnapshot = {
  lineId: number;
  itemId: number;
  name: string;
  variantId: string | null;
  variantName: string | null;
  qty: number;
  customisations: string[];
  note: string;
};

const now = sql`(unixepoch() * 1000)`;

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  restaurantName: text("restaurant_name").notNull(),
  address: text("address").notNull().default(""),
  gstin: text("gstin").notNull().default(""),
  taxes: text("taxes", { mode: "json" }).$type<TaxRule[]>().notNull(),
  serviceChargeRate: real("service_charge_rate").notNull().default(0),
  paymentMethods: text("payment_methods", { mode: "json" }).$type<string[]>().notNull(),
});

export const categories = sqliteTable("categories", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const menuItems = sqliteTable("menu_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  categoryId: integer("category_id").notNull().references(() => categories.id),
  name: text("name").notNull(),
  shortCode: text("short_code").notNull().default(""),
  price: integer("price").notNull(),
  isVeg: integer("is_veg", { mode: "boolean" }).notNull().default(true),
  available: integer("available", { mode: "boolean" }).notNull().default(true),
  aliases: text("aliases", { mode: "json" }).$type<string[]>().notNull().default([]),
  variants: text("variants", { mode: "json" }).$type<Variant[]>().notNull().default([]),
  customisations: text("customisations", { mode: "json" }).$type<Customisation[]>().notNull().default([]),
  description: text("description").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
  deleted: integer("deleted", { mode: "boolean" }).notNull().default(false),
});

export const diningTables = sqliteTable("dining_tables", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  section: text("section").notNull().default("Main Hall"),
  seats: integer("seats").notNull().default(4),
  sortOrder: integer("sort_order").notNull().default(0),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
});

export type OrderStatus = "open" | "billed" | "paid" | "cancelled";

export type ConversationContext = {
  lastLineIds: number[];
  pending: PendingClarification | null;
  turns: { transcript: string; summary: string; at: number }[];
};

export type PendingClarification = {
  question: string;
  options: { label: string; actions: unknown[] }[];
  createdAt: number;
  queue?: { question: string; options: { label: string; actions: unknown[] }[] }[];
};

export const orders = sqliteTable("orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderNo: integer("order_no").notNull(),
  tableId: integer("table_id").references(() => diningTables.id),
  orderType: text("order_type").$type<"dine_in" | "takeaway">().notNull().default("dine_in"),
  status: text("status").$type<OrderStatus>().notNull().default("open"),
  discountType: text("discount_type").$type<"percent" | "flat">().notNull().default("percent"),
  discountValue: real("discount_value").notNull().default(0),
  subtotal: integer("subtotal").notNull().default(0),
  discountAmount: integer("discount_amount").notNull().default(0),
  taxAmount: integer("tax_amount").notNull().default(0),
  serviceCharge: integer("service_charge").notNull().default(0),
  roundOff: integer("round_off").notNull().default(0),
  total: integer("total").notNull().default(0),
  paymentStatus: text("payment_status").$type<"unpaid" | "paid">().notNull().default("unpaid"),
  paymentMethod: text("payment_method"),
  sentSnapshot: text("sent_snapshot", { mode: "json" }).$type<OrderLineSnapshot[]>().notNull().default([]),
  context: text("context", { mode: "json" })
    .$type<ConversationContext>()
    .notNull()
    .default({ lastLineIds: [], pending: null, turns: [] }),
  version: integer("version").notNull().default(0),
  createdAt: integer("created_at").notNull().default(now),
  updatedAt: integer("updated_at").notNull().default(now),
  billedAt: integer("billed_at"),
  closedAt: integer("closed_at"),
});

export const orderLines = sqliteTable("order_lines", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id").notNull().references(() => orders.id),
  itemId: integer("item_id").notNull().references(() => menuItems.id),
  name: text("name").notNull(),
  variantId: text("variant_id"),
  variantName: text("variant_name"),
  unitPrice: integer("unit_price").notNull(),
  qty: integer("qty").notNull(),
  customisations: text("customisations", { mode: "json" }).$type<string[]>().notNull().default([]),
  note: text("note").notNull().default(""),
  createdAt: integer("created_at").notNull().default(now),
});

export type KotType = "initial" | "supplementary" | "void";
export type KotStatus = "new" | "preparing" | "ready" | "served";
export type KotItemStatus = "pending" | "preparing" | "ready";

export const kots = sqliteTable(
  "kots",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    kotNo: integer("kot_no").notNull(),
    orderId: integer("order_id").notNull().references(() => orders.id),
    tableId: integer("table_id"),
    tableName: text("table_name").notNull().default(""),
    type: text("type").$type<KotType>().notNull(),
    status: text("status").$type<KotStatus>().notNull().default("new"),
    submissionKey: text("submission_key").notNull(),
    createdAt: integer("created_at").notNull().default(now),
    updatedAt: integer("updated_at").notNull().default(now),
  },
  (t) => [uniqueIndex("kots_submission_type").on(t.submissionKey, t.type)],
);

export const kotItems = sqliteTable("kot_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kotId: integer("kot_id").notNull().references(() => kots.id),
  lineId: integer("line_id").notNull(),
  itemId: integer("item_id").notNull(),
  name: text("name").notNull(),
  variantName: text("variant_name"),
  qty: integer("qty").notNull(),
  customisations: text("customisations", { mode: "json" }).$type<string[]>().notNull().default([]),
  note: text("note").notNull().default(""),
  status: text("status").$type<KotItemStatus>().notNull().default("pending"),
});

export const payments = sqliteTable("payments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id").notNull().references(() => orders.id),
  method: text("method").notNull(),
  amount: integer("amount").notNull(),
  reference: text("reference").notNull().default(""),
  createdAt: integer("created_at").notNull().default(now),
});

export const orderEvents = sqliteTable("order_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id").notNull().references(() => orders.id),
  source: text("source").$type<"voice" | "text" | "manual" | "system">().notNull(),
  provider: text("provider").notNull().default(""),
  transcript: text("transcript").notNull().default(""),
  summary: text("summary").notNull().default(""),
  actions: text("actions", { mode: "json" }).$type<unknown[]>().notNull().default([]),
  before: text("before", { mode: "json" }).$type<OrderLineSnapshot[] | null>(),
  undone: integer("undone", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at").notNull().default(now),
});
