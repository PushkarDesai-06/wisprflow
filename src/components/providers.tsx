"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { SWRConfig, useSWRConfig } from "swr";
import { fetcher } from "@/lib/api";

type LiveEvent = { type: string; [key: string]: unknown };
type LiveListener = (event: LiveEvent) => void;

type LiveContextValue = { connected: boolean; subscribe: (listener: LiveListener) => () => void };

const LiveContext = createContext<LiveContextValue>({ connected: false, subscribe: () => () => undefined });

const INVALIDATE: Record<string, string[]> = {
  "order.updated": ["/api/orders", "/api/tables", "/api/dashboard", "/api/kitchen", "/api/reports"],
  "kot.created": ["/api/kitchen", "/api/orders", "/api/tables", "/api/dashboard"],
  "kot.updated": ["/api/kitchen", "/api/orders", "/api/tables", "/api/dashboard"],
  "menu.updated": ["/api/menu"],
  "tables.updated": ["/api/tables", "/api/dashboard"],
  "settings.updated": ["/api/settings", "/api/orders"],
};

function LiveConnection({ children }: { children: React.ReactNode }) {
  const { mutate } = useSWRConfig();
  const [connected, setConnected] = useState(false);
  const listeners = useRef(new Set<LiveListener>());

  useEffect(() => {
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;
    let disposed = false;
    const connect = () => {
      const protocol = window.location.protocol === "https:" ? "wss" : "ws";
      socket = new WebSocket(`${protocol}://${window.location.host}/ws/events`);
      socket.onopen = () => {
        attempts = 0;
        setConnected(true);
        mutate(() => true);
      };
      socket.onmessage = (message) => {
        let event: LiveEvent;
        try {
          event = JSON.parse(message.data);
        } catch {
          return;
        }
        const prefixes = INVALIDATE[event.type];
        if (prefixes) mutate((key) => typeof key === "string" && prefixes.some((prefix) => key.startsWith(prefix)));
        for (const listener of listeners.current) listener(event);
      };
      socket.onclose = () => {
        setConnected(false);
        if (disposed) return;
        attempts += 1;
        retry = setTimeout(connect, Math.min(5000, 500 * attempts));
      };
    };
    connect();
    return () => {
      disposed = true;
      if (retry) clearTimeout(retry);
      if (socket?.readyState === WebSocket.CONNECTING) socket.onopen = () => socket?.close();
      else socket?.close();
    };
  }, [mutate]);

  const subscribe = useCallback((listener: LiveListener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  return <LiveContext.Provider value={{ connected, subscribe }}>{children}</LiveContext.Provider>;
}

export function useLive() {
  return useContext(LiveContext);
}

export function useLiveEvent(listener: LiveListener) {
  const { subscribe } = useLive();
  const ref = useRef(listener);
  ref.current = listener;
  useEffect(() => subscribe((event) => ref.current(event)), [subscribe]);
}

type Toast = { id: number; message: string; tone: "success" | "error" | "info" };
const ToastContext = createContext<(message: string, tone?: Toast["tone"]) => void>(() => undefined);

export function useToast() {
  return useContext(ToastContext);
}

function ToastHost({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((message: string, tone: Toast["tone"] = "info") => {
    const id = Date.now() + Math.random();
    setToasts((current) => [...current.slice(-3), { id, message, tone }]);
    setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 3500);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="no-print pointer-events-none fixed bottom-4 left-1/2 z-[100] flex w-[min(92vw,420px)] -translate-x-1/2 flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={`animate-pop rounded-lg px-4 py-3 text-sm font-medium text-white shadow-lg ${
              toast.tone === "error" ? "bg-red-700" : toast.tone === "success" ? "bg-emerald-700" : "bg-slate-800"
            }`}
          >
            {toast.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SWRConfig value={{ fetcher, revalidateOnFocus: true, dedupingInterval: 500, keepPreviousData: true }}>
      <LiveConnection>
        <ToastHost>{children}</ToastHost>
      </LiveConnection>
    </SWRConfig>
  );
}
