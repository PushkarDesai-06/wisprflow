export function formatRupees(paise: number, withSymbol = true) {
  const rupees = paise / 100;
  const text = rupees.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return withSymbol ? `₹${text}` : text;
}

export type TaxRule = { name: string; rate: number };

export type BillInput = {
  lines: { unitPrice: number; qty: number }[];
  discountType: "percent" | "flat";
  discountValue: number;
  taxes: TaxRule[];
  serviceChargeRate: number;
};

export type BillBreakdown = {
  subtotal: number;
  discountAmount: number;
  serviceCharge: number;
  taxLines: { name: string; rate: number; amount: number }[];
  taxAmount: number;
  roundOff: number;
  total: number;
  itemCount: number;
};

export function computeBill(input: BillInput): BillBreakdown {
  const subtotal = input.lines.reduce((sum, line) => sum + line.unitPrice * line.qty, 0);
  const itemCount = input.lines.reduce((sum, line) => sum + line.qty, 0);
  const rawDiscount =
    input.discountType === "percent"
      ? Math.round((subtotal * Math.min(Math.max(input.discountValue, 0), 100)) / 100)
      : Math.round(Math.max(input.discountValue, 0) * 100);
  const discountAmount = Math.min(rawDiscount, subtotal);
  const taxable = subtotal - discountAmount;
  const serviceCharge = Math.round((taxable * input.serviceChargeRate) / 100);
  const taxBase = taxable + serviceCharge;
  const taxLines = input.taxes.map((tax) => ({
    name: tax.name,
    rate: tax.rate,
    amount: Math.round((taxBase * tax.rate) / 100),
  }));
  const taxAmount = taxLines.reduce((sum, tax) => sum + tax.amount, 0);
  const exact = taxBase + taxAmount;
  const total = Math.round(exact / 100) * 100;
  return {
    subtotal,
    discountAmount,
    serviceCharge,
    taxLines,
    taxAmount,
    roundOff: total - exact,
    total,
    itemCount,
  };
}
