"use client";

import { Printer, X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";

export function ReceiptShell({ ready, children }: { ready: boolean; children: ReactNode }) {
  const printed = useRef(false);
  useEffect(() => {
    if (!ready || printed.current) return;
    printed.current = true;
    const timer = setTimeout(() => window.print(), 400);
    return () => clearTimeout(timer);
  }, [ready]);

  return (
    <div className="min-h-screen bg-gray-200 py-6 print:bg-white print:py-0">
      <style>{"@page { size: 80mm auto; margin: 4mm; }"}</style>
      <div className="no-print mx-auto mb-4 flex w-[80mm] justify-center gap-2">
        <button type="button" onClick={() => window.print()} className="flex items-center gap-1.5 rounded-md bg-brand px-3 py-1.5 text-sm font-semibold text-white">
          <Printer className="size-4" />
          Print
        </button>
        <button type="button" onClick={() => window.close()} className="flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold">
          <X className="size-4" />
          Close
        </button>
      </div>
      <div className="mx-auto w-[80mm] bg-white px-3 py-4 font-mono text-[12px] leading-snug text-black shadow print:w-full print:shadow-none">
        {children}
      </div>
    </div>
  );
}

export function Rule() {
  return <div className="my-1.5 border-t border-dashed border-black" />;
}

export function Row({ left, right, bold }: { left: ReactNode; right: ReactNode; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-2 ${bold ? "font-bold" : ""}`}>
      <span>{left}</span>
      <span className="tabular text-right">{right}</span>
    </div>
  );
}
