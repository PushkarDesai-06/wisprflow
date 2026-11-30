"use client";

import clsx from "clsx";
import { BellRing, Eye, Printer, Wallet } from "lucide-react";
import Link from "next/link";
import { elapsed, formatRupees } from "@/lib/format";
import type { TableOverview } from "@/lib/types";
import { TABLE_STATE_STYLE } from "./table-state";

export function TableCard({ table, now, onOpen }: { table: TableOverview; now: number; onOpen: () => void }) {
  const style = TABLE_STATE_STYLE[table.state];
  const order = table.state === "available" ? null : table.order;
  const stop = (event: React.MouseEvent) => event.stopPropagation();

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => (event.key === "Enter" || event.key === " ") && onOpen()}
      className={clsx(
        "group relative flex aspect-[5/4] cursor-pointer flex-col rounded-lg p-2.5 text-left transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-brand",
        style.card,
      )}
    >
      <div className="flex items-start justify-between">
        <span className="text-[11px] font-semibold uppercase opacity-70">{table.seats} seats</span>
        {order && order.readyKots > 0 && (
          <span title={`${order.readyKots} KOT ready to serve`} className="flex items-center gap-0.5 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
            <BellRing className="size-3" />
            {order.readyKots}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col items-center justify-center">
        <span className="text-3xl font-bold leading-none">{table.name}</span>
        {order ? (
          <>
            <span className="tabular mt-1 text-sm font-bold">{formatRupees(order.total)}</span>
            <span className="text-[11px] opacity-80">
              {order.itemCount} item{order.itemCount === 1 ? "" : "s"} · {elapsed(order.createdAt, now)}
            </span>
          </>
        ) : (
          <span className="mt-1 text-[11px] text-muted">Available</span>
        )}
      </div>
      {order && (
        <div className="absolute inset-x-1.5 bottom-1.5 flex justify-center gap-1 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
          {table.state === "billed" && (
            <a
              href={`/print/bill/${order.id}`}
              target="_blank"
              rel="noreferrer"
              onClick={stop}
              title="Print bill"
              className="flex size-7 items-center justify-center rounded-md bg-white/95 text-slate shadow hover:text-brand"
            >
              <Printer className="size-3.5" />
            </a>
          )}
          <Link
            href={`/pos?table=${table.id}&settle=1`}
            onClick={stop}
            title="Settle payment"
            className="flex size-7 items-center justify-center rounded-md bg-white/95 text-slate shadow hover:text-brand"
          >
            <Wallet className="size-3.5" />
          </Link>
          <Link
            href={`/orders?id=${order.id}`}
            onClick={stop}
            title="View order"
            className="flex size-7 items-center justify-center rounded-md bg-white/95 text-slate shadow hover:text-brand"
          >
            <Eye className="size-3.5" />
          </Link>
        </div>
      )}
    </div>
  );
}
