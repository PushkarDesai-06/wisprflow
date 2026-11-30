"use client";

import clsx from "clsx";
import { AlertTriangle, ChevronDown, Minus, Plus, Printer, ReceiptText, Send, Undo2, Wallet, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { OrderAction } from "@/core/actions";
import { formatRupees, lineLabel } from "@/lib/format";
import type { MenuItem, OrderDetail } from "@/lib/types";
import { Badge, Button } from "../ui";

type Line = OrderDetail["lines"][number];

const KITCHEN_BADGE: Record<Line["kitchenStatus"], { label: string; tone: "gray" | "blue" | "amber" | "green" }> = {
  new: { label: "Not sent", tone: "gray" },
  pending: { label: "In KOT", tone: "blue" },
  preparing: { label: "Preparing", tone: "amber" },
  ready: { label: "Ready", tone: "green" },
};

type Props = {
  detail: OrderDetail;
  menu: MenuItem[];
  busy: string | null;
  onActions: (actions: OrderAction[]) => void;
  onEditLine: (line: Line) => void;
  onSend: (print: boolean) => void;
  onBill: () => void;
  onSettle: () => void;
  onUndo: () => void;
  onDiscount: (type: "percent" | "flat", value: number) => void;
  onChangeTable: () => void;
};

export function OrderPanel({ detail, menu, busy, onActions, onEditLine, onSend, onBill, onSettle, onUndo, onDiscount, onChangeTable }: Props) {
  const { order, lines, bill } = detail;
  const [discountType, setDiscountType] = useState<"percent" | "flat">(order.discountType);
  const [discountValue, setDiscountValue] = useState(String(order.discountValue || ""));

  useEffect(() => {
    setDiscountType(order.discountType);
    setDiscountValue(order.discountValue ? String(order.discountValue) : "");
  }, [order.discountType, order.discountValue, order.id]);

  const customName = (itemId: number, id: string) =>
    menu.find((item) => item.id === itemId)?.customisations.find((c) => c.id === id)?.name ?? id.replace(/_/g, " ");
  const canUndo = detail.events.some((event) => !event.undone && event.source !== "system");
  const discountDirty = discountType !== order.discountType || Number(discountValue || 0) !== order.discountValue;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-white px-3 py-2">
        <button type="button" onClick={onChangeTable} className="flex items-center gap-2 rounded-md border border-line px-2.5 py-1.5 text-left hover:border-brand">
          <span className="text-[11px] font-semibold uppercase text-muted">Table</span>
          <span className="text-lg font-bold leading-none">{detail.table?.name ?? "-"}</span>
          <ChevronDown className="size-4 text-muted" />
        </button>
        <div className="text-right text-[11px] leading-tight text-muted">
          <div>
            Bill <span className="font-semibold text-ink">#{order.orderNo}</span>
          </div>
          <div className="flex items-center justify-end gap-1">
            {order.status === "billed" ? <Badge tone="green">Printed</Badge> : <Badge tone="blue">Dine In</Badge>}
            {detail.kots.length > 0 && <span>{detail.kots.length} KOT</span>}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-[1fr_88px_72px] gap-2 border-b border-line bg-gray-50 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
        <span>Items</span>
        <span className="text-center">Qty.</span>
        <span className="text-right">Price</span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto bg-white">
        {lines.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 p-6 text-center text-sm text-muted">
            <ReceiptText className="size-8 text-gray-300" />
            <p className="font-medium text-slate">No items yet</p>
            <p>Tap a dish on the left to add it.</p>
          </div>
        ) : (
          lines.map((line) => {
            const badge = KITCHEN_BADGE[line.kitchenStatus];
            return (
              <div key={line.id} className="grid grid-cols-[1fr_88px_72px] items-start gap-2 border-b border-gray-100 px-3 py-2">
                <div className="flex min-w-0 items-start gap-1.5">
                  <button
                    type="button"
                    aria-label={`Remove ${line.name}`}
                    onClick={() => onActions([{ type: "remove", lineId: line.id }])}
                    className="mt-0.5 rounded p-0.5 text-muted hover:bg-red-50 hover:text-red-600"
                  >
                    <X className="size-3.5" />
                  </button>
                  <div className="min-w-0">
                    <button type="button" onClick={() => onEditLine(line)} className="text-left text-[13px] font-medium leading-snug hover:text-brand hover:underline">
                      {lineLabel(line)}
                    </button>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1">
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                      {line.sentQty > 0 && line.unsentQty > 0 && <Badge tone="purple">+{line.unsentQty} new</Badge>}
                      {line.customisations.map((id) => (
                        <span key={id} className="rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-medium text-brand">
                          {customName(line.itemId, id)}
                        </span>
                      ))}
                    </div>
                    {line.note && <p className="mt-0.5 text-[11px] italic text-slate">“{line.note}”</p>}
                  </div>
                </div>
                <div className="flex items-center justify-center gap-1">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => onActions([{ type: "change_quantity", lineId: line.id, delta: -1 }])}
                    className="flex size-6 items-center justify-center rounded border border-line hover:border-brand hover:text-brand"
                  >
                    <Minus className="size-3" />
                  </button>
                  <span className="tabular w-6 text-center text-sm font-semibold">{line.qty}</span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => onActions([{ type: "change_quantity", lineId: line.id, delta: 1 }])}
                    className="flex size-6 items-center justify-center rounded border border-line hover:border-brand hover:text-brand"
                  >
                    <Plus className="size-3" />
                  </button>
                </div>
                <span className="tabular text-right text-[13px] font-medium">{formatRupees(line.unitPrice * line.qty)}</span>
              </div>
            );
          })
        )}
      </div>

      <div className="border-t border-line bg-white px-3 py-2 text-[13px]">
        <div className="flex items-center justify-between py-0.5">
          <span className="text-slate">Sub Total ({bill.itemCount} items)</span>
          <span className="tabular">{formatRupees(bill.subtotal)}</span>
        </div>
        <div className="flex items-center justify-between gap-2 py-1">
          <span className="text-slate">Discount</span>
          <div className="flex items-center gap-1">
            <select
              aria-label="Discount type"
              value={discountType}
              onChange={(event) => setDiscountType(event.target.value as "percent" | "flat")}
              className="h-7 rounded border border-line bg-white px-1 text-xs"
            >
              <option value="percent">%</option>
              <option value="flat">₹</option>
            </select>
            <input
              aria-label="Discount value"
              value={discountValue}
              onChange={(event) => setDiscountValue(event.target.value.replace(/[^\d.]/g, ""))}
              onKeyDown={(event) => event.key === "Enter" && onDiscount(discountType, Number(discountValue || 0))}
              placeholder="0"
              className="tabular h-7 w-14 rounded border border-line px-1.5 text-right text-xs outline-none focus:border-brand"
            />
            {discountDirty ? (
              <Button size="sm" variant="dark" className="h-7" onClick={() => onDiscount(discountType, Number(discountValue || 0))}>
                Apply
              </Button>
            ) : (
              <span className="tabular w-16 text-right text-emerald-700">-{formatRupees(bill.discountAmount)}</span>
            )}
          </div>
        </div>
        {bill.serviceCharge > 0 && (
          <div className="flex items-center justify-between py-0.5 text-slate">
            <span>Service charge</span>
            <span className="tabular">{formatRupees(bill.serviceCharge)}</span>
          </div>
        )}
        {bill.taxLines.map((tax) => (
          <div key={tax.name} className="flex items-center justify-between py-0.5 text-slate">
            <span>
              {tax.name} @ {tax.rate}%
            </span>
            <span className="tabular">{formatRupees(tax.amount)}</span>
          </div>
        ))}
        {bill.roundOff !== 0 && (
          <div className="flex items-center justify-between py-0.5 text-slate">
            <span>Round off</span>
            <span className="tabular">{(bill.roundOff / 100).toFixed(2)}</span>
          </div>
        )}
        <div className="mt-1 flex items-center justify-between border-t border-dashed border-line pt-1.5">
          <span className="text-base font-bold">Total</span>
          <span className="tabular text-xl font-bold text-brand">{formatRupees(bill.total)}</span>
        </div>
      </div>

      {detail.pendingKitchenChanges > 0 && lines.length + detail.kots.length > 0 && (
        <div className="flex items-center gap-2 border-t border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900">
          <AlertTriangle className="size-4 shrink-0" />
          {detail.pendingKitchenChanges} change{detail.pendingKitchenChanges > 1 ? "s" : ""} not sent to the kitchen yet
        </div>
      )}

      <div className="grid grid-cols-2 gap-1.5 border-t border-line bg-gray-50 p-2">
        <Button variant="dark" onClick={() => onSend(false)} loading={busy === "send"} disabled={!!busy || detail.pendingKitchenChanges === 0}>
          <Send className="size-4" />
          KOT
        </Button>
        <Button variant="secondary" onClick={() => onSend(true)} loading={busy === "send-print"} disabled={!!busy || detail.pendingKitchenChanges === 0}>
          <Printer className="size-4" />
          KOT &amp; Print
        </Button>
        <Button variant="secondary" onClick={onBill} loading={busy === "bill"} disabled={!!busy || lines.length === 0}>
          <ReceiptText className="size-4" />
          Save &amp; Print Bill
        </Button>
        <Button variant="primary" onClick={onSettle} disabled={!!busy || lines.length === 0}>
          <Wallet className="size-4" />
          Settle
        </Button>
        <Button variant="ghost" size="sm" className={clsx("col-span-2", !canUndo && "invisible")} onClick={onUndo} loading={busy === "undo"} disabled={!!busy}>
          <Undo2 className="size-4" />
          Undo last change
        </Button>
      </div>
    </div>
  );
}
