"use client";

import { useParams } from "next/navigation";
import useSWR from "swr";
import { ReceiptShell, Row, Rule } from "@/components/print/receipt-shell";
import { ErrorState, Spinner } from "@/components/ui";
import { formatRupees, lineLabel, paymentLabel } from "@/lib/format";
import type { OrderDetail, Settings } from "@/lib/types";

const amount = (paise: number) => formatRupees(paise, false);

export default function PrintBillPage() {
  const { id } = useParams<{ id: string }>();
  const { data: detail, error } = useSWR<OrderDetail>(`/api/orders/${id}`, { revalidateOnFocus: false });
  const { data: settings } = useSWR<Settings>("/api/settings", { revalidateOnFocus: false });

  if (error) return <ErrorState error={error} />;
  if (!detail || !settings) return <Spinner label="Preparing bill" />;

  const { order, bill, lines, table, payments } = detail;
  const printedAt = order.billedAt ?? Date.now();

  return (
    <ReceiptShell ready>
      <div className="text-center">
        <p className="text-[15px] font-bold uppercase">{settings.restaurantName}</p>
        {settings.address && <p className="text-[11px]">{settings.address}</p>}
        {settings.gstin && <p className="text-[11px]">GSTIN: {settings.gstin}</p>}
        <p className="mt-1 font-bold">{order.status === "paid" ? "TAX INVOICE" : "BILL"}</p>
      </div>
      <Rule />
      <Row left={`Bill No: ${order.orderNo}`} right={`Table: ${table?.name ?? "-"}`} />
      <Row left={new Date(printedAt).toLocaleDateString("en-IN")} right={new Date(printedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })} />
      <Row left="Dine In" right={`Items: ${bill.itemCount}`} />
      <Rule />
      <div className="grid grid-cols-[1fr_28px_52px_60px] gap-1 font-bold">
        <span>Item</span>
        <span className="text-right">Qty</span>
        <span className="text-right">Rate</span>
        <span className="text-right">Amt</span>
      </div>
      <Rule />
      {lines.map((line) => (
        <div key={line.id} className="grid grid-cols-[1fr_28px_52px_60px] gap-1">
          <span className="break-words">{lineLabel(line)}</span>
          <span className="tabular text-right">{line.qty}</span>
          <span className="tabular text-right">{amount(line.unitPrice)}</span>
          <span className="tabular text-right">{amount(line.unitPrice * line.qty)}</span>
        </div>
      ))}
      <Rule />
      <Row left="Sub Total" right={amount(bill.subtotal)} />
      {bill.discountAmount > 0 && (
        <Row left={`Discount${order.discountType === "percent" ? ` (${order.discountValue}%)` : ""}`} right={`-${amount(bill.discountAmount)}`} />
      )}
      {bill.serviceCharge > 0 && <Row left="Service Charge" right={amount(bill.serviceCharge)} />}
      {bill.taxLines.map((tax) => (
        <Row key={tax.name} left={`${tax.name} @${tax.rate}%`} right={amount(tax.amount)} />
      ))}
      {bill.roundOff !== 0 && <Row left="Round Off" right={(bill.roundOff / 100).toFixed(2)} />}
      <Rule />
      <div className="text-[15px]">
        <Row left="Grand Total" right={formatRupees(bill.total)} bold />
      </div>
      <Rule />
      {order.status === "paid" ? (
        <Row left="Paid via" right={payments.map((payment) => paymentLabel(payment.method)).join(", ") || paymentLabel(order.paymentMethod)} />
      ) : (
        <p className="text-center">Payment due</p>
      )}
      <Rule />
      <p className="text-center">Thank you! Visit again.</p>
      <p className="mt-1 text-center text-[10px]">Powered by OrderIt</p>
    </ReceiptShell>
  );
}
