import { and, eq, gte, inArray, lt } from "drizzle-orm";
import { getDb, schema } from "./db";

function dayKey(ms: number) {
  const date = new Date(ms);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function startOfDay(ms = Date.now()) {
  const date = new Date(ms);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function getSalesReport(from: number, to: number) {
  const db = getDb();
  const orders = db
    .select()
    .from(schema.orders)
    .where(and(gte(schema.orders.createdAt, from), lt(schema.orders.createdAt, to)))
    .all();
  const paid = orders.filter((order) => order.status === "paid");
  const cancelled = orders.filter((order) => order.status === "cancelled");
  const paidIds = paid.map((order) => order.id);
  const lines = paidIds.length ? db.select().from(schema.orderLines).where(inArray(schema.orderLines.orderId, paidIds)).all() : [];
  const payments = paidIds.length ? db.select().from(schema.payments).where(inArray(schema.payments.orderId, paidIds)).all() : [];

  const days = new Map<string, { date: string; orders: number; revenue: number; tax: number; discount: number }>();
  for (let cursor = startOfDay(from); cursor < to; cursor += 86400000) {
    const key = dayKey(cursor);
    days.set(key, { date: key, orders: 0, revenue: 0, tax: 0, discount: 0 });
  }
  for (const order of paid) {
    const key = dayKey(order.createdAt);
    const row = days.get(key) ?? { date: key, orders: 0, revenue: 0, tax: 0, discount: 0 };
    row.orders += 1;
    row.revenue += order.total;
    row.tax += order.taxAmount;
    row.discount += order.discountAmount;
    days.set(key, row);
  }

  const items = new Map<string, { name: string; qty: number; revenue: number }>();
  for (const line of lines) {
    const key = line.name;
    const row = items.get(key) ?? { name: line.name, qty: 0, revenue: 0 };
    row.qty += line.qty;
    row.revenue += line.qty * line.unitPrice;
    items.set(key, row);
  }

  const methods = new Map<string, { method: string; count: number; amount: number }>();
  for (const payment of payments) {
    const row = methods.get(payment.method) ?? { method: payment.method, count: 0, amount: 0 };
    row.count += 1;
    row.amount += payment.amount;
    methods.set(payment.method, row);
  }

  const revenue = paid.reduce((sum, order) => sum + order.total, 0);
  return {
    from,
    to,
    totals: {
      revenue,
      orders: paid.length,
      cancelled: cancelled.length,
      averageOrderValue: paid.length ? Math.round(revenue / paid.length) : 0,
      tax: paid.reduce((sum, order) => sum + order.taxAmount, 0),
      discount: paid.reduce((sum, order) => sum + order.discountAmount, 0),
      itemsSold: lines.reduce((sum, line) => sum + line.qty, 0),
    },
    daily: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
    items: [...items.values()].sort((a, b) => b.qty - a.qty),
    payments: [...methods.values()].sort((a, b) => b.amount - a.amount),
    completedOrders: paid
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 100)
      .map((order) => ({ id: order.id, orderNo: order.orderNo, total: order.total, method: order.paymentMethod, createdAt: order.createdAt, closedAt: order.closedAt })),
    cancelledOrders: cancelled
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((order) => ({ id: order.id, orderNo: order.orderNo, createdAt: order.createdAt, closedAt: order.closedAt })),
  };
}

export function getDashboard() {
  const db = getDb();
  const today = startOfDay();
  const todayReport = getSalesReport(today, today + 86400000);
  const weekReport = getSalesReport(today - 6 * 86400000, today + 86400000);
  const yesterday = getSalesReport(today - 86400000, today);
  const activeOrders = db.select().from(schema.orders).where(inArray(schema.orders.status, ["open", "billed"])).all();
  const activeIds = activeOrders.map((order) => order.id);
  const activeLines = activeIds.length
    ? db.select({ orderId: schema.orderLines.orderId }).from(schema.orderLines).where(inArray(schema.orderLines.orderId, activeIds)).all()
    : [];
  const activeTables = new Set(
    activeOrders.filter((order) => order.sentSnapshot.length || activeLines.some((line) => line.orderId === order.id)).map((order) => order.tableId),
  ).size;
  const pendingKots = db
    .select({ id: schema.kots.id })
    .from(schema.kots)
    .where(and(inArray(schema.kots.status, ["new", "preparing"]), gte(schema.kots.createdAt, Date.now() - 12 * 3600000)))
    .all().length;
  const tableCount = db.select({ id: schema.diningTables.id }).from(schema.diningTables).where(eq(schema.diningTables.active, true)).all().length;
  const runningValue = activeOrders.reduce((sum, order) => sum + order.total, 0);
  return {
    today: todayReport.totals,
    yesterday: yesterday.totals,
    activeTables,
    tableCount,
    pendingKots,
    runningValue,
    week: weekReport.daily,
    popular: todayReport.items.length ? todayReport.items.slice(0, 6) : weekReport.items.slice(0, 6),
    popularScope: todayReport.items.length ? "today" : "last 7 days",
    payments: todayReport.payments,
  };
}
