"use client";

import clsx from "clsx";
import { Mic, Pencil, Plus, Search, Trash2, UtensilsCrossed } from "lucide-react";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { CategoryList } from "@/components/menu/category-list";
import { ItemFormModal } from "@/components/menu/item-form-modal";
import { Toggle } from "@/components/menu/toggle";
import { useToast } from "@/components/providers";
import { Badge, Button, EmptyState, ErrorState, inputClass, Spinner, VegMark } from "@/components/ui";
import { api } from "@/lib/api";
import { formatRupees } from "@/lib/format";
import type { Category, MenuItem } from "@/lib/types";

type MenuResponse = { categories: Category[]; items: MenuItem[] };
type DietFilter = "all" | "veg" | "nonveg";
type StockFilter = "all" | "available" | "soldout";

function SegmentedControl<T extends string>({ value, onChange, options }: { value: T; onChange: (next: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className="flex rounded-md border border-line bg-white p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={clsx(
            "h-8 rounded px-2.5 text-xs font-medium transition",
            value === option.value ? "bg-slate-800 text-white" : "text-slate hover:bg-gray-100",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

const rupees = (paise: number) => paise / 100;

function fullItemPayload(item: MenuItem) {
  return {
    name: item.name,
    shortCode: item.shortCode,
    categoryId: item.categoryId,
    price: rupees(item.price),
    isVeg: item.isVeg,
    available: item.available,
    description: item.description,
    aliases: item.aliases,
    variants: item.variants.map((variant) => ({ ...variant, price: rupees(variant.price) })),
    customisations: item.customisations.map((option) => ({ ...option, price: rupees(option.price) })),
  };
}

function ItemRow({ item, categoryName, onEdit }: { item: MenuItem; categoryName: string; onEdit: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const setAvailable = async (available: boolean) => {
    setBusy(true);
    try {
      await api(`/api/menu/items/${item.id}`, { method: "PATCH", body: { ...fullItemPayload(item), available } });
      toast(`${item.name} marked ${available ? "available" : "sold out"}`, "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not update", "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete ${item.name} from the menu? Past orders keep their history.`)) return;
    setBusy(true);
    try {
      await api(`/api/menu/items/${item.id}`, { method: "DELETE" });
      toast(`${item.name} deleted`, "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not delete", "error");
      setBusy(false);
    }
  };

  return (
    <tr className={clsx("border-b border-line last:border-0 hover:bg-gray-50/70", !item.available && "bg-gray-50/60")}>
      <td className="py-2.5 pr-2 pl-4">
        <div className="flex items-center gap-2">
          <VegMark veg={item.isVeg} />
          <div className="min-w-0">
            <p className={clsx("truncate font-medium", !item.available && "text-muted")}>{item.name}</p>
            {item.description && <p className="max-w-xs truncate text-xs text-muted">{item.description}</p>}
          </div>
          {!item.available && <Badge tone="red">Sold out</Badge>}
        </div>
      </td>
      <td className="px-2 font-mono text-xs text-slate">{item.shortCode || "-"}</td>
      <td className="hidden px-2 text-slate lg:table-cell">{categoryName}</td>
      <td className="tabular px-2 text-right font-medium">{formatRupees(item.price)}</td>
      <td className="hidden px-2 text-xs text-slate md:table-cell">
        {item.variants.length ? item.variants.map((variant) => `${variant.name} ${formatRupees(variant.price)}`).join(" · ") : <span className="text-muted">-</span>}
      </td>
      <td className="hidden px-2 text-center xl:table-cell">
        <span title={item.customisations.map((option) => option.name).join(", ")} className="tabular text-slate">
          {item.customisations.length}
        </span>
      </td>
      <td className="hidden px-2 text-center xl:table-cell">
        <span title={item.aliases.join(", ")} className="tabular inline-flex items-center gap-1 text-slate">
          <Mic className="size-3 text-muted" />
          {item.aliases.length}
        </span>
      </td>
      <td className="px-2">
        <Toggle checked={item.available} disabled={busy} onChange={setAvailable} label={`${item.name} available`} />
      </td>
      <td className="pr-4 pl-2">
        <div className="flex justify-end gap-1">
          <button type="button" aria-label={`Edit ${item.name}`} onClick={onEdit} className="rounded p-1.5 text-slate hover:bg-gray-100">
            <Pencil className="size-4" />
          </button>
          <button
            type="button"
            aria-label={`Delete ${item.name}`}
            disabled={busy}
            onClick={remove}
            className="rounded p-1.5 text-slate hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      </td>
    </tr>
  );
}

export default function MenuPage() {
  const { data, error, isLoading, mutate } = useSWR<MenuResponse>("/api/menu");
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [diet, setDiet] = useState<DietFilter>("all");
  const [stock, setStock] = useState<StockFilter>("all");
  const [editing, setEditing] = useState<MenuItem | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const categories = data?.categories ?? [];
  const items = data?.items ?? [];
  const categoryNames = useMemo(() => new Map(categories.map((category) => [category.id, category.name])), [categories]);
  const counts = useMemo(() => {
    const map = new Map<number, number>();
    for (const item of items) map.set(item.categoryId, (map.get(item.categoryId) ?? 0) + 1);
    return map;
  }, [items]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryId !== null && item.categoryId !== categoryId) return false;
      if (diet === "veg" && !item.isVeg) return false;
      if (diet === "nonveg" && item.isVeg) return false;
      if (stock === "available" && !item.available) return false;
      if (stock === "soldout" && item.available) return false;
      if (!needle) return true;
      return [item.name, item.shortCode, ...item.aliases].some((text) => text.toLowerCase().includes(needle));
    });
  }, [items, categoryId, diet, stock, query]);

  const soldOut = items.filter((item) => !item.available).length;

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  if (error && !data) return <ErrorState error={error} retry={() => mutate()} />;
  if (isLoading && !data) return <Spinner label="Loading menu" />;

  return (
    <div className="flex flex-1 flex-col gap-4 p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Menu</h1>
          <p className="text-sm text-muted">
            {items.length} dishes · {categories.length} categories · {soldOut} sold out. Changes apply instantly to billing, the waiter app and voice ordering.
          </p>
        </div>
        <Button onClick={openCreate} disabled={!categories.length}>
          <Plus className="size-4" />
          Add dish
        </Button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 md:flex-row">
        <CategoryList categories={categories} counts={counts} total={items.length} selected={categoryId} onSelect={setCategoryId} />

        <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-line bg-white">
          <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
            <div className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
              <input
                className={`${inputClass} w-full pl-9`}
                placeholder="Search by name, code or alias"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <SegmentedControl
              value={diet}
              onChange={setDiet}
              options={[
                { value: "all", label: "All" },
                { value: "veg", label: "Veg" },
                { value: "nonveg", label: "Non-veg" },
              ]}
            />
            <SegmentedControl
              value={stock}
              onChange={setStock}
              options={[
                { value: "all", label: "Any stock" },
                { value: "available", label: "Available" },
                { value: "soldout", label: "Sold out" },
              ]}
            />
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<UtensilsCrossed className="size-10" />}
              title={items.length ? "No dishes match these filters" : "No dishes yet"}
              hint={items.length ? "Try another search or category." : "Add your first dish to start taking orders."}
              action={
                !items.length && categories.length ? (
                  <Button size="sm" onClick={openCreate}>
                    Add dish
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line bg-gray-50 text-left text-[11px] font-semibold uppercase tracking-wide text-muted">
                    <th className="py-2 pr-2 pl-4">Dish</th>
                    <th className="px-2">Code</th>
                    <th className="hidden px-2 lg:table-cell">Category</th>
                    <th className="px-2 text-right">Price</th>
                    <th className="hidden px-2 md:table-cell">Variants</th>
                    <th className="hidden px-2 text-center xl:table-cell">Custom.</th>
                    <th className="hidden px-2 text-center xl:table-cell">Aliases</th>
                    <th className="px-2">Available</th>
                    <th className="pr-4 pl-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((item) => (
                    <ItemRow
                      key={item.id}
                      item={item}
                      categoryName={categoryNames.get(item.categoryId) ?? "-"}
                      onEdit={() => {
                        setEditing(item);
                        setFormOpen(true);
                      }}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <ItemFormModal
        open={formOpen}
        item={editing}
        categories={categories}
        defaultCategoryId={categoryId}
        onClose={() => setFormOpen(false)}
      />
    </div>
  );
}
