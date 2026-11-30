"use client";

import clsx from "clsx";
import { Check, ChefHat, CircleDot, Clock, Flame, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useToast } from "@/components/providers";
import { api } from "@/lib/api";
import { clockTime, elapsed, KOT_TYPE_LABEL } from "@/lib/format";
import type { KitchenTicket } from "@/lib/types";

type ItemStatus = KitchenTicket["items"][number]["status"];

const NEXT_ITEM_STATUS: Record<ItemStatus, ItemStatus> = { pending: "preparing", preparing: "ready", ready: "pending" };

function ageTone(minutes: number) {
  if (minutes >= 20) return "bg-red-600 text-white";
  if (minutes >= 10) return "bg-amber-500 text-amber-950";
  return "bg-emerald-600 text-white";
}

function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export function TicketCard({ ticket, fresh }: { ticket: KitchenTicket; fresh: boolean }) {
  const toast = useToast();
  const now = useNow(1000);
  const [busy, setBusy] = useState<string | null>(null);
  const isVoid = ticket.type === "void";
  const minutes = Math.floor((now - ticket.createdAt) / 60000);
  const done = ticket.status === "served";

  const run = async (key: string, request: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await request();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Update failed", "error");
    } finally {
      setBusy(null);
    }
  };

  const setTicketStatus = (status: KitchenTicket["status"]) =>
    run(`kot-${status}`, () => api(`/api/kots/${ticket.id}`, { method: "PATCH", body: { status } }));

  const cycleItem = (item: KitchenTicket["items"][number]) =>
    run(`item-${item.id}`, () => api(`/api/kot-items/${item.id}`, { method: "PATCH", body: { status: NEXT_ITEM_STATUS[item.status] } }));

  return (
    <article
      className={clsx(
        "animate-pop mb-3 break-inside-avoid overflow-hidden rounded-lg border-2 shadow-lg",
        isVoid ? "border-red-500 bg-red-50" : "border-transparent bg-white",
        fresh && "ring-4 ring-amber-300",
        done && "opacity-60",
      )}
    >
      <header className={clsx("px-3 py-2", isVoid ? "bg-red-600 text-white" : done ? "bg-slate-500 text-white" : ageTone(minutes))}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-lg font-bold tabular">KOT #{ticket.kotNo}</span>
          <span className="flex items-center gap-1 text-sm font-semibold tabular">
            <Clock className="size-4" />
            {elapsed(ticket.createdAt, now)}
          </span>
        </div>
        <div className="mt-0.5 flex items-center justify-between gap-2 text-xs font-medium opacity-95">
          <span className="text-sm font-bold">{ticket.tableName === "Takeaway" ? "Takeaway" : `Table ${ticket.tableName}`}</span>
          <span>
            Order #{ticket.orderNo} · {clockTime(ticket.createdAt)}
          </span>
        </div>
      </header>

      {isVoid ? (
        <div className="bg-red-100 px-3 py-1.5 text-center text-sm font-extrabold tracking-wide text-red-700">VOID - DO NOT PREPARE</div>
      ) : (
        <div className="flex items-center justify-between border-b border-line px-3 py-1.5">
          <span
            className={clsx(
              "rounded px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide",
              ticket.type === "initial" ? "bg-blue-100 text-blue-700" : "bg-purple-100 text-purple-700",
            )}
          >
            {ticket.type === "initial" ? "New KOT" : KOT_TYPE_LABEL[ticket.type]}
          </span>
          <StatusPill status={ticket.status} />
        </div>
      )}

      <ul className="divide-y divide-line">
        {ticket.items.map((item) => {
          const ready = item.status === "ready";
          const content = (
            <>
              <span className={clsx("w-9 shrink-0 text-xl font-bold tabular", isVoid ? "text-red-700" : "text-ink")}>{item.qty}×</span>
              <span className="min-w-0 flex-1">
                <span className={clsx("block text-[15px] font-semibold leading-snug", (ready || isVoid) && "line-through decoration-2", isVoid ? "text-red-800" : ready ? "text-muted" : "text-ink")}>
                  {item.variantName && !/^(half|full)$/i.test(item.variantName) ? `${item.variantName} ` : ""}
                  {item.name}
                  {item.variantName && /^(half|full)$/i.test(item.variantName) ? ` (${item.variantName})` : ""}
                </span>
                {item.customisationNames.length > 0 && (
                  <span className="mt-1 flex flex-wrap gap-1">
                    {item.customisationNames.map((name) => (
                      <span key={name} className="rounded bg-amber-200 px-1.5 py-0.5 text-[11px] font-bold uppercase text-amber-900">
                        {name}
                      </span>
                    ))}
                  </span>
                )}
                {item.note && <span className="mt-1 block text-xs italic text-slate">“{item.note}”</span>}
              </span>
              {!isVoid && <ItemStatusIcon status={item.status} loading={busy === `item-${item.id}`} />}
            </>
          );
          return (
            <li key={item.id}>
              {isVoid || done ? (
                <div className="flex items-start gap-2 px-3 py-2">{content}</div>
              ) : (
                <button
                  type="button"
                  onClick={() => cycleItem(item)}
                  disabled={busy !== null}
                  title="Tap to change status"
                  className={clsx("flex w-full items-start gap-2 px-3 py-2 text-left transition hover:bg-gray-50", item.status === "preparing" && "bg-amber-50", ready && "bg-emerald-50")}
                >
                  {content}
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {!done && (
        <footer className="flex gap-2 border-t border-line p-2">
          {isVoid ? (
            <ActionButton tone="red" busy={busy === "kot-served"} onClick={() => setTicketStatus("served")}>
              Acknowledge
            </ActionButton>
          ) : (
            <>
              {ticket.status === "new" && (
                <ActionButton tone="amber" busy={busy === "kot-preparing"} onClick={() => setTicketStatus("preparing")}>
                  <Flame className="size-4" /> Start preparing
                </ActionButton>
              )}
              {ticket.status !== "ready" && (
                <ActionButton tone="green" busy={busy === "kot-ready"} onClick={() => setTicketStatus("ready")}>
                  <Check className="size-4" /> Mark ready
                </ActionButton>
              )}
              {ticket.status === "ready" && (
                <ActionButton tone="dark" busy={busy === "kot-served"} onClick={() => setTicketStatus("served")}>
                  <ChefHat className="size-4" /> Served / Bump
                </ActionButton>
              )}
            </>
          )}
        </footer>
      )}
    </article>
  );
}

function StatusPill({ status }: { status: KitchenTicket["status"] }) {
  const map = {
    new: "bg-blue-600 text-white",
    preparing: "bg-amber-500 text-amber-950",
    ready: "bg-emerald-600 text-white",
    served: "bg-slate-400 text-white",
  } as const;
  return <span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-bold uppercase", map[status])}>{status}</span>;
}

function ItemStatusIcon({ status, loading }: { status: ItemStatus; loading: boolean }) {
  if (loading) return <Loader2 className="mt-1 size-5 animate-spin text-muted" />;
  if (status === "ready") return <Check className="mt-1 size-5 text-emerald-600" strokeWidth={3} />;
  if (status === "preparing") return <Flame className="mt-1 size-5 text-amber-500" />;
  return <CircleDot className="mt-1 size-5 text-gray-300" />;
}

function ActionButton({
  tone,
  busy,
  onClick,
  children,
}: {
  tone: "amber" | "green" | "dark" | "red";
  busy: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className={clsx(
        "flex h-10 flex-1 items-center justify-center gap-1.5 rounded-md text-sm font-semibold transition active:scale-[0.98] disabled:opacity-60",
        {
          "bg-amber-500 text-amber-950 hover:bg-amber-400": tone === "amber",
          "bg-emerald-600 text-white hover:bg-emerald-700": tone === "green",
          "bg-slate-800 text-white hover:bg-slate-900": tone === "dark",
          "bg-red-600 text-white hover:bg-red-700": tone === "red",
        },
      )}
    >
      {busy ? <Loader2 className="size-4 animate-spin" /> : children}
    </button>
  );
}
