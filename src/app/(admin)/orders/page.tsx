"use client";

import clsx from "clsx";
import { ClipboardList, Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import useSWR from "swr";
import { OrderDrawer } from "@/components/orders/order-drawer";
import { OrderStatusBadge } from "@/components/orders/status";
import { Badge, EmptyState, ErrorState, inputClass, Spinner } from "@/components/ui";
import { dateTime, formatRupees, paymentLabel } from "@/lib/format";
import type { OrderListRow } from "@/lib/types";

const TABS = [
  { key: "active", label: "Active" },
  { key: "open", label: "Running" },
  { key: "billed", label: "Billed" },
  { key: "paid", label: "Paid" },
  { key: "cancelled", label: "Cancelled" },
  { key: "all", label: "All" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

export default function OrdersPage() {
  return (
    <Suspense fallback={<Spinner label="Loading orders" />}>
      <OrdersView />
    </Suspense>
  );
}

function OrdersView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const selectedId = Number(searchParams.get("id")) || null;
  const [tab, setTab] = useState<TabKey>("active");
  const [query, setQuery] = useState("");
  const { data, error, isLoading, mutate } = useSWR<OrderListRow[]>(`/api/orders?status=${tab}`, { refreshInterval: 30000 });

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    const list = (data ?? []).filter((row) => tab !== "active" || row.itemCount > 0 || row.kotCount > 0);
    if (!term) return list;
    return list.filter(
      (row) =>
        String(row.orderNo).includes(term) ||
        `table ${row.tableName}`.toLowerCase().includes(term) ||
        row.tableName.toLowerCase() === term ||
        row.itemsPreview.toLowerCase().includes(term),
    );
  }, [data, query, tab]);

  const select = (id: number | null) => {
    const params = new URLSearchParams(searchParams.toString());
    if (id) params.set("id", String(id));
    else params.delete("id");
    router.replace(`${pathname}${params.size ? `?${params}` : ""}`, { scroll: false });
  };

  return (
    <div className="flex flex-1 flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-lg font-semibold">Orders</h1>
        <div className="flex rounded-md border border-line bg-white p-0.5">
          {TABS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={clsx("rounded px-3 py-1.5 text-xs font-semibold transition", tab === key ? "bg-brand text-white" : "text-slate hover:bg-gray-100")}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative ml-auto w-full max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search order no, table or dish"
            className={clsx(inputClass, "w-full pl-8")}
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-line bg-white">
        {error && !data ? (
          <ErrorState error={error} retry={() => mutate()} />
        ) : isLoading && !data ? (
          <Spinner label="Loading orders" />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<ClipboardList className="size-10" />}
            title={query ? "No orders match your search" : "No orders here"}
            hint={tab === "active" ? "Running orders from the POS and waiter app appear here." : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Order #</th>
                  <th className="px-3 py-2.5 font-semibold">Table</th>
                  <th className="px-3 py-2.5 font-semibold">Items</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Qty</th>
                  <th className="px-3 py-2.5 text-right font-semibold">KOTs</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Total</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 font-semibold">Payment</th>
                  <th className="px-3 py-2.5 font-semibold">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => select(row.id)}
                    className={clsx("cursor-pointer transition hover:bg-brand-soft/50", selectedId === row.id && "bg-brand-soft")}
                  >
                    <td className="px-3 py-2.5 font-semibold tabular">#{row.orderNo}</td>
                    <td className="px-3 py-2.5">{row.tableName === "Takeaway" ? "Takeaway" : `Table ${row.tableName}`}</td>
                    <td className="max-w-xs truncate px-3 py-2.5 text-slate" title={row.itemsPreview}>
                      {row.itemsPreview || <span className="text-muted">No items</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular">{row.itemCount}</td>
                    <td className="px-3 py-2.5 text-right tabular">{row.kotCount}</td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular">{formatRupees(row.total)}</td>
                    <td className="px-3 py-2.5">
                      <OrderStatusBadge status={row.status} />
                    </td>
                    <td className="px-3 py-2.5">
                      {row.paymentStatus === "paid" ? (
                        <Badge tone="green">Paid · {paymentLabel(row.paymentMethod)}</Badge>
                      ) : row.status === "cancelled" ? (
                        <span className="text-xs text-muted">-</span>
                      ) : (
                        <Badge tone="red">Unpaid</Badge>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted">{dateTime(row.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {selectedId && <OrderDrawer orderId={selectedId} onClose={() => select(null)} />}
    </div>
  );
}
