"use client";

import clsx from "clsx";
import { ChefHat, Mic, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import { useLive } from "@/components/providers";
import { ErrorState, Spinner } from "@/components/ui";
import { TABLE_STATE_STYLE } from "@/components/waiter/state";
import { elapsed, formatRupees } from "@/lib/format";
import type { Health, Settings, TableOverview } from "@/lib/types";
import { micSupported, warmMic } from "@/voice/mic";

export default function WaiterTables() {
  const router = useRouter();
  const { connected } = useLive();
  const { data: tables, error, mutate, isLoading } = useSWR<TableOverview[]>("/api/tables");
  const { data: health } = useSWR<Health>("/api/health");
  const { data: settings } = useSWR<Settings>("/api/settings");
  const [section, setSection] = useState("All");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const sections = useMemo(() => ["All", ...new Set((tables ?? []).map((table) => table.section))], [tables]);
  const visible = (tables ?? []).filter((table) => section === "All" || table.section === section);
  const busy = (tables ?? []).filter((table) => table.state !== "available").length;

  const open = (table: TableOverview) => {
    if (health?.providers.stt.ready && micSupported()) warmMic().catch(() => undefined);
    router.push(`/waiter/table/${table.id}`);
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 bg-brand px-4 pb-3 pt-4 text-white">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-white/75">{settings?.restaurantName ?? "OrderIt"}</p>
            <h1 className="text-xl font-bold">Select a table</h1>
          </div>
          <div className="flex items-center gap-2 text-[11px]">
            <span className={clsx("flex items-center gap-1 rounded-full px-2 py-1 font-semibold", health?.providers.stt.ready ? "bg-white/15" : "bg-amber-300 text-amber-950")}>
              <Mic className="size-3.5" />
              {health ? (health.providers.stt.ready ? "Voice on" : "Key not set") : "…"}
            </span>
            <span className={clsx("size-2.5 rounded-full", connected ? "bg-emerald-300" : "animate-pulse bg-amber-300")} title={connected ? "Live" : "Reconnecting"} />
          </div>
        </div>
        <p className="mt-1 text-xs text-white/80">
          {busy} of {tables?.length ?? 0} tables occupied
        </p>
        <div className="-mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1">
          {sections.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setSection(name)}
              className={clsx("shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold", section === name ? "bg-white text-brand" : "bg-white/15 text-white")}
            >
              {name}
            </button>
          ))}
        </div>
      </header>

      {error && <ErrorState error={error} retry={() => mutate()} />}
      {isLoading && !tables && <Spinner label="Loading tables" />}

      <div className="grid grid-cols-3 gap-3 p-4">
        {visible.map((table) => {
          const style = TABLE_STATE_STYLE[table.state];
          return (
            <button
              key={table.id}
              type="button"
              onClick={() => open(table)}
              className={clsx("relative flex aspect-square flex-col items-center justify-center rounded-2xl border-2 p-2 text-center transition active:scale-95", style.card)}
            >
              {table.order && table.order.readyKots > 0 && (
                <span className="absolute right-1.5 top-1.5 flex items-center gap-0.5 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  <ChefHat className="size-3" />
                  Ready
                </span>
              )}
              <span className="text-[10px] font-semibold uppercase tracking-wide opacity-70">Table</span>
              <span className="text-3xl font-bold leading-none">{table.name}</span>
              {table.state === "available" ? (
                <span className="mt-1.5 text-[11px] font-medium opacity-70">{table.seats} seats</span>
              ) : (
                <>
                  <span className="tabular mt-1.5 text-[12px] font-semibold">{formatRupees(table.order?.total ?? 0)}</span>
                  <span className="text-[10px] opacity-75">
                    {table.order?.itemCount ?? 0} items · {elapsed(table.order?.createdAt ?? now, now)}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>

      <footer className="mt-auto flex flex-wrap items-center justify-center gap-3 border-t border-line px-4 py-3 text-[11px] text-slate">
        {Object.entries(TABLE_STATE_STYLE).map(([key, style]) => (
          <span key={key} className="flex items-center gap-1">
            <span className={clsx("size-2.5 rounded-full", style.dot)} />
            {style.label}
          </span>
        ))}
        <button type="button" onClick={() => mutate()} className="flex items-center gap-1 text-brand" aria-label="Refresh tables">
          <RefreshCw className="size-3.5" /> Refresh
        </button>
      </footer>
    </div>
  );
}
