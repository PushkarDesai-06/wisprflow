"use client";

import clsx from "clsx";
import { Minus, Plus, Search, Trash2, X } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import useSWR from "swr";
import type { OrderAction } from "@/core/actions";
import { Button, VegMark } from "@/components/ui";
import { formatRupees, lineLabel } from "@/lib/format";
import type { Category, MenuItem, OrderDetail } from "@/lib/types";

export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" onMouseDown={onClose}>
      <div className="animate-pop flex max-h-[88dvh] w-full max-w-md flex-col rounded-t-2xl bg-white" onMouseDown={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between px-4 pb-2 pt-3">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-full p-2 text-muted hover:bg-gray-100" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">{children}</div>
        {footer && <div className="border-t border-line p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  );
}

function Stepper({ value, onChange, min = 1 }: { value: number; onChange: (value: number) => void; min?: number }) {
  return (
    <div className="flex items-center rounded-full border border-line">
      <button type="button" className="p-2.5 text-brand disabled:opacity-30" disabled={value <= min} onClick={() => onChange(value - 1)} aria-label="Decrease">
        <Minus className="size-4" />
      </button>
      <span className="tabular w-8 text-center font-semibold">{value}</span>
      <button type="button" className="p-2.5 text-brand" disabled={value >= 99} onClick={() => onChange(value + 1)} aria-label="Increase">
        <Plus className="size-4" />
      </button>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx("rounded-full border px-3 py-1.5 text-sm font-medium", active ? "border-brand bg-brand-soft text-brand" : "border-line text-slate")}
    >
      {children}
    </button>
  );
}

function ItemOptions({ item, onAdd }: { item: MenuItem; onAdd: (action: OrderAction) => void }) {
  const [variantId, setVariantId] = useState<string | null>(item.variants[0]?.id ?? null);
  const [customisations, setCustomisations] = useState<string[]>([]);
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const base = item.variants.find((variant) => variant.id === variantId)?.price ?? item.price;
  const extras = customisations.reduce((sum, id) => sum + (item.customisations.find((c) => c.id === id)?.price ?? 0), 0);
  return (
    <div className="mt-2 space-y-3 rounded-xl bg-gray-50 p-3">
      {item.variants.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {item.variants.map((variant) => (
            <Chip key={variant.id} active={variant.id === variantId} onClick={() => setVariantId(variant.id)}>
              {variant.name} · {formatRupees(variant.price)}
            </Chip>
          ))}
        </div>
      )}
      {item.customisations.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {item.customisations.map((custom) => (
            <Chip
              key={custom.id}
              active={customisations.includes(custom.id)}
              onClick={() => setCustomisations((current) => (current.includes(custom.id) ? current.filter((id) => id !== custom.id) : [...current, custom.id]))}
            >
              {custom.name}
              {custom.price > 0 && ` +${formatRupees(custom.price)}`}
            </Chip>
          ))}
        </div>
      )}
      <input
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="Cooking instruction (optional)"
        className="h-10 w-full rounded-lg border border-line bg-white px-3 text-sm outline-none focus:border-brand"
      />
      <div className="flex items-center justify-between">
        <Stepper value={qty} onChange={setQty} />
        <Button onClick={() => onAdd({ type: "add", itemId: item.id, variantId, qty, customisations, note: note.trim() || undefined })}>
          Add · {formatRupees((base + extras) * qty)}
        </Button>
      </div>
    </div>
  );
}

