"use client";

import clsx from "clsx";
import { ChefHat, ClipboardList, LayoutDashboard, LayoutGrid, Mic, ReceiptText, Settings, Smartphone, UtensilsCrossed, BarChart3 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import useSWR from "swr";
import type { Health, Settings as SettingsType } from "@/lib/types";
import { useLive } from "./providers";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/pos", label: "Billing", icon: ReceiptText },
  { href: "/tables", label: "Tables", icon: LayoutGrid },
  { href: "/orders", label: "Orders", icon: ClipboardList },
  { href: "/kitchen", label: "Kitchen", icon: ChefHat },
  { href: "/menu", label: "Menu", icon: UtensilsCrossed },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
];

function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);
  if (!now) return null;
  return (
    <span className="tabular hidden text-xs text-white/80 xl:inline">
      {now.toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short" })} ·{" "}
      {now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
    </span>
  );
}

export function AppHeader() {
  const pathname = usePathname();
  const { connected } = useLive();
  const { data: health } = useSWR<Health>("/api/health");
  const { data: settings } = useSWR<SettingsType>("/api/settings");
  const voiceReady = health?.providers.stt.ready;

  return (
    <header className="no-print sticky top-0 z-40 bg-brand text-white shadow">
      <div className="flex h-12 items-center gap-3 px-3">
        <Link href="/" className="flex items-center gap-2 pr-2">
          <span className="flex size-7 items-center justify-center rounded-md bg-white text-brand">
            <Mic className="size-4" strokeWidth={2.5} />
          </span>
          <span className="leading-tight">
            <span className="block text-[15px] font-bold tracking-tight">OrderIt</span>
            <span className="block max-w-36 truncate text-[10px] text-white/75">{settings?.restaurantName ?? "POS"}</span>
          </span>
        </Link>
        <nav className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={clsx(
                  "flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium transition",
                  active ? "bg-white text-brand" : "text-white/90 hover:bg-white/15",
                )}
              >
                <Icon className="size-4" />
                <span className="hidden lg:inline">{label}</span>
              </Link>
            );
          })}
        </nav>
        <Clock />
        <span
          title={voiceReady ? `Voice ready (${health?.providers.stt.provider})` : (health?.providers.stt.reason ?? "Checking voice")}
          className={clsx(
            "hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold sm:flex",
            voiceReady ? "bg-white/15 text-white" : "bg-amber-300 text-amber-950",
          )}
        >
          <Mic className="size-3.5" />
          {health ? (voiceReady ? "Voice ready" : "Voice: key not set") : "Voice…"}
        </span>
        <span title={connected ? "Live sync connected" : "Reconnecting"} className="flex items-center gap-1.5 text-[11px] text-white/85">
          <span className={clsx("size-2 rounded-full", connected ? "bg-emerald-300" : "animate-pulse bg-amber-300")} />
          <span className="hidden md:inline">{connected ? "Live" : "Offline"}</span>
        </span>
        <Link
          href="/waiter"
          target="_blank"
          className="flex h-8 items-center gap-1.5 rounded-md bg-white px-2.5 text-[12px] font-semibold text-brand hover:bg-white/90"
        >
          <Smartphone className="size-4" />
          <span className="hidden md:inline">Waiter App</span>
        </Link>
      </div>
    </header>
  );
}
