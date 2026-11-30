"use client";

import { ChefHat, IndianRupee, LayoutGrid, ReceiptText, ShoppingBag, Smartphone, TrendingUp, Wallet } from "lucide-react";
import Link from "next/link";
import useSWR from "swr";
import { StatCard } from "@/components/dashboard/stat-card";
import { SalesBarChart, ShareBar } from "@/components/reports/bar-chart";
import { EmptyState, ErrorState, Spinner } from "@/components/ui";
import { formatRupees, paymentLabel } from "@/lib/format";
import type { Dashboard } from "@/lib/types";

function percentChange(current: number, previous: number) {
  if (previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

function Panel({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-line bg-white">
      <header className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        {action}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

export default function DashboardPage() {
  const { data, error, mutate, isLoading } = useSWR<Dashboard>("/api/dashboard", { refreshInterval: 60000 });

  if (error && !data) return <ErrorState error={error} retry={() => mutate()} />;
  if (isLoading || !data) return <Spinner label="Loading dashboard" />;

  const revenueTrend = percentChange(data.today.revenue, data.yesterday.revenue);
  const ordersTrend = percentChange(data.today.orders, data.yesterday.orders);
  const popularMax = Math.max(...data.popular.map((item) => item.qty), 1);
  const paymentTotal = data.payments.reduce((sum, row) => sum + row.amount, 0);
  const weekRevenue = data.week.reduce((sum, day) => sum + day.revenue, 0);
  const weekOrders = data.week.reduce((sum, day) => sum + day.orders, 0);

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-4 lg:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">Dashboard</h1>
          <p className="text-sm text-muted">
            {new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · live from today’s orders
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/pos" className="inline-flex h-9 items-center gap-1.5 rounded-md bg-brand px-3 text-sm font-medium text-white hover:bg-brand-dark">
            <ReceiptText className="size-4" /> Open billing
          </Link>
          <Link
            href="/waiter"
            target="_blank"
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-line bg-white px-3 text-sm font-medium text-ink hover:bg-gray-50"
          >
            <Smartphone className="size-4" /> Waiter app
          </Link>
          <Link href="/kitchen" className="inline-flex h-9 items-center gap-1.5 rounded-md border border-line bg-white px-3 text-sm font-medium text-ink hover:bg-gray-50">
            <ChefHat className="size-4" /> Kitchen
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="Today's revenue"
          value={formatRupees(data.today.revenue)}
          icon={<IndianRupee className="size-4" />}
          trend={revenueTrend === null ? null : { value: revenueTrend, label: "vs yesterday" }}
          hint={revenueTrend === null ? `Yesterday ${formatRupees(data.yesterday.revenue)}` : undefined}
        />
        <StatCard
          label="Total orders"
          value={data.today.orders}
          icon={<ShoppingBag className="size-4" />}
          trend={ordersTrend === null ? null : { value: ordersTrend, label: "vs yesterday" }}
          hint={data.today.cancelled ? `${data.today.cancelled} cancelled` : undefined}
        />
        <StatCard label="Avg order value" value={formatRupees(data.today.averageOrderValue)} icon={<TrendingUp className="size-4" />} hint={`Yesterday ${formatRupees(data.yesterday.averageOrderValue)}`} />
        <StatCard label="Active tables" value={`${data.activeTables}/${data.tableCount}`} icon={<LayoutGrid className="size-4" />} hint={<Link href="/tables" className="text-brand hover:underline">View tables</Link>} />
        <StatCard label="Pending KOTs" value={data.pendingKots} icon={<ChefHat className="size-4" />} hint={<Link href="/kitchen" className="text-brand hover:underline">Kitchen display</Link>} />
        <StatCard label="Running value" value={formatRupees(data.runningValue)} icon={<Wallet className="size-4" />} hint="Open and billed tables" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Panel
            title="Sales, last 7 days"
            action={
              <span className="text-xs text-muted">
                {formatRupees(weekRevenue)} · {weekOrders} orders
              </span>
            }
          >
            <SalesBarChart data={data.week} highlightLast />
          </Panel>
        </div>
        <Panel title="Payments today">
          {data.payments.length === 0 ? (
            <EmptyState title="No payments yet today" hint="Settled bills will appear here." />
          ) : (
            <ul className="space-y-3">
              {data.payments.map((row) => (
                <li key={row.method} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-ink">{paymentLabel(row.method)}</span>
                    <span className="tabular text-slate">
                      {formatRupees(row.amount)} <span className="text-xs text-muted">· {row.count} bills</span>
                    </span>
                  </div>
                  <ShareBar value={row.amount} max={paymentTotal} />
                  <p className="text-right text-[11px] text-muted">{((row.amount / paymentTotal) * 100).toFixed(0)}%</p>
                </li>
              ))}
              <li className="flex justify-between border-t border-line pt-2 text-sm font-semibold">
                <span>Total collected</span>
                <span className="tabular">{formatRupees(paymentTotal)}</span>
              </li>
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Panel title={`Popular dishes (${data.popularScope})`} action={<Link href="/reports" className="text-xs font-medium text-brand hover:underline">Full report</Link>}>
            {data.popular.length === 0 ? (
              <EmptyState title="No dishes sold yet" />
            ) : (
              <ol className="space-y-3">
                {data.popular.map((item, index) => (
                  <li key={item.name} className="grid grid-cols-[1.5rem_1fr_auto] items-center gap-3">
                    <span className="flex size-6 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand">{index + 1}</span>
                    <div className="min-w-0 space-y-1">
                      <p className="truncate text-sm font-medium text-ink">{item.name}</p>
                      <ShareBar value={item.qty} max={popularMax} />
                    </div>
                    <div className="tabular text-right text-sm">
                      <p className="font-semibold">{item.qty} sold</p>
                      <p className="text-xs text-muted">{formatRupees(item.revenue)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>
        <Panel title="Today at a glance">
          <dl className="space-y-2 text-sm">
            {[
              ["Items sold", data.today.itemsSold],
              ["Tax collected", formatRupees(data.today.tax)],
              ["Discounts given", formatRupees(data.today.discount)],
              ["Cancelled orders", data.today.cancelled],
              ["Yesterday's revenue", formatRupees(data.yesterday.revenue)],
              ["Yesterday's orders", data.yesterday.orders],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between border-b border-dashed border-line pb-2 last:border-0">
                <dt className="text-slate">{label}</dt>
                <dd className="tabular font-semibold text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>
    </div>
  );
}