export function ManualAddSheet({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (action: OrderAction, label: string) => void }) {
  const { data } = useSWR<{ categories: Category[]; items: MenuItem[] }>(open ? "/api/menu" : null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  const items = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (data?.items ?? []).filter((item) => {
      if (category && item.categoryId !== category && !needle) return false;
      if (!needle) return true;
      return [item.name, item.shortCode, ...item.aliases].some((name) => name.toLowerCase().includes(needle));
    });
  }, [data, query, category]);

  return (
    <Sheet open={open} onClose={onClose} title="Add from menu">
      <div className="sticky top-0 z-10 -mx-4 space-y-2 bg-white px-4 pb-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search dish, code or alias"
            className="h-11 w-full rounded-xl border border-line pl-9 pr-3 text-sm outline-none focus:border-brand"
          />
        </div>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          <Chip active={category === null} onClick={() => setCategory(null)}>
            All
          </Chip>
          {data?.categories.map((cat) => (
            <Chip key={cat.id} active={category === cat.id} onClick={() => setCategory(cat.id)}>
              {cat.name}
            </Chip>
          ))}
        </div>
      </div>
      <ul className="divide-y divide-line">
        {items.map((item) => {
          const hasOptions = item.variants.length > 0 || item.customisations.length > 0;
          return (
            <li key={item.id} className="py-2.5">
              <div className="flex items-center gap-3">
                <VegMark veg={item.isVeg} />
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  disabled={!item.available}
                  onClick={() => setExpanded(expanded === item.id ? null : item.id)}
                >
                  <p className={clsx("truncate text-[15px] font-medium", !item.available && "text-muted line-through")}>{item.name}</p>
                  <p className="text-xs text-muted">
                    {item.available ? formatRupees(item.variants[0]?.price ?? item.price) : "Sold out"}
                    {item.variants.length > 0 && ` · ${item.variants.map((variant) => variant.name).join(" / ")}`}
                  </p>
                </button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!item.available}
                  aria-label={`Add ${item.name}`}
                  onClick={() => {
                    if (hasOptions) setExpanded(expanded === item.id ? null : item.id);
                    else onAdd({ type: "add", itemId: item.id, qty: 1 }, item.name);
                  }}
                >
                  <Plus className="size-4" /> Add
                </Button>
              </div>
              {expanded === item.id && item.available && (
                <ItemOptions
                  item={item}
                  onAdd={(action) => {
                    onAdd(action, item.name);
                    setExpanded(null);
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

type Line = OrderDetail["lines"][number];

export function LineEditSheet({
  line,
  item,
  onClose,
  onSave,
}: {
  line: Line | null;
  item: MenuItem | undefined;
  onClose: () => void;
  onSave: (actions: OrderAction[]) => void;
}) {
  return (
    <Sheet open={Boolean(line)} onClose={onClose} title={line ? lineLabel(line) : ""}>
      {line && <LineEditor key={line.id} line={line} item={item} onSave={onSave} />}
    </Sheet>
  );
}

function LineEditor({ line, item, onSave }: { line: Line; item: MenuItem | undefined; onSave: (actions: OrderAction[]) => void }) {
  const [qty, setQty] = useState(line.qty);
  const [variantId, setVariantId] = useState(line.variantId);
  const [customisations, setCustomisations] = useState<string[]>(line.customisations);
  const [note, setNote] = useState(line.note);

  const save = () => {
    const actions: OrderAction[] = [];
    if (variantId && variantId !== line.variantId) actions.push({ type: "set_variant", lineId: line.id, variantId });
    const add = customisations.filter((id) => !line.customisations.includes(id));
    const remove = line.customisations.filter((id) => !customisations.includes(id));
    if (add.length || remove.length) actions.push({ type: "customise", lineId: line.id, add, remove });
    if (note.trim() !== line.note) actions.push({ type: "set_note", lineId: line.id, note: note.trim() });
    if (qty !== line.qty) actions.push({ type: "set_quantity", lineId: line.id, qty });
    onSave(actions);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-slate">Quantity</span>
        <Stepper value={qty} onChange={setQty} />
      </div>
      {line.sentQty > 0 && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {line.sentQty} already sent to the kitchen. Reducing or changing it creates a void ticket on the next send.
        </p>
      )}
      {item && item.variants.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-medium text-slate">Variant</p>
          <div className="flex flex-wrap gap-2">
            {item.variants.map((variant) => (
              <Chip key={variant.id} active={variant.id === variantId} onClick={() => setVariantId(variant.id)}>
                {variant.name} · {formatRupees(variant.price)}
              </Chip>
            ))}
          </div>
        </div>
      )}
      {item && item.customisations.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-medium text-slate">Customisations</p>
          <div className="flex flex-wrap gap-2">
            {item.customisations.map((custom) => (
              <Chip
                key={custom.id}
                active={customisations.includes(custom.id)}
                onClick={() => setCustomisations((current) => (current.includes(custom.id) ? current.filter((id) => id !== custom.id) : [...current, custom.id]))}
              >
                {custom.name}
              </Chip>
            ))}
          </div>
        </div>
      )}
      <div>
        <p className="mb-2 text-sm font-medium text-slate">Cooking instruction</p>
        <input
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="e.g. serve with extra onions on the side"
          className="h-11 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-brand"
        />
      </div>
      <div className="flex gap-2 pt-1">
        <Button variant="secondary" className="flex-1 text-red-600" size="lg" onClick={() => onSave([{ type: "remove", lineId: line.id }])}>
          <Trash2 className="size-4" /> Remove
        </Button>
        <Button className="flex-[2]" size="lg" onClick={save}>
          Save changes
        </Button>
      </div>
    </div>
  );
}

export function ReviewSheet({
  open,
  detail,
  onClose,
  onSend,
  sending,
  customName,
}: {
  open: boolean;
  detail: OrderDetail | undefined;
  onClose: () => void;
  onSend: () => void;
  sending: boolean;
  customName: (id: string) => string;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Review order · Table ${detail?.table?.name ?? ""}`}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" size="lg" className="flex-1" onClick={onClose}>
            Keep editing
          </Button>
          <Button size="lg" className="flex-[2]" loading={sending} disabled={!detail?.pendingKitchenChanges} onClick={onSend}>
            {detail?.pendingKitchenChanges ? "Send to kitchen" : "Nothing new to send"}
          </Button>
        </div>
      }
    >
      {!detail?.lines.length ? (
        <p className="py-6 text-center text-sm text-muted">The order is empty.</p>
      ) : (
        <ul className="divide-y divide-line">
          {detail.lines.map((line) => (
            <li key={line.id} className="flex items-start gap-3 py-2.5">
              <span className="tabular w-8 text-lg font-bold">{line.qty}×</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{lineLabel(line)}</p>
                {(line.customisations.length > 0 || line.note) && (
                  <p className="text-xs text-amber-700">{[...line.customisations.map(customName), line.note].filter(Boolean).join(" · ")}</p>
                )}
                {line.unsentQty > 0 && line.sentQty > 0 && <p className="text-xs text-blue-700">+{line.unsentQty} new since last KOT</p>}
              </div>
              <span className="tabular text-sm">{formatRupees(line.unitPrice * line.qty)}</span>
            </li>
          ))}
          <li className="flex justify-between pt-3 text-base font-bold">
            <span>Total (incl. tax)</span>
            <span className="tabular">{formatRupees(detail.bill.total)}</span>
          </li>
        </ul>
      )}
    </Sheet>
  );
}
