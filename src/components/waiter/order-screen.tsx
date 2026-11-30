"use client";

import clsx from "clsx";
import { ArrowLeft, CheckCircle2, ChefHat, Keyboard, ListChecks, Loader2, Mic, MicOff, Plus, SendHorizonal, Undo2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import type { OrderAction } from "@/core/actions";
import { useLive, useToast } from "@/components/providers";
import { Button, ErrorState, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { formatRupees, KOT_TYPE_LABEL, lineLabel } from "@/lib/format";
import type { CommandResult, Health, MenuItem, OrderDetail } from "@/lib/types";
import { micSupported, micUnavailableReason, vibrate } from "@/voice/mic";
import { LineEditSheet, ManualAddSheet, ReviewSheet } from "./sheets";
import { KITCHEN_STATUS_STYLE } from "./state";
import { useVoice } from "./use-voice";

type Banner = { text: string; tone: CommandResult["tone"]; key: number };
type Heard = { text: string; source: string; provider: string; sttMs?: number; aiMs?: number; fallback?: string };

const TONE_STYLE: Record<CommandResult["tone"], string> = {
  success: "bg-emerald-50 text-emerald-900 border-emerald-200",
  attention: "bg-amber-50 text-amber-900 border-amber-300",
  error: "bg-red-50 text-red-800 border-red-200",
  info: "bg-slate-50 text-slate-800 border-slate-200",
};

const KOT_STATUS_LABEL = { new: "Waiting", preparing: "Preparing", ready: "Ready", served: "Served" } as const;

export function OrderScreen({ tableId }: { tableId: number }) {
  const toast = useToast();
  const { connected } = useLive();
  const [orderId, setOrderId] = useState<number | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const { data: detail, mutate } = useSWR<OrderDetail>(orderId ? `/api/orders/${orderId}` : null);
  const { data: health } = useSWR<Health>("/api/health");
  const { data: menu } = useSWR<{ items: MenuItem[] }>("/api/menu");
  const [banner, setBanner] = useState<Banner | null>(null);
  const [heard, setHeard] = useState<Heard | null>(null);
  const [clarify, setClarify] = useState<CommandResult["clarify"]>(null);
  const [highlight, setHighlight] = useState<{ ids: number[]; key: number }>({ ids: [], key: 0 });
  const [busy, setBusy] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [editingLine, setEditingLine] = useState<number | null>(null);
  const textInput = useRef<HTMLInputElement | null>(null);

  const openOrder = useCallback(async () => {
    setOpenError(null);
    try {
      const opened = await api<OrderDetail>(`/api/tables/${tableId}/order`, { method: "POST" });
      setOrderId(opened.order.id);
      await mutate(opened, { revalidate: false });
      setBanner({ text: `Table ${opened.table?.name ?? tableId}. Ready to take your order.`, tone: "info", key: Date.now() });
      setClarify(opened.order.context.pending ? { question: opened.order.context.pending.question, options: opened.order.context.pending.options.map((option, index) => ({ label: option.label, index })) } : null);
    } catch (error) {
      setOpenError(error instanceof Error ? error.message : "Could not open the table");
    }
  }, [tableId, mutate]);

  useEffect(() => {
    void openOrder();
  }, [openOrder]);

  const customName = useMemo(() => {
    const names = new Map<string, string>();
    for (const item of menu?.items ?? []) for (const custom of item.customisations) names.set(custom.id, custom.name);
    return (id: string) => names.get(id) ?? id.replace(/_/g, " ");
  }, [menu]);

  const applyResult = useCallback(
    (result: CommandResult, extra?: Partial<Heard>) => {
      setBanner({ text: result.banner, tone: result.tone, key: Date.now() });
      setClarify(result.clarify);
      if (result.changedLineIds.length) setHighlight({ ids: result.changedLineIds, key: Date.now() });
      if (result.transcript) {
        setHeard({
          text: result.transcript,
          source: extra?.source ?? "typed",
          provider: result.provider,
          sttMs: extra?.sttMs,
          aiMs: result.latencyMs,
          fallback: result.fallbackReason,
        });
      }
      vibrate(result.tone === "success" ? "success" : result.tone === "info" ? "tick" : "attention");
      if (result.status === "review") setReviewOpen(true);
      if (result.status === "sent") setReviewOpen(false);
      void mutate();
    },
    [mutate],
  );

  const voiceReady = Boolean(health?.providers.stt.ready) && micSupported();
  const voice = useVoice({
    orderId,
    enabled: voiceReady,
    onResult: (result, meta) => applyResult(result, { source: meta.source === "batch" ? "voice (recovered)" : "voice", sttMs: meta.sttMs }),
    onError: (message) => setBanner({ text: message, tone: "attention", key: Date.now() }),
    onStatus: (message) => setBanner({ text: message, tone: "info", key: Date.now() }),
  });

  const run = async <T,>(label: string, task: () => Promise<T>) => {
    setBusy(label);
    try {
      return await task();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Something went wrong";
      setBanner({ text: message, tone: "error", key: Date.now() });
      vibrate("error");
      return undefined;
    } finally {
      setBusy(null);
    }
  };

  const sendText = async () => {
    const command = text.trim();
    if (!command || !orderId) return;
    const response = await run("text", () => api<{ result: CommandResult; detail: OrderDetail }>(`/api/orders/${orderId}/command`, { body: { text: command, source: "text" } }));
    if (response) {
      setText("");
      applyResult(response.result, { source: "typed" });
    }
  };

  const chooseOption = async (index: number) => {
    if (!orderId) return;
    const response = await run("clarify", () => api<{ result: CommandResult }>(`/api/orders/${orderId}/clarify`, { body: { index } }));
    if (response) applyResult(response.result, { source: "chip" });
  };

  const applyManual = async (actions: OrderAction[], label?: string) => {
    if (!orderId || !actions.length) return;
    const response = await run("manual", () => api<{ summary: string; changedLineIds: number[] }>(`/api/orders/${orderId}/actions`, { body: { actions } }));
    if (response) {
      setBanner({ text: response.summary || label || "Updated", tone: "success", key: Date.now() });
      setHighlight({ ids: response.changedLineIds, key: Date.now() });
      setClarify(null);
      vibrate("success");
      void mutate();
    }
  };

  const undo = async () => {
    if (!orderId) return;
    const response = await run("undo", () => api<{ summary: string }>(`/api/orders/${orderId}/undo`, { method: "POST" }));
    if (response) {
      setBanner({ text: response.summary, tone: "success", key: Date.now() });
      setClarify(null);
      vibrate("success");
      void mutate();
    }
  };

  const send = async () => {
    if (!orderId) return;
    const response = await run("send", () =>
      api<{ status: string; kots: { kotNo: number; type: string }[] }>(`/api/orders/${orderId}/send`, { method: "POST" }),
    );
    if (!response) return;
    setReviewOpen(false);
    if (response.status === "sent") {
      setBanner({ text: `Sent to kitchen: ${response.kots.map((kot) => `${kot.type === "void" ? "Void" : "KOT"} #${kot.kotNo}`).join(", ")}`, tone: "success", key: Date.now() });
      vibrate("success");
      toast("Order sent to kitchen", "success");
    } else {
      setBanner({ text: response.status === "duplicate" ? "Already sent. No duplicate ticket created." : "Nothing new to send to the kitchen.", tone: "info", key: Date.now() });
    }
    void mutate();
  };

  useEffect(() => {
    if (!highlight.ids.length) return;
    const timer = setTimeout(() => setHighlight((current) => ({ ...current, ids: [] })), 2200);
    return () => clearTimeout(timer);
  }, [highlight]);

  const voiceUnavailable = health !== undefined && !health.providers.stt.ready;
  useEffect(() => {
    if (voiceUnavailable) setTyping(true);
  }, [voiceUnavailable]);

  if (openError) {
    return (
      <div className="p-4">
        <ErrorState error={openError} retry={openOrder} />
        <Link href="/waiter" className="mt-2 block text-center text-sm text-brand">
          Back to tables
        </Link>
      </div>
    );
  }
  if (!detail) return <Spinner label="Opening table" />;

  const closed = detail.order.status === "paid" || detail.order.status === "cancelled";
  const listening = voice.phase === "listening" || voice.phase === "finishing";
  const lastEditable = detail.events.find((event) => !event.undone && event.before);
  const editLine = detail.lines.find((line) => line.id === editingLine) ?? null;
  const pending = detail.pendingKitchenChanges;
  const itemCount = detail.lines.reduce((sum, line) => sum + line.qty, 0);
  const visibleKots = detail.kots.slice(-4).reverse();

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 bg-brand text-white">
        <div className="flex items-center gap-2 px-2 py-2.5">
          <Link href="/waiter" className="rounded-full p-2 hover:bg-white/15" aria-label="Back to tables">
            <ArrowLeft className="size-5" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold leading-tight">Table {detail.table?.name}</h1>
            <p className="text-[11px] text-white/80">
              Order #{detail.order.orderNo} · {itemCount} items · {detail.order.status === "billed" ? "Bill printed" : detail.kots.length ? `${detail.kots.length} KOTs` : "Not sent"}
            </p>
          </div>
          <span className={clsx("size-2.5 rounded-full", connected ? "bg-emerald-300" : "animate-pulse bg-amber-300")} title={connected ? "Live" : "Reconnecting"} />
          <button type="button" onClick={() => setReviewOpen(true)} className="flex items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold">
            <ListChecks className="size-4" /> Review
          </button>
        </div>
      </header>

      <section className="sticky top-[60px] z-10 space-y-2 border-b border-line bg-white px-3 py-2.5" aria-live="polite">
        {listening || voice.phase === "processing" ? (
          <div className="rounded-xl border border-brand/30 bg-brand-soft px-3 py-2.5">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-brand">
              {voice.phase === "processing" ? <Loader2 className="size-3.5 animate-spin" /> : <span className="size-2 animate-pulse rounded-full bg-brand" />}
              {voice.phase === "processing" ? "Understanding" : voice.latched ? "Listening · tap mic to finish" : "Listening · release to finish"}
            </p>
            <p className="mt-1 min-h-6 text-[17px] font-medium leading-snug text-ink">
              {voice.heard?.text ?? (voice.partial || <span className="text-muted">Speak the order…</span>)}
            </p>
          </div>
        ) : (
          banner && (
            <div key={banner.key} className={clsx("animate-pop rounded-xl border px-3 py-2.5 text-[15px] font-medium leading-snug", TONE_STYLE[banner.tone])}>
              {banner.text}
            </div>
          )
        )}
        {heard && !listening && voice.phase !== "processing" && (
          <p className="line-clamp-2 px-1 text-xs text-muted" title={heard.text}>
            Heard ({heard.source}): <span className="text-slate">“{heard.text}”</span>
            <span className="ml-1 text-[10px]">
              · {heard.provider === "rule" ? "offline parser" : heard.provider}
              {heard.sttMs !== undefined && ` · STT ${heard.sttMs}ms`}
              {heard.aiMs !== undefined && ` · AI ${heard.aiMs}ms`}
              {heard.fallback && " · AI fallback"}
            </span>
          </p>
        )}
        {clarify && (
          <div className="flex flex-wrap gap-2">
            {clarify.options.map((option) => (
              <button
                key={option.index}
                type="button"
                disabled={busy !== null}
                onClick={() => chooseOption(option.index)}
                className="animate-pop min-h-12 rounded-xl border-2 border-amber-400 bg-amber-50 px-4 text-[15px] font-semibold text-amber-900 active:scale-95"
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
      </section>

      {closed ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <CheckCircle2 className="size-12 text-emerald-600" />
          <p className="text-lg font-semibold">{detail.order.status === "paid" ? "Bill settled. Table is free." : "Order cancelled."}</p>
          <div className="flex gap-2">
            <Link href="/waiter">
              <Button variant="secondary">Back to tables</Button>
            </Link>
            <Button onClick={openOrder}>Start new order</Button>
          </div>
        </div>
      ) : (
        <main className="flex-1 pb-56">
          {!detail.lines.length ? (
            <div className="flex flex-col items-center gap-2 px-8 py-12 text-center text-muted">
              <Mic className="size-10 text-gray-300" />
              <p className="font-medium text-slate">No items yet</p>
              <p className="text-sm">
                {voiceReady ? "Hold the mic and say “Add two paneer butter masala and four naan”." : "Type a command like “2 paneer butter masala aur 4 naan” or add from the menu."}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {detail.lines.map((line) => {
                const status = KITCHEN_STATUS_STYLE[line.kitchenStatus];
                const flashing = highlight.ids.includes(line.id);
                return (
                  <li key={`${line.id}-${flashing ? highlight.key : 0}`} className={clsx("flex items-center gap-2 px-3 py-2.5", flashing && "animate-flash")}>
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditingLine(line.id)}>
                      <p className="text-[15px] font-semibold leading-snug">{lineLabel(line)}</p>
                      {(line.customisations.length > 0 || line.note) && (
                        <p className="text-xs font-medium text-amber-700">{[...line.customisations.map(customName), line.note].filter(Boolean).join(" · ")}</p>
                      )}
                      <p className="tabular mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                        <span className={clsx("rounded px-1.5 py-px text-[10px] font-semibold", status.className)}>{status.label}</span>
                        {formatRupees(line.unitPrice)} each
                        {line.sentQty > 0 && line.unsentQty > 0 && <span className="text-blue-700"> · {line.unsentQty} not sent</span>}
                      </p>
                    </button>
                    <div className="flex items-center rounded-full border border-line">
                      <button
                        type="button"
                        aria-label={`One less ${line.name}`}
                        className="p-2 text-brand"
                        onClick={() => applyManual([line.qty > 1 ? { type: "change_quantity", lineId: line.id, delta: -1 } : { type: "remove", lineId: line.id }])}
                      >
                        −
                      </button>
                      <span className="tabular w-6 text-center text-[15px] font-bold">{line.qty}</span>
                      <button type="button" aria-label={`One more ${line.name}`} className="p-2 text-brand" onClick={() => applyManual([{ type: "change_quantity", lineId: line.id, delta: 1 }])}>
                        +
                      </button>
                    </div>
                    <span className="tabular w-16 text-right text-sm font-semibold">{formatRupees(line.unitPrice * line.qty)}</span>
                  </li>
                );
              })}
              <li className="flex items-center justify-between px-3 py-3">
                <span className="text-sm text-muted">
                  Subtotal {formatRupees(detail.bill.subtotal)} + tax {formatRupees(detail.bill.taxAmount)}
                </span>
                <span className="tabular text-lg font-bold">{formatRupees(detail.bill.total)}</span>
              </li>
            </ul>
          )}

          {visibleKots.length > 0 && (
            <section className="mx-3 mt-2 rounded-xl border border-line">
              <h2 className="flex items-center gap-1.5 border-b border-line px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate">
                <ChefHat className="size-4" /> Kitchen
              </h2>
              <ul className="divide-y divide-line">
                {visibleKots.map((kot) => (
                  <li key={kot.id} className="flex items-center justify-between px-3 py-2 text-sm">
                    <span className={clsx("font-medium", kot.type === "void" && "text-red-700")}>
                      {kot.type === "void" ? "Void" : "KOT"} #{kot.kotNo} · {KOT_TYPE_LABEL[kot.type]}
                      <span className="block text-xs font-normal text-muted">{kot.items.map((item) => `${item.qty} ${item.variantName && !item.name.includes(item.variantName) ? `${item.variantName} ` : ""}${item.name}`).join(", ")}</span>
                    </span>
                    <span
                      className={clsx(
                        "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                        kot.type === "void"
                          ? "bg-red-100 text-red-700"
                          : kot.status === "ready" || kot.status === "served"
                            ? "bg-emerald-100 text-emerald-700"
                            : kot.status === "preparing"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-blue-100 text-blue-700",
                      )}
                    >
                      {kot.type === "void" ? (kot.status === "served" ? "Acknowledged" : "Voided") : KOT_STATUS_LABEL[kot.status]}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </main>
      )}

      {!closed && (
        <div className="fixed inset-x-0 bottom-0 z-30 mx-auto w-full max-w-md border-t border-line bg-white/95 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur">
          {typing && (
            <form
              className="mb-2 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void sendText();
              }}
            >
              <input
                ref={textInput}
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder="e.g. ek masala dosa add kar do"
                aria-label="Type a command"
                className="h-11 min-w-0 flex-1 rounded-xl border border-line px-3 text-[15px] outline-none focus:border-brand"
              />
              <Button type="submit" size="lg" loading={busy === "text"} disabled={!text.trim()}>
                Go
              </Button>
            </form>
          )}
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
            <div className="flex gap-1.5">
              <DockButton label="Undo" disabled={!lastEditable || busy !== null} onClick={undo} icon={<Undo2 className="size-5" />} />
              <DockButton label="Menu" onClick={() => setAddOpen(true)} icon={<Plus className="size-5" />} />
              <DockButton label="Type" active={typing} onClick={() => {
                  setTyping((value) => !value);
                  setTimeout(() => textInput.current?.focus(), 30);
                }} icon={<Keyboard className="size-5" />} />
            </div>
            <div className="flex flex-col items-center">
              <button
                type="button"
                aria-label={voiceReady ? (listening ? "Stop listening" : "Hold to talk") : "Voice unavailable"}
                disabled={!voiceReady || !orderId || voice.phase === "processing" || voice.phase === "finishing"}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture?.(event.pointerId);
                  void voice.press();
                }}
                onPointerUp={voice.release}
                onPointerCancel={voice.release}
                onContextMenu={(event) => event.preventDefault()}
                onKeyDown={(event) => {
                  if ((event.key === " " || event.key === "Enter") && !event.repeat) {
                    event.preventDefault();
                    void voice.press();
                  }
                }}
                onKeyUp={(event) => {
                  if (event.key === " " || event.key === "Enter") voice.release();
                }}
                className={clsx(
                  "relative flex size-[76px] touch-none select-none items-center justify-center rounded-full text-white shadow-lg transition [-webkit-touch-callout:none] disabled:bg-gray-300 disabled:shadow-none",
                  listening ? "scale-105 bg-red-600" : "bg-brand active:scale-95",
                )}
              >
                {listening && <span className="absolute inset-0 animate-pulse-ring rounded-full bg-red-500" />}
                <span ref={voice.levelRef} className={clsx("absolute inset-1.5 rounded-full transition-transform duration-75", listening ? "bg-red-500/60" : "bg-transparent")} />
                {voice.phase === "processing" || voice.phase === "finishing" ? (
                  <Loader2 className="relative size-8 animate-spin" />
                ) : voiceReady ? (
                  <Mic className="relative size-8" strokeWidth={2.4} />
                ) : (
                  <MicOff className="relative size-8" />
                )}
              </button>
              <span className="mt-1 text-[10px] font-semibold text-muted">
                {!voiceReady ? (!health ? "Checking voice…" : !health.providers.stt.ready ? "Voice: key not set" : (micUnavailableReason() ?? "Mic unavailable")) : listening ? (voice.latched ? "Tap to finish" : "Release to finish") : "Hold or tap to talk"}
              </span>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={send}
                disabled={!pending || busy !== null}
                className="relative flex h-14 flex-col items-center justify-center rounded-xl bg-emerald-600 px-3 text-white shadow disabled:bg-gray-200 disabled:text-gray-400 disabled:shadow-none"
              >
                {busy === "send" ? <Loader2 className="size-5 animate-spin" /> : <SendHorizonal className="size-5" />}
                <span className="text-[11px] font-semibold">Send KOT</span>
                {pending > 0 && <span className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-brand text-[11px] font-bold text-white">{pending}</span>}
              </button>
            </div>
          </div>
        </div>
      )}

      <ManualAddSheet open={addOpen} onClose={() => setAddOpen(false)} onAdd={(action, label) => applyManual([action], `Added ${label}`)} />
      <LineEditSheet
        line={editLine}
        item={menu?.items.find((item) => item.id === editLine?.itemId)}
        onClose={() => setEditingLine(null)}
        onSave={(actions) => {
          setEditingLine(null);
          void applyManual(actions);
        }}
      />
      <ReviewSheet open={reviewOpen} detail={detail} onClose={() => setReviewOpen(false)} onSend={send} sending={busy === "send"} customName={customName} />
    </div>
  );
}

function DockButton({ label, icon, onClick, disabled, active }: { label: string; icon: React.ReactNode; onClick: () => void; disabled?: boolean; active?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        "flex h-14 w-12 flex-col items-center justify-center rounded-xl border text-[10px] font-semibold disabled:opacity-35",
        active ? "border-brand bg-brand-soft text-brand" : "border-line text-slate",
      )}
    >
      {icon}
      {label}
    </button>
  );
}
