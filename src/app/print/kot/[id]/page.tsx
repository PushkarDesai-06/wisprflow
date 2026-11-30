"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ReceiptShell, Rule } from "@/components/print/receipt-shell";
import { ErrorState, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { KOT_TYPE_LABEL, lineLabel } from "@/lib/format";
import type { KotDetail } from "@/server/kot-detail";

export default function PrintKotPage() {
  const { id } = useParams<{ id: string }>();
  const [kots, setKots] = useState<KotDetail[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const ids = decodeURIComponent(id)
      .split(",")
      .map((value) => Number(value))
      .filter((value) => Number.isInteger(value) && value > 0);
    if (!ids.length) {
      setError(new Error("No ticket selected"));
      return;
    }
    Promise.all(ids.map((kotId) => api<KotDetail>(`/api/kots/${kotId}`)))
      .then(setKots)
      .catch(setError);
  }, [id]);

  if (error) return <ErrorState error={error} />;
  if (!kots) return <Spinner label="Preparing KOT" />;

  return (
    <ReceiptShell ready>
      {kots.map((kot, index) => (
        <div key={kot.id} className={index > 0 ? "mt-6 break-before-page" : ""}>
          <div className="text-center">
            {kot.type === "void" ? (
              <p className="border-2 border-black py-1 text-[22px] font-black tracking-widest">VOID KOT</p>
            ) : (
              <p className="text-[15px] font-bold uppercase">{KOT_TYPE_LABEL[kot.type]}</p>
            )}
            <p className="mt-1 text-[18px] font-bold">KOT #{kot.kotNo}</p>
          </div>
          <Rule />
          <div className="flex justify-between text-[14px] font-bold">
            <span>Table {kot.tableName}</span>
            <span>Order {kot.orderNo}</span>
          </div>
          <div className="flex justify-between">
            <span>{new Date(kot.createdAt).toLocaleDateString("en-IN")}</span>
            <span>{new Date(kot.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>
          </div>
          <Rule />
          <div className="flex justify-between font-bold">
            <span>Item</span>
            <span>Qty</span>
          </div>
          <Rule />
          {kot.items.map((item) => (
            <div key={item.id} className="py-0.5">
              <div className={`flex justify-between gap-2 text-[14px] font-bold ${kot.type === "void" ? "line-through" : ""}`}>
                <span>{lineLabel(item)}</span>
                <span className="tabular">{kot.type === "void" ? `-${item.qty}` : item.qty}</span>
              </div>
              {item.customisationNames.length > 0 && <p className="pl-2">» {item.customisationNames.join(", ")}</p>}
              {item.note && <p className="pl-2 italic">» {item.note}</p>}
            </div>
          ))}
          <Rule />
          <p className="text-center text-[11px]">{kot.items.reduce((sum, item) => sum + item.qty, 0)} item(s)</p>
        </div>
      ))}
    </ReceiptShell>
  );
}
