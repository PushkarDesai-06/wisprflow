"use client";

import { LayoutGrid } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { TableCard } from "@/components/tables/table-card";
import { TableLegend } from "@/components/tables/table-state";
import { EmptyState, ErrorState, Spinner } from "@/components/ui";
import { formatRupees } from "@/lib/format";
import type { TableOverview } from "@/lib/types";

function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export default function TablesPage() {
  const router = useRouter();
  const now = useNow(30000);
  const { data: tables, error, mutate } = useSWR<TableOverview[]>("/api/tables");

  if (error) return <ErrorState error={error} retry={() => mutate()} />;
  if (!tables) return <Spinner label="Loading tables" />;
  if (!tables.length)
    return (
      <EmptyState
        icon={<LayoutGrid className="size-10" />}
        title="No tables yet"
        hint="Add tables in Settings to start taking orders."
        action={
          <Link href="/settings" className="text-sm font-semibold text-brand hover:underline">
            Go to Settings
          </Link>
        }
      />
    );

  const sections = [...new Set(tables.map((table) => table.section))];
  const count = (state: TableOverview["state"]) => tables.filter((table) => table.state === state).length;
  const runningValue = tables.reduce((sum, table) => sum + (table.state !== "available" && table.order ? table.order.total : 0), 0);
  const stats = [
    { label: "Total tables", value: tables.length },
    { label: "Available", value: count("available") },
    { label: "Running", value: count("running") },
    { label: "Running KOT", value: count("running_kot") },
    { label: "Printed", value: count("billed") },
    { label: "Running value", value: formatRupees(runningValue) },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Table View</h1>
          <p className="text-sm text-muted">Tap a table to open its order. Updates live from the waiter app and kitchen.</p>
        </div>
        <TableLegend />
      </div>
      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-lg border border-line bg-white px-3 py-2">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted">{stat.label}</p>
            <p className="tabular text-lg font-bold">{stat.value}</p>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-5">
        {sections.map((section) => (
          <section key={section}>
            <h2 className="mb-2 border-b border-line pb-1 text-sm font-semibold uppercase tracking-wide text-slate">{section}</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8">
              {tables
                .filter((table) => table.section === section)
                .map((table) => (
                  <TableCard key={table.id} table={table} now={now} onOpen={() => router.push(`/pos?table=${table.id}`)} />
                ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
