"use client";

import clsx from "clsx";
import { Banknote, CreditCard, QrCode, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import type { Settings } from "@/lib/types";
import { SectionCard } from "./section-card";
import { useSaveSettings } from "./use-save";

const METHODS = [
  { id: "cash", label: "Cash", icon: Banknote },
  { id: "upi", label: "UPI", icon: QrCode },
  { id: "card", label: "Card", icon: CreditCard },
] as const;

export function PaymentSection({ settings }: { settings: Settings }) {
  const [selected, setSelected] = useState<string[]>(settings.paymentMethods);
  const { save, saving } = useSaveSettings();
  const serverKey = settings.paymentMethods.join(",");

  useEffect(() => {
    setSelected(serverKey ? serverKey.split(",") : []);
  }, [serverKey]);

  const toggle = (id: string) => setSelected((current) => (current.includes(id) ? current.filter((method) => method !== id) : [...current, id]));
  const dirty = [...selected].sort().join(",") !== [...settings.paymentMethods].sort().join(",");

  return (
    <SectionCard
      title="Payment methods"
      description="Methods the cashier can record when settling a bill."
      icon={<Wallet className="size-4" />}
      footer={
        <>
          {selected.length === 0 && <p className="mr-auto text-xs text-red-700">Keep at least one payment method</p>}
          <Button
            disabled={!dirty || selected.length === 0}
            loading={saving}
            onClick={() => save({ paymentMethods: METHODS.map((method) => method.id).filter((id) => selected.includes(id)) }, "Payment methods saved")}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-3 gap-2">
        {METHODS.map(({ id, label, icon: Icon }) => {
          const active = selected.includes(id);
          return (
            <label
              key={id}
              className={clsx(
                "flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border-2 px-3 py-3 text-sm font-medium transition",
                active ? "border-brand bg-brand-soft text-brand" : "border-line text-slate hover:border-gray-300",
              )}
            >
              <input type="checkbox" className="sr-only" checked={active} onChange={() => toggle(id)} />
              <Icon className="size-5" />
              {label}
            </label>
          );
        })}
      </div>
    </SectionCard>
  );
}
