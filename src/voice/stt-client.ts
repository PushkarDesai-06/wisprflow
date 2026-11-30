import type { CommandResult } from "@/lib/types";

export type SttEvent =
  | { type: "hello"; provider: string; ready: boolean }
  | { type: "streaming"; sessionId: string; connectMs: number }
  | { type: "partial"; sessionId: string; text: string }
  | { type: "final"; sessionId: string; text: string; source: "stream" | "batch"; sttMs: number }
  | { type: "result"; sessionId: string; result: CommandResult; sttMs: number; totalMs: number }
  | { type: "status"; sessionId: string; message: string }
  | { type: "error"; sessionId?: string; code: string; message: string }
  | { type: "socket"; open: boolean };

type Listener = (event: SttEvent) => void;

export class SttClient {
  private socket: WebSocket | null = null;
  private queue: (ArrayBuffer | string)[] = [];
  private listeners = new Set<Listener>();
  private retry: ReturnType<typeof setTimeout> | null = null;
  private ping: ReturnType<typeof setInterval> | null = null;
  private disposed = false;
  private attempts = 0;
  activeSession: string | null = null;

  constructor() {
    this.connect();
  }

  get open() {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  on(listener: Listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: SttEvent) {
    for (const listener of this.listeners) listener(event);
  }

  private connect() {
    if (this.disposed) return;
    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    const socket = new WebSocket(`${protocol}://${window.location.host}/ws/stt`);
    socket.binaryType = "arraybuffer";
    this.socket = socket;
    socket.onopen = () => {
      this.attempts = 0;
      this.emit({ type: "socket", open: true });
      this.drain();
      if (this.ping) clearInterval(this.ping);
      this.ping = setInterval(() => this.sendNow(JSON.stringify({ type: "ping" })), 15000);
    };
    socket.onmessage = (message) => {
      try {
        this.emit(JSON.parse(message.data));
      } catch {
        // ignore malformed frames
      }
    };
    socket.onclose = () => {
      if (this.ping) clearInterval(this.ping);
      this.emit({ type: "socket", open: false });
      if (this.activeSession) {
        this.emit({ type: "error", sessionId: this.activeSession, code: "socket_closed", message: "Connection lost while listening. Please repeat." });
        this.activeSession = null;
        this.queue = [];
      }
      if (this.disposed) return;
      this.attempts += 1;
      this.retry = setTimeout(() => this.connect(), Math.min(4000, 300 * this.attempts));
    };
  }

  private sendNow(payload: ArrayBuffer | string) {
    if (this.open) this.socket?.send(payload);
  }

  private drain() {
    while (this.open && this.queue.length) this.socket?.send(this.queue.shift() as ArrayBuffer | string);
  }

  private enqueue(payload: ArrayBuffer | string) {
    this.queue.push(payload);
    this.drain();
  }

  start(orderId: number) {
    const sessionId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    this.activeSession = sessionId;
    this.queue = this.queue.filter((item) => typeof item === "string" && !item.includes('"start"'));
    this.enqueue(JSON.stringify({ type: "start", sessionId, orderId }));
    return sessionId;
  }

  audio(pcm: ArrayBuffer) {
    if (this.activeSession) this.enqueue(pcm);
  }

  diag(details: Record<string, unknown>) {
    if (!this.activeSession) return;
    this.enqueue(JSON.stringify({ type: "diag", sessionId: this.activeSession, details }));
  }

  stop() {
    if (!this.activeSession) return;
    this.enqueue(JSON.stringify({ type: "stop", sessionId: this.activeSession }));
  }

  cancel() {
    if (!this.activeSession) return;
    this.enqueue(JSON.stringify({ type: "cancel", sessionId: this.activeSession }));
    this.activeSession = null;
  }

  finish(sessionId: string) {
    if (this.activeSession === sessionId) this.activeSession = null;
  }

  dispose() {
    this.disposed = true;
    if (this.retry) clearTimeout(this.retry);
    if (this.ping) clearInterval(this.ping);
    this.socket?.close();
  }
}
