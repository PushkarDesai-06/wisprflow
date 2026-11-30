"use client";

import { Percent, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Field, inputClass } from "@/components/ui";
import type { Settings } from "@/lib/types";
import { SectionCard } from "./section-card";
import { useSaveSettings } from "./use-save";

type TaxRow = { name: string; rate: string };

const toRows = (settings: Settings): TaxRow[] => settings.taxes.map((tax) => ({ name: tax.name, rate: String(tax.rate) }));

export function TaxSection({ settings }: { settings: Settings }) {
  const [rows, setRows] = useState<TaxRow[]>(() => toRows(settings));
  const [service, setService] = useState(String(settings.serviceChargeRate));
  const { save, saving } = useSaveSettings();
  const serverKey = JSON.stringify([settings.taxes, settings.serviceChargeRate]);

  useEffect(() => {
    setRows(toRows(settings));
    setService(String(settings.serviceChargeRate));
  }, [serverKey]);

  const problems: string[] = [];
  for (const row of rows) {
    const rate = Number(row.rate);
    if (!row.name.trim()) problems.push("Every tax needs a name");
    if (row.rate.trim() === "" || !Number.isFinite(rate) || rate < 0 || rate > 30) problems.push("Tax rates must be between 0 and 30%");
  }
  const serviceRate = Number(service);
  if (service.trim() === "" || !Number.isFinite(serviceRate) || serviceRate < 0 || serviceRate > 20) problems.push("Service charge must be between 0 and 20%");
  const totalRate = rows.reduce((sum, row) => sum + (Number(row.rate) || 0), 0);

  const update = (index: number, patch: Partial<TaxRow>) => setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  return (
    <SectionCard
      title="Taxes & charges"
      description="Applied on the bill after discount. GST for restaurants is usually CGST 2.5% + SGST 2.5%."
      icon={<Percent className="size-4" />}
      footer={
        <>
          {problems.length > 0 && <p className="mr-auto text-xs text-red-700">{problems[0]}</p>}
          <Button
            disabled={problems.length > 0}
            loading={saving}
            onClick={() =>
              save(
                { taxes: rows.map((row) => ({ name: row.name.trim(), rate: Number(row.rate) })), serviceChargeRate: serviceRate },
                "Tax settings saved",
              )
            }
          >
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        {rows.length === 0 && <p className="text-sm text-muted">No taxes. Bills will be tax free.</p>}
        {rows.map((row, index) => (
          <div key={index} className="flex items-center gap-2">
            <input
              className={`${inputClass} min-w-0 flex-1`}
              placeholder="Tax name, e.g. CGST"
              value={row.name}
              maxLength={20}
              onChange={(event) => update(index, { name: event.target.value })}
            />
            <div className="relative w-28">
              <input
                className={`${inputClass} w-full pr-7`}
                type="number"
                min={0}
                max={30}
                step="0.1"
                aria-label={`${row.name || "Tax"} rate`}
                value={row.rate}
                onChange={(event) => update(index, { rate: event.target.value })}
              />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted">%</span>
            </div>
            <button
              type="button"
              aria-label="Remove tax"
              onClick={() => setRows((current) => current.filter((_, i) => i !== index))}
              className="rounded p-2 text-muted hover:bg-red-50 hover:text-red-600"
            >
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          disabled={rows.length >= 4}
          onClick={() => setRows((current) => [...current, { name: "", rate: "0" }])}
        >
          <Plus className="size-3.5" />
          Add tax
        </Button>
        <div className="mt-2 grid gap-3 border-t border-line pt-3 sm:grid-cols-2">
          <Field label="Service charge (%)">
            <input className={inputClass} type="number" min={0} max={20} step="0.5" value={service} onChange={(event) => setService(event.target.value)} />
          </Field>
          <div className="flex flex-col justify-end text-sm text-slate">
            Total tax: <span className="tabular text-lg font-semibold text-ink">{totalRate.toFixed(2).replace(/\.00$/, "")}%</span>
          </div>
        </div>
      </div>
    </SectionCard>
  );
}
