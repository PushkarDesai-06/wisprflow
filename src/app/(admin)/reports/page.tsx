"use client";

import clsx from "clsx";
import { Download, Printer } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { StatCard } from "@/components/dashboard/stat-card";
import { SalesBarChart, ShareBar } from "@/components/reports/bar-chart";
import { ItemSales } from "@/components/reports/item-sales";
import { customRange, downloadCsv, midnight, type Preset, presetRange, rupees, toInputDate } from "@/components/reports/range";
import { ReportSection, td, th } from "@/components/reports/section";
import { Button, EmptyState, ErrorState, inputClass, Spinner } from "@/components/ui";
import { dateTime, formatRupees, paymentLabel } from "@/lib/format";
import type { SalesReport } from "@/lib/types";

const PRESETS: { id: Exclude<Preset, "custom">; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "7d", label: "Last 7 days" },
  { id: "30d", label: "Last 30 days" },
  { id: "month", label: "This month" },
];

function formatDay(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short" });
}

export default function ReportsPage() {
  const [preset, setPreset] = useState<Preset>("7d");
  const [customFrom, setCustomFrom] = useState(() => toInputDate(midnight() - 6 * 86400000));
  const [customTo, setCustomTo] = useState(() => toInputDate(midnight()));

  const range = useMemo(() => (preset === "custom" ? customRange(customFrom, customTo) : presetRange(preset)), [preset, customFrom, customTo]);
  const { data, error, mutate, isLoading } = useSWR<SalesReport>(`/api/reports?from=${range.from}&to=${range.to}`);
  const rangeLabel = `${toInputDate(range.from)}_to_${toInputDate(range.to - 86400000)}`;
  const rangeText =
    range.to - range.from <= 86400000
      ? new Date(range.from).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
      : `${new Date(range.from).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} – ${new Date(range.to - 86400000).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`;

  const exportDaily = () => {
    if (!data) return;
    downloadCsv(`daily-sales-${rangeLabel}.csv`, [
      ["Date", "Orders", "Revenue (INR)", "Tax (INR)", "Discount (INR)"],
      ...data.daily.map((day) => [day.date, day.orders, rupees(day.revenue), rupees(day.tax), rupees(day.discount)]),
    ]);
  };

  const paymentTotal = data?.payments.reduce((sum, row) => sum + row.amount, 0) ?? 0;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-4 lg:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">Sales Reports</h1>
          <p className="text-sm text-muted">{rangeText} · paid orders only, cancelled listed separately</p>
        </div>
        <Button variant="secondary" className="no-print" onClick={() => window.print()}>
          <Printer className="size-4" /> Print
        </Button>
      </div>

      <div className="no-print flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white p-2">
        {PRESETS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setPreset(item.id)}
            className={clsx("h-8 rounded-md px-3 text-sm font-medium", preset === item.id ? "bg-brand text-white" : "text-slate hover:bg-gray-100")}
          >
            {item.label}
          </button>
        ))}
        <span className="mx-1 hidden h-6 w-px bg-line sm:block" />
        <label className="flex items-center gap-1.5 text-sm text-slate">
          From
          <input
            type="date"
            value={customFrom}
            max={customTo}
            onChange={(event) => {
              setCustomFrom(event.target.value);
              setPreset("custom");
            }}
            className={clsx(inputClass, "h-8")}
          />
        </label>
        <label className="flex items-center gap-1.5 text-sm text-slate">
          To
          <input
            type="date"
            value={customTo}
            min={customFrom}
            max={toInputDate(midnight())}
            onChange={(event) => {
              setCustomTo(event.target.value);
              setPreset("custom");
            }}
            className={clsx(inputClass, "h-8")}
          />
        </label>
        {preset === "custom" && <span className="rounded bg-brand-soft px-2 py-1 text-xs font-semibold text-brand">Custom range</span>}
      </div>

      {error && !data && <ErrorState error={error} retry={() => mutate()} />}
      {isLoading && !data && <Spinner label="Loading report" />}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
            <StatCard label="Revenue" value={formatRupees(data.totals.revenue)} />
            <StatCard label="Orders" value={data.totals.orders} />
            <StatCard label="Avg order value" value={formatRupees(data.totals.averageOrderValue)} />
            <StatCard label="Tax collected" value={formatRupees(data.totals.tax)} />
            <StatCard label="Discounts" value={formatRupees(data.totals.discount)} />
            <StatCard label="Items sold" value={data.totals.itemsSold} />
            <StatCard label="Cancelled" value={data.totals.cancelled} />
          </div>

          <ReportSection
            title="Daily sales"
            action={
              <Button variant="secondary" size="sm" onClick={exportDaily} disabled={!data.daily.length}>
                <Download className="size-3.5" /> Export CSV
              </Button>
            }
          >
            <div className="grid gap-4 p-4 lg:grid-cols-5">
              <div className="lg:col-span-3">
                <SalesBarChart data={data.daily} />
              </div>
              <div className="max-h-[300px] overflow-auto lg:col-span-2">
                <table className="w-full">
                  <thead className="sticky top-0 bg-gray-50">
                    <tr>
                      <th className={th}>Date</th>
                      <th className={clsx(th, "text-right")}>Orders</th>
                      <th className={clsx(th, "text-right")}>Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {[...data.daily].reverse().map((day) => (
                      <tr key={day.date}>
                        <td className={td}>{formatDay(day.date)}</td>
                        <td className={clsx(td, "tabular text-right")}>{day.orders}</td>
                        <td className={clsx(td, "tabular text-right font-medium")}>{formatRupees(day.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </ReportSection>

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <ItemSales items={data.items} rangeLabel={rangeLabel} />
            </div>
            <ReportSection title="Payment methods">
              {!data.payments.length ? (
                <EmptyState title="No payments in this range" />
              ) : (
                <table className="w-full">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className={th}>Method</th>
                      <th className={clsx(th, "text-right")}>Bills</th>
                      <th className={clsx(th, "text-right")}>Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {data.payments.map((row) => (
                      <tr key={row.method}>
                        <td className={td}>
                          <p className="font-medium">{paymentLabel(row.method)}</p>
                          <div className="mt-1 flex items-center gap-2">
                            <ShareBar value={row.amount} max={paymentTotal} />
                            <span className="tabular text-xs text-muted">{((row.amount / paymentTotal) * 100).toFixed(0)}%</span>
                          </div>
                        </td>
                        <td className={clsx(td, "tabular text-right")}>{row.count}</td>
                        <td className={clsx(td, "tabular text-right font-medium")}>{formatRupees(row.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-gray-50 font-semibold">
                    <tr>
                      <td className={td}>Total</td>
                      <td className={clsx(td, "tabular text-right")}>{data.payments.reduce((sum, row) => sum + row.count, 0)}</td>
                      <td className={clsx(td, "tabular text-right")}>{formatRupees(paymentTotal)}</td>
                    </tr>
                  </tfoot>
                </table>
              )}
            </ReportSection>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <ReportSection title={`Completed orders (${data.totals.orders})`}>
                {!data.completedOrders.length ? (
                  <EmptyState title="No completed orders in this range" />
                ) : (
                  <div className="max-h-[420px] overflow-auto">
                    <table className="w-full">
                      <thead className="sticky top-0 bg-gray-50">
                        <tr>
                          <th className={th}>Order</th>
                          <th className={th}>Created</th>
                          <th className={th}>Settled</th>
                          <th className={th}>Method</th>
                          <th className={clsx(th, "text-right")}>Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {data.completedOrders.map((order) => (
                          <tr key={order.id} className="hover:bg-gray-50">
                            <td className={td}>
                              <Link href={`/orders?id=${order.id}`} className="font-medium text-brand hover:underline">
                                #{order.orderNo}
                              </Link>
                            </td>
                            <td className={clsx(td, "text-slate")}>{dateTime(order.createdAt)}</td>
                            <td className={clsx(td, "text-slate")}>{order.closedAt ? dateTime(order.closedAt) : "-"}</td>
                            <td className={td}>{paymentLabel(order.method)}</td>
                            <td className={clsx(td, "tabular text-right font-medium")}>{formatRupees(order.total)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {data.totals.orders > data.completedOrders.length && (
                      <p className="border-t border-line px-4 py-2 text-xs text-muted">Showing the latest {data.completedOrders.length} of {data.totals.orders} orders.</p>
                    )}
                  </div>
                )}
              </ReportSection>
            </div>
            <ReportSection title={`Cancelled orders (${data.totals.cancelled})`}>
              {!data.cancelledOrders.length ? (
                <EmptyState title="No cancelled orders" />
              ) : (
                <div className="max-h-[420px] overflow-auto">
                  <table className="w-full">
                    <thead className="sticky top-0 bg-gray-50">
                      <tr>
                        <th className={th}>Order</th>
                        <th className={th}>Created</th>
                        <th className={th}>Cancelled</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {data.cancelledOrders.map((order) => (
                        <tr key={order.id} className="hover:bg-gray-50">
                          <td className={td}>
                            <Link href={`/orders?id=${order.id}`} className="font-medium text-brand hover:underline">
                              #{order.orderNo}
                            </Link>
                          </td>
                          <td className={clsx(td, "text-slate")}>{dateTime(order.createdAt)}</td>
                          <td className={clsx(td, "text-slate")}>{order.closedAt ? dateTime(order.closedAt) : "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </ReportSection>
          </div>
        </>
      )}
    </div>
  );
}
