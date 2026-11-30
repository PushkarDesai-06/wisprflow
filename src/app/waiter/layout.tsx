import type { Metadata } from "next";

export const metadata: Metadata = { title: "OrderIt Captain" };

export default function WaiterLayout({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto min-h-dvh w-full max-w-md bg-white shadow-sm sm:border-x sm:border-line">{children}</div>;
}
