import { and, asc, desc, eq, gte, inArray, lte, type SQL } from "drizzle-orm";
import { computeBill } from "@/core/money";
import { getDb, schema } from "./db";
import { getSettings } from "./menu";
import { diffForKitchen, toSnapshot } from "./orders";

export type LineKitchenStatus = "new" | "pending" | "preparing" | "ready";

export function getOrderDetail(orderId: number) {
  const db = getDb();
  const order = db.select().from(schema.orders).where(eq(schema.orders.id, orderId)).get();
  if (!order) return null;
  const lines = db.select().from(schema.orderLines).where(eq(schema.orderLines.orderId, orderId)).orderBy(asc(schema.orderLines.id)).all();
  const kots = db.select().from(schema.kots).where(eq(schema.kots.orderId, orderId)).orderBy(asc(schema.kots.id)).all();
  const kotItems = kots.length
    ? db.select().from(schema.kotItems).where(inArray(schema.kotItems.kotId, kots.map((kot) => kot.id))).all()
    : [];
  const payments = db.select().from(schema.payments).where(eq(schema.payments.orderId, orderId)).all();
  const events = db
    .select()
    .from(schema.orderEvents)
    .where(eq(schema.orderEvents.orderId, orderId))
    .orderBy(desc(schema.orderEvents.id))
    .limit(30)
    .all();
  const table = order.tableId
    ? db.select().from(schema.diningTables).where(eq(schema.diningTables.id, order.tableId)).get()
    : null;
  const settings = getSettings();
  const bill = computeBill({
    lines,
    discountType: order.discountType,
    discountValue: order.discountValue,
    taxes: settings.taxes,
    serviceChargeRate: settings.serviceChargeRate,
  });

  const voidKotIds = new Set(kots.filter((kot) => kot.type === "void").map((kot) => kot.id));
  const sentByLine = new Map(order.sentSnapshot.map((line) => [line.lineId, line]));
  const lineViews = lines.map((line) => {
    const items = kotItems.filter((item) => item.lineId === line.id && !voidKotIds.has(item.kotId));
    const sent = sentByLine.get(line.id);
    const sentQty = sent && sent.itemId === line.itemId ? Math.min(sent.qty, line.qty) : 0;
    let kitchenStatus: LineKitchenStatus = "new";
    if (sentQty > 0) {
      if (items.length && items.every((item) => item.status === "ready")) kitchenStatus = "ready";
      else if (items.some((item) => item.status === "preparing" || item.status === "ready")) kitchenStatus = "preparing";
      else kitchenStatus = "pending";
    }
    return { ...line, sentQty, unsentQty: line.qty - sentQty, kitchenStatus };
  });
  const pendingDiff = diffForKitchen(order.sentSnapshot, toSnapshot(lines));

  return {
    order,
    table,
    lines: lineViews,
    bill,
    kots: kots.map((kot) => ({ ...kot, items: kotItems.filter((item) => item.kotId === kot.id) })),
    payments,
    events,
    pendingKitchenChanges: pendingDiff.additions.length + pendingDiff.voids.length,
  };
}

export type OrderDetail = NonNullable<ReturnType<typeof getOrderDetail>>;

export type TableState = "available" | "running" | "running_kot" | "billed";

export function getTablesOverview() {
  const db = getDb();
  const tables = db
    .select()
    .from(schema.diningTables)
    .where(eq(schema.diningTables.active, true))
    .orderBy(asc(schema.diningTables.sortOrder), asc(schema.diningTables.id))
    .all();
  const active = db
    .select()
    .from(schema.orders)
    .where(inArray(schema.orders.status, ["open", "billed"]))
    .all();
  const activeIds = active.map((order) => order.id);
  const lines = activeIds.length
    ? db.select().from(schema.orderLines).where(inArray(schema.orderLines.orderId, activeIds)).all()
    : [];
  const kots = activeIds.length
    ? db.select().from(schema.kots).where(inArray(schema.kots.orderId, activeIds)).all()
    : [];

  return tables.map((table) => {
    const order = active.filter((o) => o.tableId === table.id).sort((a, b) => b.id - a.id)[0];
    if (!order) return { ...table, state: "available" as TableState, order: null };
    const orderLines = lines.filter((line) => line.orderId === order.id);
    const orderKots = kots.filter((kot) => kot.orderId === order.id);
    const itemCount = orderLines.reduce((sum, line) => sum + line.qty, 0);
    let state: TableState = "running";
    if (order.status === "billed") state = "billed";
    else if (orderKots.length && order.sentSnapshot.length) state = "running_kot";
    else if (!orderLines.length && !order.sentSnapshot.length) state = "available";
    const readyKots = orderKots.filter((kot) => kot.type !== "void" && kot.status === "ready").length;
    const openKots = orderKots.filter((kot) => kot.type !== "void" && (kot.status === "new" || kot.status === "preparing")).length;
    return {
      ...table,
      state,
      order: {
        id: order.id,
        orderNo: order.orderNo,
        status: order.status,
        total: order.total,
        itemCount,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
        openKots,
        readyKots,
      },
    };
  });
}

