"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button, inputClass } from "@/components/ui";

export type OptionRow = { id?: string; name: string; price: string };

export function OptionRows({
  rows,
  onChange,
  namePlaceholder,
  priceLabel,
  addLabel,
  defaultHint,
}: {
  rows: OptionRow[];
  onChange: (rows: OptionRow[]) => void;
  namePlaceholder: string;
  priceLabel: string;
  addLabel: string;
  defaultHint?: boolean;
}) {
  const update = (index: number, patch: Partial<OptionRow>) => onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  return (
    <div className="flex flex-col gap-2">
      {rows.map((row, index) => (
        <div key={row.id ?? `new-${index}`} className="flex items-center gap-2">
          <input
            className={`${inputClass} min-w-0 flex-1`}
            placeholder={namePlaceholder}
            value={row.name}
            onChange={(event) => update(index, { name: event.target.value })}
          />
          <div className="relative w-28">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted">₹</span>
            <input
              className={`${inputClass} w-full pl-6`}
              type="number"
              min={0}
              step="0.01"
              aria-label={priceLabel}
              value={row.price}
              onChange={(event) => update(index, { price: event.target.value })}
            />
          </div>
          {defaultHint && index === 0 ? (
            <span className="w-14 text-center text-[10px] font-semibold uppercase text-emerald-700">Default</span>
          ) : defaultHint ? (
            <span className="w-14" />
          ) : null}
          <button
            type="button"
            aria-label="Remove row"
            onClick={() => onChange(rows.filter((_, i) => i !== index))}
            className="rounded p-2 text-muted hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      ))}
      <Button variant="secondary" size="sm" className="self-start" onClick={() => onChange([...rows, { name: "", price: "0" }])}>
        <Plus className="size-3.5" />
        {addLabel}
      </Button>
    </div>
  );
}
