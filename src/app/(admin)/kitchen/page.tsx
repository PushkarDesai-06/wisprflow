"use client";

import clsx from "clsx";
import { BellOff, BellRing, ChefHat } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { TicketCard } from "@/components/kitchen/ticket-card";
import { useLive, useLiveEvent } from "@/components/providers";
import { ErrorState, Spinner } from "@/components/ui";
import type { KitchenTicket } from "@/lib/types";

type Filter = "all" | "new" | "preparing" | "ready" | "void";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "new", label: "New" },
  { key: "preparing", label: "Preparing" },
  { key: "ready", label: "Ready" },
  { key: "void", label: "Void" },
];

function beep() {
  try {
    const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const context = new Context();
    const tone = (frequency: number, start: number) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, context.currentTime + start);
      gain.gain.exponentialRampToValueAtTime(0.3, context.currentTime + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + start + 0.18);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(context.currentTime + start);
      oscillator.stop(context.currentTime + start + 0.2);
    };
    tone(880, 0);
    tone(1320, 0.2);
    setTimeout(() => context.close(), 800);
  } catch {
    // audio not available
  }
}

function matches(ticket: KitchenTicket, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "void") return ticket.type === "void";
  return ticket.type !== "void" && ticket.status === filter;
}

export default function KitchenPage() {
  const [showDone, setShowDone] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [sound, setSound] = useState(true);
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const { connected } = useLive();
  const { data, error, isLoading, mutate } = useSWR<KitchenTicket[]>(showDone ? "/api/kitchen?done=1" : "/api/kitchen", {
    refreshInterval: 30000,
  });

  useLiveEvent((event) => {
    if (event.type !== "kot.created") return;
    const ids = (event.kotIds as number[]) ?? [];
    setFresh((current) => new Set([...current, ...ids]));
    setTimeout(() => setFresh((current) => new Set([...current].filter((id) => !ids.includes(id)))), 4000);
    if (soundRef.current) beep();
  });

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("kds-sound");
      if (stored !== null) setSound(stored === "1");
    } catch {
      // storage unavailable
    }
  }, []);

  const toggleSound = () => {
    setSound((current) => {
      try {
        window.localStorage.setItem("kds-sound", current ? "0" : "1");
      } catch {
        // storage unavailable
      }
      return !current;
    });
  };

  const tickets = data ?? [];
  const counts = useMemo(
    () => ({
      new: tickets.filter((ticket) => ticket.type !== "void" && ticket.status === "new").length,
      preparing: tickets.filter((ticket) => ticket.type !== "void" && ticket.status === "preparing").length,
      ready: tickets.filter((ticket) => ticket.type !== "void" && ticket.status === "ready").length,
      void: tickets.filter((ticket) => ticket.type === "void" && ticket.status !== "served").length,
    }),
    [tickets],
  );
  const visible = tickets.filter((ticket) => matches(ticket, filter)).sort((a, b) => a.createdAt - b.createdAt);

  return (
    <div className="flex min-h-[calc(100vh-3rem)] flex-1 flex-col bg-slate-900 text-white">
      <div className="sticky top-12 z-30 flex flex-wrap items-center gap-3 border-b border-white/10 bg-slate-900/95 px-4 py-2.5 backdrop-blur">
        <h1 className="flex items-center gap-2 text-lg font-semibold">
          <ChefHat className="size-5 text-amber-400" /> Kitchen Display
        </h1>
        <div className="flex items-center gap-2 text-xs font-semibold">
          <Count label="New" value={counts.new} className="bg-blue-600" />
          <Count label="Preparing" value={counts.preparing} className="bg-amber-500 text-amber-950" />
          <Count label="Ready" value={counts.ready} className="bg-emerald-600" />
          {counts.void > 0 && <Count label="Void" value={counts.void} className="bg-red-600" />}
        </div>
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          <div className="flex rounded-md bg-white/10 p-0.5">
            {FILTERS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={clsx("rounded px-3 py-1.5 text-xs font-semibold transition", filter === key ? "bg-white text-slate-900" : "text-white/80 hover:bg-white/10")}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="flex cursor-pointer items-center gap-2 rounded-md bg-white/10 px-3 py-1.5 text-xs font-semibold">
            <input type="checkbox" checked={showDone} onChange={(event) => setShowDone(event.target.checked)} className="accent-amber-400" />
            Show completed
          </label>
          <button
            type="button"
            onClick={toggleSound}
            title={sound ? "Mute new ticket sound" : "Play a sound on new tickets"}
            className="flex items-center gap-1.5 rounded-md bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/20"
          >
            {sound ? <BellRing className="size-4 text-amber-300" /> : <BellOff className="size-4 text-white/60" />}
            {sound ? "Sound on" : "Muted"}
          </button>
          <span className="flex items-center gap-1.5 text-xs text-white/70">
            <span className={clsx("size-2 rounded-full", connected ? "bg-emerald-400" : "animate-pulse bg-amber-400")} />
            {connected ? "Live" : "Reconnecting"}
          </span>
        </div>
      </div>

      <div className="flex-1 p-4">
        {error && !data ? (
          <div className="text-ink">
            <ErrorState error={error} retry={() => mutate()} />
          </div>
        ) : isLoading && !data ? (
          <div className="text-white/70">
            <Spinner label="Loading tickets" />
          </div>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-24 text-center text-white/60">
            <ChefHat className="size-14 text-white/20" />
            <p className="text-lg font-semibold text-white/80">No pending tickets</p>
            <p className="text-sm">New KOTs from the POS and waiter app appear here instantly.</p>
          </div>
        ) : (
          <div className="columns-1 gap-3 sm:columns-2 lg:columns-3 xl:columns-4 2xl:columns-5">
            {visible.map((ticket) => (
              <TicketCard key={ticket.id} ticket={ticket} fresh={fresh.has(ticket.id)} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Count({ label, value, className }: { label: string; value: number; className: string }) {
  return (
    <span className={clsx("flex items-center gap-1.5 rounded-md px-2.5 py-1", className)}>
      {label}
      <span className="tabular text-sm font-bold">{value}</span>
    </span>
  );
}
