"use client";

import { useEffect, useState } from "react";
import { useToast } from "@/components/providers";
import { Button, Field, inputClass, Modal } from "@/components/ui";
import { api } from "@/lib/api";
import type { Category, MenuItem } from "@/lib/types";
import { type OptionRow, OptionRows } from "./option-rows";
import { TagInput } from "./tag-input";
import { Toggle } from "./toggle";

type FormState = {
  name: string;
  shortCode: string;
  categoryId: string;
  price: string;
  isVeg: boolean;
  available: boolean;
  description: string;
  aliases: string[];
  variants: OptionRow[];
  customisations: OptionRow[];
};

const toRupees = (paise: number) => String(paise / 100);

function initialState(item: MenuItem | null, categories: Category[], defaultCategoryId: number | null): FormState {
  if (item) {
    return {
      name: item.name,
      shortCode: item.shortCode,
      categoryId: String(item.categoryId),
      price: toRupees(item.price),
      isVeg: item.isVeg,
      available: item.available,
      description: item.description,
      aliases: item.aliases,
      variants: item.variants.map((variant) => ({ id: variant.id, name: variant.name, price: toRupees(variant.price) })),
      customisations: item.customisations.map((option) => ({ id: option.id, name: option.name, price: toRupees(option.price) })),
    };
  }
  return {
    name: "",
    shortCode: "",
    categoryId: String(defaultCategoryId ?? categories[0]?.id ?? ""),
    price: "",
    isVeg: true,
    available: true,
    description: "",
    aliases: [],
    variants: [],
    customisations: [],
  };
}

function parseRows(rows: OptionRow[], kind: string) {
  const errors: string[] = [];
  const parsed = rows
    .filter((row) => row.name.trim() || row.price.trim() !== "0")
    .map((row) => {
      const price = Number(row.price);
      if (!row.name.trim()) errors.push(`Every ${kind} needs a name`);
      if (!Number.isFinite(price) || price < 0) errors.push(`${kind} "${row.name}" needs a price of 0 or more`);
      return { ...(row.id ? { id: row.id } : {}), name: row.name.trim(), price };
    });
  return { parsed, errors };
}

export function ItemFormModal({
  open,
  item,
  categories,
  defaultCategoryId,
  onClose,
}: {
  open: boolean;
  item: MenuItem | null;
  categories: Category[];
  defaultCategoryId: number | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<FormState>(() => initialState(item, categories, defaultCategoryId));
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const itemId = item?.id ?? null;
  useEffect(() => {
    if (open) {
      setForm(initialState(item, categories, defaultCategoryId));
      setErrors([]);
    }
  }, [open, itemId]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async () => {
    const problems: string[] = [];
    const price = Number(form.price);
    if (form.name.trim().length < 2) problems.push("Name must be at least 2 characters");
    if (form.price.trim() === "" || !Number.isFinite(price) || price < 0) problems.push("Price must be 0 or more");
    if (!form.categoryId) problems.push("Choose a category");
    const variants = parseRows(form.variants, "variant");
    const customisations = parseRows(form.customisations, "customisation");
    problems.push(...variants.errors, ...customisations.errors);
    if (problems.length) {
      setErrors([...new Set(problems)]);
      return;
    }
    const payload = {
      name: form.name.trim(),
      shortCode: form.shortCode.trim().toUpperCase(),
      categoryId: Number(form.categoryId),
      price,
      isVeg: form.isVeg,
      available: form.available,
      description: form.description.trim(),
      aliases: form.aliases,
      variants: variants.parsed,
      customisations: customisations.parsed,
    };
    setSaving(true);
    try {
      if (item) await api(`/api/menu/items/${item.id}`, { method: "PATCH", body: payload });
      else await api("/api/menu/items", { method: "POST", body: payload });
      toast(item ? `${payload.name} updated` : `${payload.name} added to the menu`, "success");
      onClose();
    } catch (error) {
      setErrors([error instanceof Error ? error.message : "Could not save the dish"]);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={item ? `Edit ${item.name}` : "Add dish"}
      width="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={saving}>
            {item ? "Save changes" : "Add dish"}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {errors.length > 0 && (
          <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {errors.map((error) => (
              <p key={error}>{error}</p>
            ))}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
          <Field label="Dish name">
            <input className={inputClass} value={form.name} autoFocus onChange={(event) => set("name", event.target.value)} />
          </Field>
          <Field label="Short code">
            <input className={`${inputClass} uppercase`} maxLength={8} value={form.shortCode} onChange={(event) => set("shortCode", event.target.value)} />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Category">
            <select className={inputClass} value={form.categoryId} onChange={(event) => set("categoryId", event.target.value)}>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Price (₹)" hint={form.variants.length ? "Used when no variant is chosen. Variant prices apply otherwise." : undefined}>
            <input className={inputClass} type="number" min={0} step="0.01" value={form.price} onChange={(event) => set("price", event.target.value)} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-6">
          <label className="flex items-center gap-2 text-sm font-medium text-slate">
            <Toggle checked={form.isVeg} onChange={(next) => set("isVeg", next)} label="Vegetarian" />
            {form.isVeg ? "Veg" : "Non-veg"}
          </label>
          <label className="flex items-center gap-2 text-sm font-medium text-slate">
            <Toggle checked={form.available} onChange={(next) => set("available", next)} label="Available" />
            {form.available ? "Available" : "Sold out"}
          </label>
        </div>
        <Field label="Description">
          <input className={inputClass} value={form.description} maxLength={200} onChange={(event) => set("description", event.target.value)} />
        </Field>
        <Field
          label="Voice aliases"
          hint="Other names waiters say for this dish, including Hindi or Kannada spellings (e.g. panir tikka, पनीर टिक्का, ಮಸಾಲೆ ದೋಸೆ). Voice ordering matches these. Press Enter or comma to add."
        >
          <TagInput value={form.aliases} onChange={(next) => set("aliases", next)} placeholder="Type an alias and press Enter" />
        </Field>
        <section className="flex flex-col gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate">Variants</h3>
            <p className="text-xs text-muted">Sizes or styles with their own price, like Half / Full. The first variant is the default.</p>
          </div>
          <OptionRows
            rows={form.variants}
            onChange={(rows) => set("variants", rows)}
            namePlaceholder="Variant name, e.g. Half"
            priceLabel="Variant price"
            addLabel="Add variant"
            defaultHint
          />
        </section>
        <section className="flex flex-col gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate">Customisations</h3>
            <p className="text-xs text-muted">Allowed requests like Extra Spicy or No Onion, with an extra charge (0 if free).</p>
          </div>
          <OptionRows
            rows={form.customisations}
            onChange={(rows) => set("customisations", rows)}
            namePlaceholder="Customisation, e.g. Extra Spicy"
            priceLabel="Extra charge"
            addLabel="Add customisation"
          />
        </section>
        <button type="submit" className="hidden" aria-hidden />
      </form>
    </Modal>
  );
}
