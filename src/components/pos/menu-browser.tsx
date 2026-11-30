"use client";

import clsx from "clsx";
import { Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { formatRupees } from "@/lib/format";
import type { Category, MenuItem } from "@/lib/types";
import { EmptyState, VegMark } from "../ui";

type Props = {
  categories: Category[];
  items: MenuItem[];
  disabled: boolean;
  onPick: (item: MenuItem) => void;
};

export function MenuBrowser({ categories, items, disabled, onPick }: Props) {
  const [categoryId, setCategoryId] = useState<number | "all">("all");
  const [query, setQuery] = useState("");

  const counts = useMemo(() => {
    const map = new Map<number, number>();
    for (const item of items) map.set(item.categoryId, (map.get(item.categoryId) ?? 0) + 1);
    return map;
  }, [items]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      return items.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.shortCode.toLowerCase() === q ||
          item.shortCode.toLowerCase().startsWith(q) ||
          item.aliases.some((alias) => alias.toLowerCase().includes(q)),
      );
    }
    return categoryId === "all" ? items : items.filter((item) => item.categoryId === categoryId);
  }, [items, categoryId, query]);

  const categoryButton = (id: number | "all", label: string, count: number) => (
    <button
      key={id}
      type="button"
      onClick={() => {
        setCategoryId(id);
        setQuery("");
      }}
      className={clsx(
        "flex shrink-0 items-center justify-between gap-2 border-b border-line px-3 py-2.5 text-left text-[13px] font-medium transition lg:w-full",
        categoryId === id && !query ? "bg-brand text-white" : "bg-white text-ink hover:bg-brand-soft",
      )}
    >
      <span className="truncate">{label}</span>
      <span className={clsx("tabular text-[11px]", categoryId === id && !query ? "text-white/80" : "text-muted")}>{count}</span>
    </button>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <aside className="flex shrink-0 overflow-x-auto border-r border-line bg-white lg:w-44 lg:flex-col lg:overflow-y-auto">
        {categoryButton("all", "All Items", items.length)}
        {categories.map((category) => categoryButton(category.id, category.name, counts.get(category.id) ?? 0))}
      </aside>
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="border-b border-line bg-white p-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search item by name or short code (e.g. PBM)"
              className="h-9 w-full rounded-md border border-line bg-canvas pl-9 pr-9 text-sm outline-none focus:border-brand focus:bg-white"
            />
            {query && (
              <button type="button" aria-label="Clear search" onClick={() => setQuery("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:bg-gray-100">
                <X className="size-4" />
              </button>
            )}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {visible.length === 0 ? (
            <EmptyState title="No items found" hint={query ? `Nothing matches "${query}"` : "This category has no dishes yet"} />
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
              {visible.map((item) => {
                const soldOut = !item.available;
                const prices = item.variants.length ? item.variants.map((variant) => variant.price) : [item.price];
                const minPrice = Math.min(...prices);
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={soldOut || disabled}
                    onClick={() => onPick(item)}
                    title={disabled ? "Select a table first" : soldOut ? "Sold out" : item.name}
                    className={clsx(
                      "relative flex min-h-[74px] flex-col justify-between overflow-hidden rounded-md border border-line bg-white py-2 pl-3.5 pr-2 text-left shadow-[0_1px_0_rgba(0,0,0,0.03)] transition",
                      soldOut ? "cursor-not-allowed opacity-50" : disabled ? "cursor-not-allowed" : "hover:border-brand hover:shadow-md active:scale-[0.98]",
                    )}
                  >
                    <span className={clsx("absolute inset-y-0 left-0 w-1", item.isVeg ? "bg-veg" : "bg-nonveg")} />
                    <span className="flex items-start gap-1.5">
                      <VegMark veg={item.isVeg} className="mt-0.5" />
                      <span className="line-clamp-2 text-[13px] font-medium leading-snug">{item.name}</span>
                    </span>
                    <span className="mt-1 flex items-end justify-between gap-1">
                      <span className="tabular text-[13px] font-semibold text-slate">
                        {item.variants.length > 1 ? `from ${formatRupees(minPrice)}` : formatRupees(minPrice)}
                      </span>
                      {soldOut ? (
                        <span className="rounded bg-gray-200 px-1 text-[10px] font-semibold uppercase text-slate">Sold out</span>
                      ) : (
                        item.shortCode && <span className="text-[10px] font-medium uppercase text-muted">{item.shortCode}</span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
