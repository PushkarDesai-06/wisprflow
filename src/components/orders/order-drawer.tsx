"use client";

import clsx from "clsx";
import { Ban, ChefHat, CreditCard, ExternalLink, Mic, MousePointerClick, Printer, ReceiptText, Type, Undo2, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { useToast } from "@/components/providers";
import { Badge, Button, ErrorState, Modal, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { dateTime, formatRupees, KOT_TYPE_LABEL, lineLabel, paymentLabel, clockTime } from "@/lib/format";
import type { MenuItem, OrderDetail, Settings } from "@/lib/types";
import { KITCHEN_STATUS, OrderStatusBadge } from "./status";

const SOURCE_ICON = { voice: Mic, text: Type, manual: MousePointerClick, system: ReceiptText } as const;

export function OrderDrawer({ orderId, onClose }: { orderId: number; onClose: () => void }) {
  const toast = useToast();
  const { data, error, isLoading, mutate } = useSWR<OrderDetail>(`/api/orders/${orderId}`);
  const { data: menu } = useSWR<{ items: MenuItem[] }>("/api/menu");
  const [busy, setBusy] = useState<string | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const customName = useMemo(() => {
    const names = new Map<string, string>();
    for (const item of menu?.items ?? []) for (const c of item.customisations) names.set(c.id, c.name);
    return (id: string) => names.get(id) ?? id.replace(/_/g, " ");
  }, [menu]);

  const act = async (key: string, path: string, body: unknown = {}, success?: string) => {
    setBusy(key);
    try {
      const result = await api<{ status?: string }>(`/api/orders/${orderId}/${path}`, { body });
      await mutate();
      if (path === "send" && result.status !== "sent")
        toast(result.status === "duplicate" ? "Already sent, no duplicate ticket" : "Nothing new to send", "info");
      else if (success) toast(success, "success");
      return true;
    } catch (err) {
      toast(err instanceof Error ? err.message : "Action failed", "error");
      return false;
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex justify-end bg-black/30" onMouseDown={onClose}>
      <aside
        className="animate-pop flex h-full w-full max-w-xl flex-col bg-white shadow-2xl"
        onMouseDown={(event) => event.stopPropagation()}
        aria-label="Order details"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <div>
            <h2 className="text-base font-semibold">
              Order #{data?.order.orderNo ?? "…"} {data && <span className="text-muted">· {data.table ? `Table ${data.table.name}` : "Takeaway"}</span>}
            </h2>
            {data && (
              <p className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                <OrderStatusBadge status={data.order.status} /> Created {dateTime(data.order.createdAt)}
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 text-muted hover:bg-gray-100" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>

        {error && !data ? (
          <ErrorState error={error} retry={() => mutate()} />
        ) : isLoading || !data ? (
          <Spinner label="Loading order" />
        ) : (
          <>
            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
              <Section title={`Items (${data.bill.itemCount})`}>
                {data.lines.length === 0 ? (
                  <p className="text-sm text-muted">No items in this order.</p>
                ) : (
                  <ul className="divide-y divide-line rounded-lg border border-line">
                    {data.lines.map((line) => {
                      const status = KITCHEN_STATUS[line.kitchenStatus];
                      return (
                        <li key={line.id} className="flex items-start gap-3 px-3 py-2 text-sm">
                          <span className="w-7 font-semibold tabular">{line.qty}×</span>
                          <span className="min-w-0 flex-1">
                            <span className="font-medium">{lineLabel(line)}</span>
                            {line.customisations.length > 0 && (
                              <span className="block text-xs text-amber-700">{line.customisations.map(customName).join(", ")}</span>
                            )}
                            {line.note && <span className="block text-xs italic text-muted">“{line.note}”</span>}
                            {data.order.status !== "paid" && data.order.status !== "cancelled" && (
                              <span className="mt-1 flex gap-1">
                                <Badge tone={status.tone}>{status.label}</Badge>
                                {line.unsentQty > 0 && line.sentQty > 0 && <Badge tone="gray">+{line.unsentQty} not sent</Badge>}
                              </span>
                            )}
                          </span>
                          <span className="text-right tabular">
                            <span className="block font-medium">{formatRupees(line.unitPrice * line.qty)}</span>
                            <span className="block text-xs text-muted">@ {formatRupees(line.unitPrice)}</span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Section>

              <Section title="Bill">
                <dl className="space-y-1 rounded-lg bg-gray-50 p-3 text-sm tabular">
                  <Row label="Subtotal" value={formatRupees(data.bill.subtotal)} />
                  {data.bill.discountAmount > 0 && (
                    <Row
                      label={`Discount${data.order.discountType === "percent" ? ` (${data.order.discountValue}%)` : ""}`}
                      value={`- ${formatRupees(data.bill.discountAmount)}`}
                    />
                  )}
                  {data.bill.serviceCharge > 0 && <Row label="Service charge" value={formatRupees(data.bill.serviceCharge)} />}
                  {data.bill.taxLines.map((tax) => (
                    <Row key={tax.name} label={`${tax.name} (${tax.rate}%)`} value={formatRupees(tax.amount)} />
                  ))}
                  {data.bill.roundOff !== 0 && <Row label="Round off" value={formatRupees(data.bill.roundOff)} />}
                  <div className="mt-1 flex justify-between border-t border-line pt-2 text-base font-semibold">
                    <span>Total</span>
                    <span>{formatRupees(data.bill.total)}</span>
                  </div>
                </dl>
              </Section>

              <Section title={`Payments`}>
                {data.payments.length === 0 ? (
                  <p className="text-sm text-muted">{data.order.status === "cancelled" ? "Order cancelled, no payment." : "Not paid yet."}</p>
                ) : (
                  <ul className="space-y-1 text-sm">
                    {data.payments.map((payment) => (
                      <li key={payment.id} className="flex justify-between rounded-md bg-emerald-50 px-3 py-2 text-emerald-900">
                        <span className="flex items-center gap-2">
                          <CreditCard className="size-4" /> {paymentLabel(payment.method)} {payment.reference && `· ${payment.reference}`}
                        </span>
                        <span className="tabular font-semibold">
                          {formatRupees(payment.amount)} · {clockTime(payment.createdAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>

              <Section title={`KOT history (${data.kots.length})`}>
                {data.kots.length === 0 ? (
                  <p className="text-sm text-muted">Nothing sent to the kitchen yet.</p>
                ) : (
                  <ol className="relative space-y-3 border-l-2 border-line pl-4">
                    {data.kots.map((kot) => (
                      <li key={kot.id} className="relative">
                        <span className={clsx("absolute -left-[23px] top-1.5 size-3 rounded-full border-2 border-white", kot.type === "void" ? "bg-red-600" : "bg-blue-600")} />
                        <div className={clsx("rounded-lg border p-2.5 text-sm", kot.type === "void" ? "border-red-200 bg-red-50" : "border-line")}>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold">KOT #{kot.kotNo}</span>
                            <Badge tone={kot.type === "void" ? "red" : kot.type === "initial" ? "blue" : "purple"}>{KOT_TYPE_LABEL[kot.type]}</Badge>
                            <Badge tone={kot.status === "ready" ? "green" : kot.status === "preparing" ? "amber" : "gray"}>{kot.status}</Badge>
                            <span className="ml-auto text-xs text-muted">{dateTime(kot.createdAt)}</span>
                          </div>
                          <ul className={clsx("mt-1.5 text-xs", kot.type === "void" ? "text-red-800 line-through" : "text-slate")}>
                            {kot.items.map((item) => (
                              <li key={item.id}>
                                {item.qty} × {lineLabel(item)}
                                {item.customisations.length > 0 && ` (${item.customisations.map(customName).join(", ")})`}
                              </li>
                            ))}
                          </ul>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </Section>

              <Section title="Command history">
                {data.events.length === 0 ? (
                  <p className="text-sm text-muted">No changes recorded.</p>
                ) : (
                  <ul className="space-y-2">
                    {data.events.map((event) => {
                      const Icon = SOURCE_ICON[event.source];
                      return (
                        <li key={event.id} className={clsx("flex gap-2.5 rounded-md border border-line p-2.5 text-sm", event.undone && "opacity-60")}>
                          <Icon className={clsx("mt-0.5 size-4 shrink-0", event.source === "voice" ? "text-brand" : "text-muted")} />
                          <div className="min-w-0 flex-1">
                            {event.transcript && <p className="font-medium text-ink">“{event.transcript}”</p>}
                            <p className={clsx("text-slate", event.undone && "line-through")}>{event.summary}</p>
                            <p className="mt-0.5 flex items-center gap-2 text-[11px] text-muted">
                              {event.source}
                              {event.provider && ` · ${event.provider}`} · {clockTime(event.createdAt)}
                              {event.undone && (
                                <span className="flex items-center gap-1 text-amber-700">
                                  <Undo2 className="size-3" /> undone
                                </span>
                              )}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Section>
            </div>

            <div className="flex flex-wrap gap-2 border-t border-line bg-gray-50 px-5 py-3">
              {data.order.status === "open" || data.order.status === "billed" ? (
                <>
                  {data.order.tableId && (
                    <Link href={`/pos?table=${data.order.tableId}`}>
                      <Button variant="secondary" size="sm">
                        <ExternalLink className="size-4" /> Open in POS
                      </Button>
                    </Link>
                  )}
                  {data.pendingKitchenChanges > 0 && (
                    <Button variant="dark" size="sm" loading={busy === "send"} onClick={() => act("send", "send", {}, "Sent to kitchen")}>
                      <ChefHat className="size-4" /> Send to kitchen
                    </Button>
                  )}
                  {data.order.status === "open" && data.lines.length > 0 && (
                    <Button size="sm" loading={busy === "bill"} onClick={() => act("bill", "bill", {}, "Bill generated")}>
                      <ReceiptText className="size-4" /> Generate bill
                    </Button>
                  )}
                  {data.order.status === "billed" && (
                    <Button variant="success" size="sm" onClick={() => setPayOpen(true)}>
                      <CreditCard className="size-4" /> Record payment
                    </Button>
                  )}
                  {data.lines.length > 0 && <PrintButton orderId={orderId} />}
                  {confirmCancel ? (
                    <span className="flex items-center gap-2 text-xs">
                      Cancel order{data.kots.length ? " and void sent items" : ""}?
                      <Button
                        variant="danger"
                        size="sm"
                        loading={busy === "cancel"}
                        onClick={async () => {
                          if (await act("cancel", "cancel", {}, "Order cancelled")) setConfirmCancel(false);
                        }}
                      >
                        Yes, cancel
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setConfirmCancel(false)}>
                        No
                      </Button>
                    </span>
                  ) : (
                    <Button variant="ghost" size="sm" className="ml-auto text-red-600" onClick={() => setConfirmCancel(true)}>
                      <Ban className="size-4" /> Cancel order
                    </Button>
                  )}
                </>
              ) : data.order.status === "paid" ? (
                <PrintButton orderId={orderId} />
              ) : (
                <p className="text-sm text-muted">This order was cancelled.</p>
              )}
            </div>
          </>
        )}
      </aside>
      {data && (
        <PaymentModal
          open={payOpen}
          total={data.bill.total}
          busy={busy === "pay"}
          onClose={() => setPayOpen(false)}
          onPay={async (method, reference) => {
            if (await act("pay", "pay", { method, reference }, "Payment recorded. Table released.")) setPayOpen(false);
          }}
        />
      )}
    </div>
  );
}

function PrintButton({ orderId }: { orderId: number }) {
  return (
    <Button variant="secondary" size="sm" onClick={() => window.open(`/print/bill/${orderId}`, "_blank", "width=420,height=720")}>
      <Printer className="size-4" /> Print bill
    </Button>
  );
}

function PaymentModal({
  open,
  total,
  busy,
  onClose,
  onPay,
}: {
  open: boolean;
  total: number;
  busy: boolean;
  onClose: () => void;
  onPay: (method: string, reference: string) => void;
}) {
  const { data: settings } = useSWR<Settings>("/api/settings");
  const methods = settings?.paymentMethods ?? ["cash", "upi", "card"];
  const [method, setMethod] = useState<string | null>(null);
  const [reference, setReference] = useState("");
  const selected = method && methods.includes(method) ? method : methods[0];
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record payment"
      width="max-w-sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button variant="success" loading={busy} onClick={() => onPay(selected, reference.trim())}>
            Settle {formatRupees(total)}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-muted">Amount due</p>
      <p className="mb-4 text-3xl font-bold tabular">{formatRupees(total)}</p>
      <div className="grid grid-cols-3 gap-2">
        {methods.map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => setMethod(option)}
            className={clsx(
              "h-12 rounded-md border-2 text-sm font-semibold transition",
              selected === option ? "border-brand bg-brand-soft text-brand" : "border-line text-slate hover:bg-gray-50",
            )}
          >
            {paymentLabel(option)}
          </button>
        ))}
      </div>
      {selected !== "cash" && (
        <input
          value={reference}
          onChange={(event) => setReference(event.target.value)}
          placeholder={selected === "upi" ? "UPI reference (optional)" : "Card last 4 digits (optional)"}
          className="mt-3 h-10 w-full rounded-md border border-line px-3 text-sm outline-none focus:border-brand"
        />
      )}
    </Modal>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>
      {children}
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-slate">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
