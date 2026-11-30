import { desc, eq, inArray, sql } from "drizzle-orm";
import type { WebSocket } from "ws";
import { type CommandResult, runCommand } from "./commands";
import { getDb, schema } from "./db";
import { listMenuItems } from "./menu";
import { getStt, type SttStream } from "./stt";

const MAX_UTTERANCE_BYTES = 16000 * 2 * 28;
const FINAL_TIMEOUT_MS = 4000;

export function keytermsFor(orderId: number | null) {
  const db = getDb();
  const menu = listMenuItems().filter((item) => item.available);
  const terms: string[] = [];
  const push = (name: string) => {
    if (terms.length < 30 && !terms.includes(name)) terms.push(name);
  };
  if (orderId) {
    const lines = db.select({ itemId: schema.orderLines.itemId }).from(schema.orderLines).where(eq(schema.orderLines.orderId, orderId)).all();
    for (const line of lines) {
      const item = menu.find((candidate) => candidate.id === line.itemId);
      if (item) push(item.name);
    }
  }
  const popular = menu.length
    ? db
        .select({ itemId: schema.orderLines.itemId, qty: sql<number>`sum(${schema.orderLines.qty})` })
        .from(schema.orderLines)
        .where(inArray(schema.orderLines.itemId, menu.map((item) => item.id)))
        .groupBy(schema.orderLines.itemId)
        .orderBy(desc(sql`sum(${schema.orderLines.qty})`))
        .all()
    : [];
  for (const row of popular) {
    const item = menu.find((candidate) => candidate.id === row.itemId);
    if (item) push(item.name);
  }
  for (const item of menu) push(item.name);
  return terms;
}

type ClientMessage =
  | { type: "start"; sessionId: string; orderId: number }
  | { type: "stop"; sessionId: string }
  | { type: "cancel"; sessionId: string }
  | { type: "diag"; sessionId: string; details: Record<string, unknown> }
  | { type: "ping" };

type Session = {
  id: string;
  orderId: number;
  audio: Buffer[];
  bytes: number;
  stream: SttStream | null;
  streamFailed: boolean;
  stopped: boolean;
  finalized: boolean;
  fallbackStarted: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  startedAt: number;
  stoppedAt: number;
  keyterms: string[];
};

const processedSessions = new Map<string, number>();

function markProcessed(id: string) {
  processedSessions.set(id, Date.now());
  if (processedSessions.size > 500) {
    const cutoff = Date.now() - 10 * 60 * 1000;
    for (const [key, at] of processedSessions) if (at < cutoff) processedSessions.delete(key);
  }
}

