"use client";

import { Check, LayoutGrid, Pencil, Plus, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { useToast } from "@/components/providers";
import { Badge, Button, inputClass, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import type { TableOverview } from "@/lib/types";
import { SectionCard } from "./section-card";

type Draft = { name: string; section: string; seats: string };

function validate(draft: Draft) {
  if (!draft.name.trim()) return "Table name is required";
  if (!draft.section.trim()) return "Section is required";
  const seats = Number(draft.seats);
  if (!Number.isInteger(seats) || seats < 1 || seats > 30) return "Seats must be between 1 and 30";
  return null;
}

const toBody = (draft: Draft) => ({ name: draft.name.trim(), section: draft.section.trim(), seats: Number(draft.seats) });

function TableRow({ table, sections }: { table: TableOverview; sections: string[] }) {
  const toast = useToast();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const busyTable = table.state !== "available";

  const save = async () => {
    if (!draft) return;
    const problem = validate(draft);
    if (problem) {
      toast(problem, "error");
      return;
    }
    setBusy(true);
    try {
      await api(`/api/tables/${table.id}`, { method: "PATCH", body: toBody(draft) });
      toast(`Table ${draft.name.trim()} saved`, "success");
      setDraft(null);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save table", "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Remove table ${table.name}?`)) return;
    setBusy(true);
    try {
      await api(`/api/tables/${table.id}`, { method: "DELETE" });
      toast(`Table ${table.name} removed`, "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not remove table", "error");
      setBusy(false);
    }
  };

  if (draft) {
    return (
      <tr className="border-b border-line last:border-0">
        <td className="py-1.5 pr-2">
          <input className={`${inputClass} h-8 w-full`} value={draft.name} maxLength={12} autoFocus onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
        </td>
        <td className="px-2">
          <input
            className={`${inputClass} h-8 w-full`}
            list="table-sections"
            value={draft.section}
            maxLength={30}
            onChange={(event) => setDraft({ ...draft, section: event.target.value })}
          />
          <datalist id="table-sections">
            {sections.map((section) => (
              <option key={section} value={section} />
            ))}
          </datalist>
        </td>
        <td className="px-2">
          <input
            className={`${inputClass} h-8 w-20`}
            type="number"
            min={1}
            max={30}
            value={draft.seats}
            onChange={(event) => setDraft({ ...draft, seats: event.target.value })}
          />
        </td>
        <td />
        <td className="pl-2">
          <div className="flex justify-end gap-1">
            <button type="button" aria-label="Save table" disabled={busy} onClick={save} className="rounded p-1.5 text-emerald-700 hover:bg-emerald-50">
              <Check className="size-4" />
            </button>
            <button type="button" aria-label="Cancel" onClick={() => setDraft(null)} className="rounded p-1.5 text-muted hover:bg-gray-100">
              <X className="size-4" />
            </button>
          </div>
        </td>
      </tr>
    );
  }

  return (
    <tr className="border-b border-line last:border-0">
      <td className="py-2 pr-2 font-medium">Table {table.name}</td>
      <td className="px-2 text-slate">{table.section}</td>
      <td className="tabular px-2 text-slate">{table.seats}</td>
      <td className="px-2">{busyTable ? <Badge tone="amber">In use</Badge> : <Badge tone="green">Free</Badge>}</td>
      <td className="pl-2">
        <div className="flex justify-end gap-1">
          <button
            type="button"
            aria-label={`Edit table ${table.name}`}
            onClick={() => setDraft({ name: table.name, section: table.section, seats: String(table.seats) })}
            className="rounded p-1.5 text-slate hover:bg-gray-100"
          >
            <Pencil className="size-4" />
          </button>
          <button
            type="button"
            aria-label={`Remove table ${table.name}`}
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

export function TablesSection() {
  const toast = useToast();
  const { data: tables, isLoading } = useSWR<TableOverview[]>("/api/tables");
  const [draft, setDraft] = useState<Draft>({ name: "", section: "", seats: "4" });
  const [adding, setAdding] = useState(false);

  const grouped = useMemo(() => {
    const map = new Map<string, TableOverview[]>();
    for (const table of tables ?? []) map.set(table.section, [...(map.get(table.section) ?? []), table]);
    return [...map.entries()];
  }, [tables]);
  const sections = grouped.map(([section]) => section);

  const add = async () => {
    const candidate = { ...draft, section: draft.section || sections[0] || "Main Hall" };
    const problem = validate(candidate);
    if (problem) {
      toast(problem, "error");
      return;
    }
    if (tables?.some((table) => table.name.toLowerCase() === candidate.name.trim().toLowerCase())) {
      toast(`Table ${candidate.name.trim()} already exists`, "error");
      return;
    }
    setAdding(true);
    try {
      await api("/api/tables", { body: toBody(candidate) });
      toast(`Table ${candidate.name.trim()} added`, "success");
      setDraft({ name: "", section: candidate.section, seats: candidate.seats });
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not add table", "error");
    } finally {
      setAdding(false);
    }
  };

  return (
    <SectionCard
      title="Tables"
      description={`${tables?.length ?? 0} tables. Tables with a running order cannot be removed.`}
      icon={<LayoutGrid className="size-4" />}
    >
      {isLoading && !tables ? (
        <Spinner label="Loading tables" />
      ) : (
        <div className="flex flex-col gap-4">
          {grouped.map(([section, list]) => (
            <div key={section}>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">
                {section} · {list.length}
              </h3>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-[11px] uppercase tracking-wide text-muted">
                    <th className="w-[30%] py-1.5 pr-2 font-medium">Name</th>
                    <th className="w-[30%] px-2 font-medium">Section</th>
                    <th className="px-2 font-medium">Seats</th>
                    <th className="px-2 font-medium">Status</th>
                    <th className="pl-2" />
                  </tr>
                </thead>
                <tbody>
                  {list.map((table) => (
                    <TableRow key={table.id} table={table} sections={sections} />
                  ))}
                </tbody>
              </table>
            </div>
          ))}
          <form
            className="flex flex-wrap items-end gap-2 rounded-md border border-dashed border-line bg-gray-50/60 p-3"
            onSubmit={(event) => {
              event.preventDefault();
              add();
            }}
          >
            <label className="flex flex-col gap-1 text-xs font-medium text-slate">
              Name
              <input className={`${inputClass} h-9 w-24`} placeholder="13" value={draft.name} maxLength={12} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
            </label>
            <label className="flex min-w-36 flex-1 flex-col gap-1 text-xs font-medium text-slate">
              Section
              <input
                className={`${inputClass} h-9`}
                list="new-table-sections"
                placeholder={sections[0] ?? "Main Hall"}
                value={draft.section}
                maxLength={30}
                onChange={(event) => setDraft({ ...draft, section: event.target.value })}
              />
              <datalist id="new-table-sections">
                {sections.map((section) => (
                  <option key={section} value={section} />
                ))}
              </datalist>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate">
              Seats
              <input
                className={`${inputClass} h-9 w-20`}
                type="number"
                min={1}
                max={30}
                value={draft.seats}
                onChange={(event) => setDraft({ ...draft, seats: event.target.value })}
              />
            </label>
            <Button type="submit" loading={adding}>
              <Plus className="size-4" />
              Add table
            </Button>
          </form>
        </div>
      )}
    </SectionCard>
  );
}
