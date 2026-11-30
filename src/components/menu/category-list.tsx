"use client";

import clsx from "clsx";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { useToast } from "@/components/providers";
import { inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import type { Category } from "@/lib/types";

function CategoryRow({
  category,
  count,
  active,
  onSelect,
}: {
  category: Category;
  count: number;
  active: boolean;
  onSelect: () => void;
}) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const [busy, setBusy] = useState(false);

  const rename = async () => {
    if (name.trim() === category.name) {
      setEditing(false);
      return;
    }
    setBusy(true);
    try {
      await api(`/api/menu/categories/${category.id}`, { method: "PATCH", body: { name: name.trim() } });
      toast("Category renamed", "success");
      setEditing(false);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not rename", "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete the category "${category.name}"?`)) return;
    setBusy(true);
    try {
      await api(`/api/menu/categories/${category.id}`, { method: "DELETE" });
      toast("Category deleted", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not delete", "error");
    } finally {
      setBusy(false);
    }
  };

  if (editing) {
    return (
      <li className="flex items-center gap-1 px-2 py-1.5">
        <input
          className={`${inputClass} h-8 min-w-0 flex-1`}
          value={name}
          autoFocus
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") rename();
            if (event.key === "Escape") setEditing(false);
          }}
        />
        <button type="button" aria-label="Save name" disabled={busy} onClick={rename} className="rounded p-1.5 text-emerald-700 hover:bg-emerald-50">
          <Check className="size-4" />
        </button>
        <button type="button" aria-label="Cancel" onClick={() => setEditing(false)} className="rounded p-1.5 text-muted hover:bg-gray-100">
          <X className="size-4" />
        </button>
      </li>
    );
  }

  return (
    <li className="group">
      <div
        className={clsx(
          "flex items-center border-l-4 pr-1 transition",
          active ? "border-brand bg-brand text-white" : "border-transparent text-ink hover:bg-gray-50",
        )}
      >
        <button type="button" onClick={onSelect} className="flex min-w-0 flex-1 items-center justify-between gap-2 py-2.5 pl-3 text-left text-sm font-medium">
          <span className="truncate">{category.name}</span>
          <span className={clsx("tabular rounded-full px-2 text-xs", active ? "bg-white/20" : "bg-gray-100 text-slate")}>{count}</span>
        </button>
        <span className={clsx("flex opacity-0 transition group-hover:opacity-100 focus-within:opacity-100", active && "opacity-100")}>
          <button
            type="button"
            aria-label={`Rename ${category.name}`}
            onClick={() => {
              setName(category.name);
              setEditing(true);
            }}
            className={clsx("rounded p-1.5", active ? "hover:bg-white/15" : "text-muted hover:bg-gray-100")}
          >
            <Pencil className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label={`Delete ${category.name}`}
            disabled={busy}
            onClick={remove}
            className={clsx("rounded p-1.5", active ? "hover:bg-white/15" : "text-muted hover:bg-red-50 hover:text-red-600")}
          >
            <Trash2 className="size-3.5" />
          </button>
        </span>
      </div>
    </li>
  );
}

export function CategoryList({
  categories,
  counts,
  total,
  selected,
  onSelect,
}: {
  categories: Category[];
  counts: Map<number, number>;
  total: number;
  selected: number | null;
  onSelect: (id: number | null) => void;
}) {
  const toast = useToast();
  const [adding, setAdding] = useState("");
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (adding.trim().length < 2) {
      toast("Category name needs at least 2 characters", "error");
      return;
    }
    setBusy(true);
    try {
      const category = await api<Category>("/api/menu/categories", { body: { name: adding.trim() } });
      setAdding("");
      onSelect(category.id);
      toast(`${category.name} added`, "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not add category", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="flex w-full flex-col overflow-hidden rounded-lg border border-line bg-white md:w-64 md:shrink-0">
      <div className="border-b border-line px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted">Categories</div>
      <ul className="flex-1 overflow-y-auto py-1">
        <li>
          <button
            type="button"
            onClick={() => onSelect(null)}
            className={clsx(
              "flex w-full items-center justify-between border-l-4 py-2.5 pr-3 pl-3 text-left text-sm font-medium",
              selected === null ? "border-brand bg-brand text-white" : "border-transparent hover:bg-gray-50",
            )}
          >
            All dishes
            <span className={clsx("tabular rounded-full px-2 text-xs", selected === null ? "bg-white/20" : "bg-gray-100 text-slate")}>{total}</span>
          </button>
        </li>
        {categories.map((category) => (
          <CategoryRow
            key={category.id}
            category={category}
            count={counts.get(category.id) ?? 0}
            active={selected === category.id}
            onSelect={() => onSelect(category.id)}
          />
        ))}
      </ul>
      <form
        className="flex gap-1.5 border-t border-line p-2"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <input className={`${inputClass} h-9 min-w-0 flex-1`} placeholder="New category" value={adding} onChange={(event) => setAdding(event.target.value)} />
        <button
          type="submit"
          disabled={busy}
          aria-label="Add category"
          className="flex size-9 items-center justify-center rounded-md bg-brand text-white hover:bg-brand-dark disabled:opacity-50"
        >
          <Plus className="size-4" />
        </button>
      </form>
    </aside>
  );
}