export function handleSttConnection(ws: WebSocket) {
  const provider = getStt();
  let session: Session | null = null;
  const send = (payload: object) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(payload));
  };
  send({ type: "hello", provider: provider?.name ?? "none", ready: Boolean(provider) });
  provider?.warm();

  const finalize = async (current: Session, text: string, source: "stream" | "batch") => {
    if (current.finalized || processedSessions.has(current.id)) return;
    current.finalized = true;
    markProcessed(current.id);
    if (current.timer) clearTimeout(current.timer);
    current.stream?.abort();
    const sttMs = Date.now() - current.stoppedAt;
    send({ type: "final", sessionId: current.id, text, source, sttMs });
    let result: CommandResult;
    try {
      result = await runCommand(current.orderId, text, "voice");
    } catch (error) {
      console.error("[stt] command failed", error);
      send({ type: "error", sessionId: current.id, code: "command_failed", message: "Could not update the order. Please try again." });
      return;
    }
    send({ type: "result", sessionId: current.id, result, sttMs, totalMs: Date.now() - current.stoppedAt });
  };

  const fallback = async (current: Session, reason: string) => {
    if (current.finalized || current.fallbackStarted || !provider) return;
    current.fallbackStarted = true;
    current.stream?.abort();
    send({ type: "status", sessionId: current.id, message: "Recovering audio…", reason });
    try {
      const text = await provider.transcribeBatch(Buffer.concat(current.audio), current.keyterms);
      await finalize(current, text, "batch");
    } catch (error) {
      console.warn("[stt] batch fallback failed", error);
      if (!current.finalized) {
        current.finalized = true;
        markProcessed(current.id);
        send({ type: "error", sessionId: current.id, code: "stt_failed", message: "Speech service unavailable. Type the order or use the menu." });
      }
    }
  };

  ws.on("message", (data, isBinary) => {
    if (isBinary) {
      const current = session;
      if (!current || current.stopped || current.finalized) return;
      const frame = Buffer.from(data as Buffer);
      if (current.bytes + frame.length > MAX_UTTERANCE_BYTES) return;
      current.audio.push(frame);
      current.bytes += frame.length;
      if (current.stream && !current.streamFailed) current.stream.sendAudio(frame);
      return;
    }
    let message: ClientMessage;
    try {
      message = JSON.parse(data.toString());
    } catch {
      return;
    }
    if (message.type === "ping") {
      send({ type: "pong" });
      return;
    }
    if (message.type === "diag") {
      console.log(`[stt] diag ${message.sessionId} bytes=${session?.bytes ?? 0}`, JSON.stringify(message.details));
      return;
    }
    if (message.type === "start") {
      if (!provider) {
        send({ type: "error", sessionId: message.sessionId, code: "no_key", message: "Voice: key not set" });
        return;
      }
      if (processedSessions.has(message.sessionId)) return;
      session?.stream?.abort();
      const current: Session = {
        id: message.sessionId,
        orderId: message.orderId,
        audio: [],
        bytes: 0,
        stream: null,
        streamFailed: false,
        stopped: false,
        finalized: false,
        fallbackStarted: false,
        timer: null,
        startedAt: Date.now(),
        stoppedAt: 0,
        keyterms: keytermsFor(message.orderId),
      };
      session = current;
      provider
        .openStream(current.keyterms, {
          onPartial: (text) => {
            if (!current.finalized) send({ type: "partial", sessionId: current.id, text });
          },
          onFinal: (text) => {
            if (!text.trim()) {
              void fallback(current, "empty stream transcript");
              return;
            }
            void finalize(current, text, "stream");
          },
          onError: (error) => {
            current.streamFailed = true;
            console.warn("[stt] stream error:", error.message);
            if (current.stopped) void fallback(current, error.message);
          },
        })
        .then((stream) => {
          if (current.finalized) {
            stream.abort();
            return;
          }
          current.stream = stream;
          for (const frame of current.audio) stream.sendAudio(frame);
          if (current.stopped) stream.finish();
          send({ type: "streaming", sessionId: current.id, connectMs: Date.now() - current.startedAt });
        })
        .catch((error) => {
          current.streamFailed = true;
          console.warn("[stt] could not open stream:", error instanceof Error ? error.message : error);
          send({ type: "status", sessionId: current.id, message: "Live captions unavailable, will transcribe after release" });
          if (current.stopped) void fallback(current, "connect failed");
        });
      return;
    }
    const current = session;
    if (!current || current.id !== message.sessionId) return;
    if (message.type === "cancel") {
      current.finalized = true;
      current.stream?.abort();
      session = null;
      return;
    }
    if (message.type === "stop") {
      if (current.stopped) return;
      current.stopped = true;
      current.stoppedAt = Date.now();
      console.log(`[stt] stop ${current.id} bytes=${current.bytes} audioMs=${Math.round(current.bytes / 32)} heldMs=${current.stoppedAt - current.startedAt}`);
      if (current.bytes < 16000 * 2 * 0.3) {
        current.finalized = true;
        current.stream?.abort();
        send({ type: "error", sessionId: current.id, code: "too_short", message: "Hold the mic while speaking" });
        return;
      }
      if (current.streamFailed) {
        void fallback(current, "stream failed earlier");
        return;
      }
      current.stream?.finish();
      current.timer = setTimeout(() => void fallback(current, "final transcript timeout"), FINAL_TIMEOUT_MS);
    }
  });

  ws.on("close", () => {
    if (session && !session.finalized) session.stream?.abort();
    session = null;
  });
}
