"use client";

import { LayoutGrid } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { useToast } from "@/components/providers";
import { ItemOptionsModal, type EditableLine } from "@/components/pos/item-options-modal";
import { MenuBrowser } from "@/components/pos/menu-browser";
import { OrderPanel } from "@/components/pos/order-panel";
import { PaymentModal } from "@/components/pos/payment-modal";
import { TablePicker } from "@/components/pos/table-picker";
import { TableLegend } from "@/components/tables/table-state";
import { ErrorState, Modal, Spinner } from "@/components/ui";
import type { OrderAction } from "@/core/actions";
import { api } from "@/lib/api";
import { formatRupees } from "@/lib/format";
import type { Category, MenuItem, OrderDetail, Settings, TableOverview } from "@/lib/types";

type MenuResponse = { categories: Category[]; items: MenuItem[] };
type SendResponse = { status: "sent" | "duplicate" | "nothing"; kots: { id: number; kotNo: number; type: string }[]; detail: OrderDetail };

function openPrintWindow() {
  return window.open("about:blank", "_blank");
}

function PosScreen() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const { mutate } = useSWRConfig();
  const tableParam = Number(searchParams.get("table")) || null;
  const settleParam = searchParams.get("settle") === "1";

  const { data: menu, error: menuError, mutate: reloadMenu } = useSWR<MenuResponse>("/api/menu");
  const { data: tables } = useSWR<TableOverview[]>("/api/tables");
  const { data: settings } = useSWR<Settings>("/api/settings");

  const [orderId, setOrderId] = useState<number | null>(null);
  const [opening, setOpening] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editing, setEditing] = useState<{ item: MenuItem; line: EditableLine | null } | null>(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const settleHandled = useRef(false);

  const detailKey = orderId ? `/api/orders/${orderId}` : null;
  const { data: detail, error: detailError } = useSWR<OrderDetail>(detailKey);

  const openTable = useCallback(
    async (tableId: number) => {
      setOpening(true);
      try {
        const opened = await api<OrderDetail>(`/api/tables/${tableId}/order`, { method: "POST" });
        await mutate(`/api/orders/${opened.order.id}`, opened, { revalidate: false });
        setOrderId(opened.order.id);
      } catch (error) {
        toast(error instanceof Error ? error.message : "Could not open table", "error");
        setOrderId(null);
      } finally {
        setOpening(false);
      }
    },
    [mutate, toast],
  );

  useEffect(() => {
    if (tableParam) void openTable(tableParam);
    else setOrderId(null);
  }, [tableParam, openTable]);

  useEffect(() => {
    if (!detail || !tableParam) return;
    if (detail.order.status === "paid" || detail.order.status === "cancelled") void openTable(tableParam);
  }, [detail, tableParam, openTable]);

  useEffect(() => {
    if (settleParam && detail && !settleHandled.current && detail.lines.length > 0 && detail.order.status !== "paid") {
      settleHandled.current = true;
      setPaymentOpen(true);
    }
  }, [settleParam, detail]);

  const selectTable = (tableId: number) => {
    setPickerOpen(false);
    settleHandled.current = false;
    router.replace(`/pos?table=${tableId}`, { scroll: false });
  };

  const run = async <T,>(label: string, task: () => Promise<T>) => {
    setBusy(label);
    try {
      return await task();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Something went wrong", "error");
      return undefined;
    } finally {
      setBusy(null);
    }
  };

  const applyDetail = (next: OrderDetail | null | undefined) => {
    if (next && detailKey) void mutate(detailKey, next, { revalidate: false });
  };

  const sendActions = async (actions: OrderAction[]) => {
    if (!orderId) return;
    try {
      const response = await api<{ detail: OrderDetail }>(`/api/orders/${orderId}/actions`, { body: { actions } });
      applyDetail(response.detail);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not update order", "error");
      throw error;
    }
  };

  const pickItem = (item: MenuItem) => {
    if (!orderId) {
      toast("Select a table first", "info");
      setPickerOpen(true);
      return;
    }
    if (item.variants.length > 1 || item.customisations.length > 0) setEditing({ item, line: null });
    else void sendActions([{ type: "add", itemId: item.id, variantId: item.variants[0]?.id ?? null, qty: 1 }]).catch(() => undefined);
  };

  const sendKot = async (print: boolean) => {
    if (!orderId) return;
    const printWindow = print ? openPrintWindow() : null;
    const response = await run(print ? "send-print" : "send", () => api<SendResponse>(`/api/orders/${orderId}/send`, { method: "POST" }));
    if (!response) {
      printWindow?.close();
      return;
    }
    applyDetail(response.detail);
    if (response.status === "sent") {
      toast(`Sent ${response.kots.map((kot) => `${kot.type === "void" ? "Void" : "KOT"} #${kot.kotNo}`).join(", ")}`, "success");
      if (printWindow) printWindow.location.href = `/print/kot/${response.kots.map((kot) => kot.id).join(",")}`;
    } else {
      printWindow?.close();
      toast(response.status === "duplicate" ? "Already sent. No duplicate KOT." : "Nothing new to send", "info");
    }
  };

  const printBill = async () => {
    if (!orderId) return;
    const printWindow = openPrintWindow();
    const response = await run("bill", () => api<{ detail: OrderDetail }>(`/api/orders/${orderId}/bill`, { method: "POST" }));
    if (!response) {
      printWindow?.close();
      return;
    }
    applyDetail(response.detail);
    if (printWindow) printWindow.location.href = `/print/bill/${orderId}`;
    toast("Bill generated", "success");
  };

  const settle = async (method: string, reference: string) => {
    if (!orderId || !detail) return;
    try {
      if (detail.order.status !== "billed") await api(`/api/orders/${orderId}/bill`, { method: "POST" });
      await api(`/api/orders/${orderId}/pay`, { body: { method, reference } });
      toast(`Payment of ${formatRupees(detail.bill.total)} recorded. Table ${detail.table?.name ?? ""} is free.`, "success");
      setPaymentOpen(false);
      setOrderId(null);
      router.replace("/pos", { scroll: false });
    } catch (error) {
      toast(error instanceof Error ? error.message : "Payment failed", "error");
    }
  };

  const undo = async () => {
    if (!orderId) return;
    const response = await run("undo", () => api<{ summary: string; detail: OrderDetail }>(`/api/orders/${orderId}/undo`, { method: "POST" }));
    if (response) {
      applyDetail(response.detail);
      toast(response.summary, "info");
    }
  };

  const setDiscount = async (type: "percent" | "flat", value: number) => {
    if (!orderId) return;
    const response = await run("discount", () => api<{ detail: OrderDetail }>(`/api/orders/${orderId}/discount`, { body: { type, value } }));
    if (response) applyDetail(response.detail);
  };

  const editLine = (line: OrderDetail["lines"][number]) => {
    const item = menu?.items.find((candidate) => candidate.id === line.itemId);
    if (!item) {
      toast("This dish is no longer on the menu", "error");
      return;
    }
    setEditing({ item, line: { id: line.id, variantId: line.variantId, customisations: line.customisations, note: line.note, qty: line.qty } });
  };

  if (menuError) return <ErrorState error={menuError} retry={() => reloadMenu()} />;

  return (
    <div className="flex h-[calc(100vh-48px)] min-h-0 flex-col lg:flex-row">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {menu ? <MenuBrowser categories={menu.categories} items={menu.items} disabled={!orderId} onPick={pickItem} /> : <Spinner label="Loading menu" />}
      </div>
      <aside className="flex min-h-[60vh] w-full shrink-0 flex-col border-l border-line bg-white lg:min-h-0 lg:w-[400px] xl:w-[430px]">
        {!tableParam ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
            <div className="mb-3 flex items-center gap-2">
              <LayoutGrid className="size-5 text-brand" />
              <h2 className="font-semibold">Select a table to start billing</h2>
            </div>
            {tables ? <TablePicker tables={tables} selectedId={null} onSelect={selectTable} /> : <Spinner label="Loading tables" />}
          </div>
        ) : detailError ? (
          <ErrorState error={detailError} retry={() => tableParam && openTable(tableParam)} />
        ) : !detail || opening ? (
          <Spinner label="Opening table" />
        ) : (
          <OrderPanel
            detail={detail}
            menu={menu?.items ?? []}
            busy={busy}
            onActions={(actions) => void sendActions(actions).catch(() => undefined)}
            onEditLine={editLine}
            onSend={sendKot}
            onBill={printBill}
            onSettle={() => setPaymentOpen(true)}
            onUndo={undo}
            onDiscount={setDiscount}
            onChangeTable={() => setPickerOpen(true)}
          />
        )}
      </aside>

      <Modal open={pickerOpen} onClose={() => setPickerOpen(false)} title="Select table" width="max-w-xl">
        <div className="mb-3">
          <TableLegend />
        </div>
        {tables ? <TablePicker tables={tables} selectedId={tableParam} onSelect={selectTable} compact /> : <Spinner />}
      </Modal>

      {editing && (
        <ItemOptionsModal item={editing.item} line={editing.line} onClose={() => setEditing(null)} onSubmit={(actions) => sendActions(actions)} />
      )}

      <PaymentModal
        open={paymentOpen}
        detail={detail ?? null}
        methods={settings?.paymentMethods ?? ["cash", "upi", "card"]}
        onClose={() => setPaymentOpen(false)}
        onPay={settle}
      />
    </div>
  );
}

export default function PosPage() {
  return (
    <Suspense fallback={<Spinner label="Loading billing" />}>
      <PosScreen />
    </Suspense>
  );
}