export type TableOverview = ReturnType<typeof getTablesOverview>[number];

export function getKitchenTickets(includeDone = false) {
  const db = getDb();
  const since = Date.now() - 1000 * 60 * 60 * 12;
  const statusFilter = includeDone ? ["new", "preparing", "ready", "served"] : ["new", "preparing", "ready"];
  const kots = db
    .select()
    .from(schema.kots)
    .where(and(inArray(schema.kots.status, statusFilter as ("new" | "preparing" | "ready" | "served")[]), gte(schema.kots.createdAt, since)))
    .orderBy(asc(schema.kots.createdAt))
    .all();
  const items = kots.length
    ? db.select().from(schema.kotItems).where(inArray(schema.kotItems.kotId, kots.map((kot) => kot.id))).all()
    : [];
  const orderIds = [...new Set(kots.map((kot) => kot.orderId))];
  const orders = orderIds.length
    ? db.select({ id: schema.orders.id, orderNo: schema.orders.orderNo }).from(schema.orders).where(inArray(schema.orders.id, orderIds)).all()
    : [];
  const menu = db.select({ id: schema.menuItems.id, customisations: schema.menuItems.customisations }).from(schema.menuItems).all();
  const customNames = new Map<string, string>();
  for (const item of menu) for (const c of item.customisations) customNames.set(c.id, c.name);
  return kots.map((kot) => ({
    ...kot,
    orderNo: orders.find((order) => order.id === kot.orderId)?.orderNo ?? 0,
    items: items
      .filter((item) => item.kotId === kot.id)
      .map((item) => ({ ...item, customisationNames: item.customisations.map((id) => customNames.get(id) ?? id) })),
  }));
}

export type KitchenTicket = ReturnType<typeof getKitchenTickets>[number];

export function listOrders(filter: { status?: string; from?: number; to?: number; limit?: number }) {
  const db = getDb();
  const conditions: SQL[] = [];
  if (filter.status === "active") conditions.push(inArray(schema.orders.status, ["open", "billed"]));
  else if (filter.status && filter.status !== "all")
    conditions.push(eq(schema.orders.status, filter.status as "open" | "billed" | "paid" | "cancelled"));
  if (filter.from) conditions.push(gte(schema.orders.createdAt, filter.from));
  if (filter.to) conditions.push(lte(schema.orders.createdAt, filter.to));
  const orders = db
    .select()
    .from(schema.orders)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(schema.orders.createdAt))
    .limit(filter.limit ?? 200)
    .all();
  const ids = orders.map((order) => order.id);
  const lines = ids.length ? db.select().from(schema.orderLines).where(inArray(schema.orderLines.orderId, ids)).all() : [];
  const kots = ids.length
    ? db.select({ id: schema.kots.id, orderId: schema.kots.orderId }).from(schema.kots).where(inArray(schema.kots.orderId, ids)).all()
    : [];
  const tables = db.select().from(schema.diningTables).all();
  return orders.map((order) => {
    const orderLines = lines.filter((line) => line.orderId === order.id);
    return {
      id: order.id,
      orderNo: order.orderNo,
      status: order.status,
      paymentStatus: order.paymentStatus,
      paymentMethod: order.paymentMethod,
      tableId: order.tableId,
      tableName: tables.find((table) => table.id === order.tableId)?.name ?? "Takeaway",
      total: order.total,
      itemCount: orderLines.reduce((sum, line) => sum + line.qty, 0),
      itemsPreview: orderLines.map((line) => `${line.qty} × ${line.name}`).join(", "),
      kotCount: kots.filter((kot) => kot.orderId === order.id).length,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
      closedAt: order.closedAt,
    };
  });
}

export type OrderListRow = ReturnType<typeof listOrders>[number];
