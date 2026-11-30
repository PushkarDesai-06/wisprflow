"use client";

import clsx from "clsx";
import { Banknote, CreditCard, QrCode } from "lucide-react";
import { useEffect, useState } from "react";
import { formatRupees, paymentLabel } from "@/lib/format";
import type { OrderDetail } from "@/lib/types";
import { Button, Field, inputClass, Modal } from "../ui";

const ICONS: Record<string, typeof Banknote> = { cash: Banknote, upi: QrCode, card: CreditCard };

type Props = {
  open: boolean;
  detail: OrderDetail | null;
  methods: string[];
  onClose: () => void;
  onPay: (method: string, reference: string) => Promise<void>;
};

export function PaymentModal({ open, detail, methods, onClose, onPay }: Props) {
  const [method, setMethod] = useState(methods[0] ?? "cash");
  const [reference, setReference] = useState("");
  const [tendered, setTendered] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setMethod(methods[0] ?? "cash");
      setReference("");
      setTendered("");
    }
  }, [open, methods]);

  if (!detail) return null;
  const total = detail.bill.total;
  const tenderedPaise = Math.round(Number(tendered || 0) * 100);
  const change = tenderedPaise - total;

  const submit = async () => {
    setSaving(true);
    try {
      await onPay(method, reference.trim());
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Settle · Table ${detail.table?.name ?? "-"} · Bill #${detail.order.orderNo}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="success" onClick={submit} loading={saving} disabled={!detail.lines.length}>
            {detail.order.status === "billed" ? "Record payment" : "Generate bill & record payment"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between rounded-lg bg-canvas px-4 py-3">
          <span className="text-sm text-slate">Amount payable</span>
          <span className="tabular text-2xl font-bold">{formatRupees(total)}</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {methods.map((option) => {
            const Icon = ICONS[option] ?? Banknote;
            return (
              <button
                key={option}
                type="button"
                onClick={() => setMethod(option)}
                className={clsx(
                  "flex flex-col items-center gap-1 rounded-lg border-2 py-3 text-sm font-semibold transition",
                  option === method ? "border-brand bg-brand-soft text-brand" : "border-line text-slate hover:border-gray-400",
                )}
              >
                <Icon className="size-5" />
                {paymentLabel(option)}
              </button>
            );
          })}
        </div>
        {method === "cash" ? (
          <Field label="Cash received (optional)" hint={tenderedPaise > 0 ? (change >= 0 ? `Return change ${formatRupees(change)}` : `Short by ${formatRupees(-change)}`) : undefined}>
            <input className={inputClass} inputMode="decimal" value={tendered} onChange={(event) => setTendered(event.target.value.replace(/[^\d.]/g, ""))} placeholder="₹" />
          </Field>
        ) : (
          <Field label={method === "upi" ? "UPI reference (optional)" : "Card last 4 / approval code (optional)"}>
            <input className={inputClass} value={reference} maxLength={60} onChange={(event) => setReference(event.target.value)} />
          </Field>
        )}
      </div>
    </Modal>
  );
}
