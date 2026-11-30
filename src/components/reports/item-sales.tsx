"use client";

import clsx from "clsx";
import { ArrowDownWideNarrow, Download } from "lucide-react";
import { useMemo, useState } from "react";
import { Button, EmptyState } from "@/components/ui";
import { formatRupees } from "@/lib/format";
import type { SalesReport } from "@/lib/types";
import { ShareBar } from "./bar-chart";
import { downloadCsv, rupees } from "./range";
import { ReportSection, td, th } from "./section";

export function ItemSales({ items, rangeLabel }: { items: SalesReport["items"]; rangeLabel: string }) {
  const [sortBy, setSortBy] = useState<"qty" | "revenue">("qty");
  const sorted = useMemo(() => [...items].sort((a, b) => b[sortBy] - a[sortBy]), [items, sortBy]);
  const totalQty = items.reduce((sum, item) => sum + item.qty, 0);
  const totalRevenue = items.reduce((sum, item) => sum + item.revenue, 0);
  const maxRevenue = Math.max(...items.map((item) => item.revenue), 1);

  const exportCsv = () =>
    downloadCsv(`item-sales-${rangeLabel}.csv`, [
      ["Dish", "Quantity", "Revenue (INR)", "Share of revenue %"],
      ...sorted.map((item) => [item.name, item.qty, rupees(item.revenue), totalRevenue ? ((item.revenue / totalRevenue) * 100).toFixed(1) : "0"]),
    ]);

  return (
    <ReportSection
      title="Item-wise sales"
      action={
        <Button variant="secondary" size="sm" onClick={exportCsv} disabled={!items.length}>
          <Download className="size-3.5" /> Export CSV
        </Button>
      }
    >
      {!items.length ? (
        <EmptyState title="No dishes sold in this range" />
      ) : (
        <div className="max-h-[460px] overflow-auto">
          <table className="w-full">
            <thead className="sticky top-0 bg-gray-50">
              <tr>
                <th className={th}>#</th>
                <th className={th}>Dish</th>
                {(["qty", "revenue"] as const).map((key) => (
                  <th key={key} className={clsx(th, "text-right")}>
                    <button
                      type="button"
                      onClick={() => setSortBy(key)}
                      className={clsx("inline-flex items-center gap-1 uppercase", sortBy === key ? "text-brand" : "hover:text-ink")}
                    >
                      {key === "qty" ? "Qty" : "Revenue"}
                      {sortBy === key && <ArrowDownWideNarrow className="size-3.5" />}
                    </button>
                  </th>
                ))}
                <th className={clsx(th, "w-40")}>Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {sorted.map((item, index) => (
                <tr key={item.name} className="hover:bg-gray-50">
                  <td className={clsx(td, "text-muted")}>{index + 1}</td>
                  <td className={clsx(td, "font-medium")}>{item.name}</td>
                  <td className={clsx(td, "tabular text-right")}>{item.qty}</td>
                  <td className={clsx(td, "tabular text-right")}>{formatRupees(item.revenue)}</td>
                  <td className={td}>
                    <div className="flex items-center gap-2">
                      <ShareBar value={item.revenue} max={maxRevenue} />
                      <span className="tabular w-11 text-right text-xs text-muted">{totalRevenue ? ((item.revenue / totalRevenue) * 100).toFixed(1) : 0}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="sticky bottom-0 bg-gray-50 font-semibold">
              <tr>
                <td className={td} />
                <td className={td}>Total</td>
                <td className={clsx(td, "tabular text-right")}>{totalQty}</td>
                <td className={clsx(td, "tabular text-right")}>{formatRupees(totalRevenue)}</td>
                <td className={td} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </ReportSection>
  );
}
