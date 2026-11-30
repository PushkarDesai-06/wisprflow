"use client";

import clsx from "clsx";
import { Minus, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import type { OrderAction } from "@/core/actions";
import { formatRupees } from "@/lib/format";
import type { MenuItem } from "@/lib/types";
import { Button, inputClass, Modal, VegMark } from "../ui";

export type EditableLine = {
  id: number;
  variantId: string | null;
  customisations: string[];
  note: string;
  qty: number;
};

type Props = {
  item: MenuItem | null;
  line?: EditableLine | null;
  onClose: () => void;
  onSubmit: (actions: OrderAction[]) => Promise<void> | void;
};

export function ItemOptionsModal({ item, line, onClose, onSubmit }: Props) {
  const [variantId, setVariantId] = useState<string | null>(null);
  const [customisations, setCustomisations] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [qty, setQty] = useState(1);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!item) return;
    setVariantId(line ? line.variantId : (item.variants[0]?.id ?? null));
    setCustomisations(line ? [...line.customisations] : []);
    setNote(line?.note ?? "");
    setQty(1);
  }, [item, line]);

  if (!item) return null;

  const variant = item.variants.find((candidate) => candidate.id === variantId);
  const extras = customisations.reduce((sum, id) => sum + (item.customisations.find((c) => c.id === id)?.price ?? 0), 0);
  const unitPrice = (variant?.price ?? item.price) + extras;

  const toggle = (id: string) =>
    setCustomisations((current) => {
      if (current.includes(id)) return current.filter((existing) => existing !== id);
      const opposite: Record<string, string> = { less_spicy: "extra_spicy", extra_spicy: "less_spicy" };
      return [...current.filter((existing) => existing !== opposite[id]), id];
    });

  const buildActions = (): OrderAction[] => {
    if (!line) return [{ type: "add", itemId: item.id, variantId, qty, customisations, note: note.trim() || undefined }];
    const actions: OrderAction[] = [];
    if (variantId && variantId !== line.variantId) actions.push({ type: "set_variant", lineId: line.id, variantId });
    const add = customisations.filter((id) => !line.customisations.includes(id));
    const remove = line.customisations.filter((id) => !customisations.includes(id));
    if (add.length || remove.length) actions.push({ type: "customise", lineId: line.id, add, remove });
    if (note.trim() !== line.note) actions.push({ type: "set_note", lineId: line.id, note: note.trim() });
    return actions;
  };

  const submit = async () => {
    const actions = buildActions();
    if (!actions.length) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      await onSubmit(actions);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          <VegMark veg={item.isVeg} />
          {line ? `Edit ${item.name}` : item.name}
        </span>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={saving}>
            {line ? "Save changes" : `Add · ${formatRupees(unitPrice * qty)}`}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {item.variants.length > 0 && (
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Variant</h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {item.variants.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setVariantId(option.id)}
                  className={clsx(
                    "flex flex-col items-start rounded-md border px-3 py-2 text-left text-sm transition",
                    option.id === variantId ? "border-brand bg-brand-soft text-brand" : "border-line hover:border-gray-400",
                  )}
                >
                  <span className="font-medium">{option.name}</span>
                  <span className="tabular text-xs">{formatRupees(option.price)}</span>
                </button>
              ))}
            </div>
          </section>
        )}
        {item.customisations.length > 0 && (
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Customisations</h3>
            <div className="flex flex-wrap gap-2">
              {item.customisations.map((option) => {
                const active = customisations.includes(option.id);
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => toggle(option.id)}
                    className={clsx(
                      "rounded-full border px-3 py-1.5 text-xs font-medium transition",
                      active ? "border-brand bg-brand text-white" : "border-line bg-white text-slate hover:border-gray-400",
                    )}
                  >
                    {option.name}
                    {option.price > 0 && <span className="ml-1 opacity-80">+{formatRupees(option.price)}</span>}
                  </button>
                );
              })}
            </div>
          </section>
        )}
        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Cooking instruction</h3>
          <input
            className={clsx(inputClass, "w-full")}
            placeholder="e.g. serve with less gravy"
            value={note}
            maxLength={200}
            onChange={(event) => setNote(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && submit()}
          />
        </section>
        {!line && (
          <section className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Quantity</h3>
            <div className="flex items-center gap-3">
              <button type="button" aria-label="Decrease" onClick={() => setQty((value) => Math.max(1, value - 1))} className="flex size-9 items-center justify-center rounded-md border border-line">
                <Minus className="size-4" />
              </button>
              <span className="tabular w-6 text-center text-lg font-semibold">{qty}</span>
              <button type="button" aria-label="Increase" onClick={() => setQty((value) => Math.min(99, value + 1))} className="flex size-9 items-center justify-center rounded-md border border-line">
                <Plus className="size-4" />
              </button>
            </div>
          </section>
        )}
      </div>
    </Modal>
  );
}
