"use client";

import { use } from "react";
import { OrderScreen } from "@/components/waiter/order-screen";

export default function WaiterTablePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <OrderScreen key={id} tableId={Number(id)} />;
}
