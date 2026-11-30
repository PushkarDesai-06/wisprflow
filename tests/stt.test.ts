import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocketServer } from "ws";

process.env.DATABASE_PATH = join(mkdtempSync(join(tmpdir(), "orderit-stt-")), "test.db");
process.env.UNDERSTANDING_PROVIDER = "rule";
process.env.STT_PROVIDER = "mock";
process.env.MOCK_STT_SCRIPT = "add two paneer butter masala and one butter naan";
process.env.MOCK_STT_BATCH_TEXT = "teen masala dosa";

const { seedDatabase } = await import("../src/server/seed");
const { getDb } = await import("../src/server/db");
const { getOrCreateOpenOrder } = await import("../src/server/orders");
const { getOrderDetail } = await import("../src/server/queries");
const { handleSttConnection } = await import("../src/server/stt-session");

let server: WebSocketServer;
let port = 0;

beforeAll(async () => {
  getDb();
  seedDatabase({ reset: true });
  server = new WebSocketServer({ port: 0 });
  server.on("connection", (ws) => handleSttConnection(ws));
  await new Promise((resolve) => server.once("listening", resolve));
  port = (server.address() as { port: number }).port;
});
afterAll(() => server.close());

async function utterance(orderId: number, sessionId: string, frames = 40, extra?: (ws: WebSocket) => void) {
  const ws = new WebSocket(`ws://localhost:${port}`);
  const messages: { type: string; [key: string]: unknown }[] = [];
  ws.onmessage = (event) => messages.push(JSON.parse(String(event.data)));
  await new Promise((resolve) => (ws.onopen = resolve));
  ws.send(JSON.stringify({ type: "start", sessionId, orderId }));
  for (let i = 0; i < frames; i++) ws.send(new Uint8Array(640));
  ws.send(JSON.stringify({ type: "stop", sessionId }));
  extra?.(ws);
  await Bun.sleep(900);
  ws.close();
  return messages;
}

describe("stt session", () => {
  test("streaming path produces one final and applies the command", async () => {
    const order = getOrCreateOpenOrder(3);
    const messages = await utterance(order.id, "a1");
    expect(messages.filter((m) => m.type === "partial").length).toBeGreaterThan(0);
    const finals = messages.filter((m) => m.type === "final");
    expect(finals).toHaveLength(1);
    expect(finals[0].source).toBe("stream");
    expect(messages.filter((m) => m.type === "result")).toHaveLength(1);
    expect(getOrderDetail(order.id)!.lines.map((l) => `${l.qty} ${l.name}`)).toEqual(["2 Paneer Butter Masala", "1 Naan"]);
  });

  test("stream failure falls back to buffered batch transcription exactly once", async () => {
    process.env.MOCK_STT_FAIL = "stream";
    const order = getOrCreateOpenOrder(6);
    const messages = await utterance(order.id, "b1", 40, (ws) => ws.send(JSON.stringify({ type: "stop", sessionId: "b1" })));
    delete process.env.MOCK_STT_FAIL;
    const finals = messages.filter((m) => m.type === "final");
    expect(finals).toHaveLength(1);
    expect(finals[0].source).toBe("batch");
    expect(messages.filter((m) => m.type === "result")).toHaveLength(1);
    expect(getOrderDetail(order.id)!.lines.map((l) => `${l.qty} ${l.name}`)).toEqual(["3 Masala Dosa"]);
  });

  test("replayed session id is not processed twice", async () => {
    const order = getOrCreateOpenOrder(3);
    const before = getOrderDetail(order.id)!.lines.map((l) => l.qty);
    const messages = await utterance(order.id, "a1");
    expect(messages.filter((m) => m.type === "result")).toHaveLength(0);
    expect(getOrderDetail(order.id)!.lines.map((l) => l.qty)).toEqual(before);
  });

  test("very short press is rejected without touching the order", async () => {
    const order = getOrCreateOpenOrder(3);
    const before = getOrderDetail(order.id)!.lines.map((l) => l.qty);
    const messages = await utterance(order.id, "c1", 2);
    expect(messages.find((m) => m.type === "error")?.code).toBe("too_short");
    expect(getOrderDetail(order.id)!.lines.map((l) => l.qty)).toEqual(before);
  });
});
