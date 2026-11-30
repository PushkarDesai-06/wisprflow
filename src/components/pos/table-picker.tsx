"use client";

import clsx from "clsx";
import { formatRupees } from "@/lib/format";
import type { TableOverview } from "@/lib/types";
import { TABLE_STATE_STYLE, TableLegend } from "../tables/table-state";

type Props = {
  tables: TableOverview[];
  selectedId: number | null;
  onSelect: (tableId: number) => void;
  compact?: boolean;
};

export function TablePicker({ tables, selectedId, onSelect, compact }: Props) {
  const sections = [...new Set(tables.map((table) => table.section))];
  return (
    <div className="flex flex-col gap-3">
      {!compact && <TableLegend />}
      {sections.map((section) => (
        <div key={section}>
          <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">{section}</h4>
          <div className={clsx("grid gap-2", compact ? "grid-cols-5" : "grid-cols-4")}>
            {tables
              .filter((table) => table.section === section)
              .map((table) => (
                <button
                  key={table.id}
                  type="button"
                  onClick={() => onSelect(table.id)}
                  className={clsx(
                    "flex aspect-square flex-col items-center justify-center rounded-md transition hover:brightness-95",
                    TABLE_STATE_STYLE[table.state].card,
                    table.id === selectedId && "ring-2 ring-brand ring-offset-1",
                  )}
                >
                  <span className="text-lg font-bold leading-none">{table.name}</span>
                  {table.order && table.state !== "available" && (
                    <span className="tabular mt-1 text-[10px] font-semibold">{formatRupees(table.order.total)}</span>
                  )}
                </button>
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}
