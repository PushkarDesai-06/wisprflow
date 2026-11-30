import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DATABASE_PATH = join(mkdtempSync(join(tmpdir(), "orderit-llm-")), "test.db");
process.env.UNDERSTANDING_PROVIDER = "sarvam";
process.env.SARVAM_API_KEY = "test-key";

const { seedDatabase } = await import("../src/server/seed");
const { getOrCreateOpenOrder } = await import("../src/server/orders");
const { runCommand, buildParserInput } = await import("../src/server/commands");
const { buildActionSchema } = await import("../src/server/understanding");
const { getOrderDetail } = await import("../src/server/queries");

const realFetch = globalThis.fetch;
let nextContent: string | (() => Promise<Response>) = "";
let lastBody: Record<string, unknown> | null = null;

beforeAll(() => {
  seedDatabase({ reset: true });
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    lastBody = JSON.parse(String(init?.body));
    if (typeof nextContent === "function") return nextContent();
    return new Response(JSON.stringify({ choices: [{ message: { content: nextContent } }] }), { status: 200 });
  }) as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = realFetch;
});

const lines = (orderId: number) => getOrderDetail(orderId)!.lines.map((line) => `${line.qty} ${line.name}`);

describe("sarvam understanding safety", () => {
  test("schema restricts item and line ids to enums", () => {
    const order = getOrCreateOpenOrder(1);
    const schema = buildActionSchema(buildParserInput(order.id, "x")) as any;
    const itemEnum = schema.properties.actions.items.properties.item.enum as number[];
    expect(itemEnum.length).toBeGreaterThan(30);
    expect(itemEnum).not.toContain(7);
    expect(schema.properties.actions.items.properties.line).toBeUndefined();
  });

  test("valid model output is applied and request uses json_schema", async () => {
    const order = getOrCreateOpenOrder(1);
    nextContent = JSON.stringify({
      intent: "none",
      unclear: false,
      actions: [{ op: "add", item: 8, qty: 2 }],
    });
    const result = await runCommand(order.id, "do paneer butter masala", "voice");
    expect(result.provider).toBe("sarvam:sarvam-105b-conversations");
    expect((lastBody as any).response_format.type).toBe("json_object");
    expect((lastBody as any).messages[1].content).toContain("JSON SCHEMA");
    expect(lines(order.id)).toEqual(["2 Paneer Butter Masala"]);
  });

  test("hallucinated item id never reaches the order", async () => {
    const order = getOrCreateOpenOrder(1);
    nextContent = JSON.stringify({
      intent: "none",
      unclear: false,
      actions: [
        { op: "add", item: 19, qty: 1 },
        { op: "add", item: 9999, qty: 5 },
      ],
    });
    const result = await runCommand(order.id, "zzz qqq", "voice");
    expect(result.status).toBe("error");
    expect(result.fallbackReason).toContain("9999");
    expect(lines(order.id)).toEqual(["2 Paneer Butter Masala"]);
  });

  test("sold out pick gives a clear message without fallback", async () => {
    const order = getOrCreateOpenOrder(1);
    nextContent = JSON.stringify({ intent: "none", actions: [{ op: "add", item: 7, qty: 1 }] });
    const result = await runCommand(order.id, "ek fish amritsari", "voice");
    expect(result.status).toBe("error");
    expect(result.banner).toContain("Fish Amritsari is not available");
    expect(result.fallbackReason).toBeUndefined();
  });

  test("reply wrapped in prose is still parsed", async () => {
    const order = getOrCreateOpenOrder(3);
    nextContent = `Sure! {"intent":"none","actions":[{"op":"add","item":32,"qty":2}]} hope that helps`;
    const result = await runCommand(order.id, "eradu coffee", "voice");
    expect(result.provider).toBe("sarvam:sarvam-105b-conversations");
    expect(lines(order.id)).toEqual(["2 Filter Coffee"]);
  });

  test("malformed JSON falls back to the rule parser", async () => {
    const order = getOrCreateOpenOrder(1);
    nextContent = "{ not json";
    const result = await runCommand(order.id, "make it four", "voice");
    expect(result.provider).toBe("rule");
    expect(result.fallbackReason).toBeTruthy();
    expect(lines(order.id)).toEqual(["4 Paneer Butter Masala"]);
  });

  test("disallowed customisation is rejected atomically", async () => {
    const order = getOrCreateOpenOrder(1);
    const lineId = getOrderDetail(order.id)!.lines[0].id;
    nextContent = JSON.stringify({
      intent: "none",
      unclear: false,
      actions: [
        { op: "set_qty", line: lineId, qty: 9 },
        { op: "customise", line: lineId, add: ["no_ice"] },
      ],
    });
    const result = await runCommand(order.id, "nine and no ice", "voice");
    expect(result.status).toBe("error");
    expect(lines(order.id)).toEqual(["4 Paneer Butter Masala"]);
  });

  test("network failure falls back and still works", async () => {
    const order = getOrCreateOpenOrder(1);
    nextContent = async () => {
      throw new TypeError("fetch failed");
    };
    const result = await runCommand(order.id, "ek naan", "voice");
    expect(result.provider).toBe("rule");
    expect(lines(order.id)).toContain("1 Naan");
  });

  test("model clarification becomes chips", async () => {
    const order = getOrCreateOpenOrder(2);
    const option = (item: number) => ({ op: "add", item, qty: 1 });
    nextContent = JSON.stringify({ intent: "none", unclear: false, actions: [], ask: { question: "Which chicken?", options: [option(15), option(4), option(25)] } });
    const result = await runCommand(order.id, "add one chicken", "voice");
    expect(result.status).toBe("clarify");
    expect(result.clarify!.options.map((o) => o.label)).toEqual(["Butter Chicken", "Chicken Tikka", "Chicken Biryani"]);
  });
});

describe("dosa ambiguity", () => {
  const MASALA_DOSA = 27;
  const PLAIN_DOSA = 28;
  const DAL_MAKHANI = 11;
  const userMessage = () => String((lastBody as any).messages[1].content);

  test("prompt tells the model which words are ambiguous", async () => {
    const order = getOrCreateOpenOrder(4);
    nextContent = JSON.stringify({ intent: "none", actions: [], ask: { question: "Which dosa?", options: [{ op: "add", item: MASALA_DOSA }, { op: "add", item: PLAIN_DOSA }] } });
    await runCommand(order.id, "add dosa", "voice");
    expect(userMessage()).toContain('AMBIGUOUS: "dosa" = 27 Masala Dosa | 28 Plain Dosa');
  });

  test("a guessed dosa becomes a question, other actions still apply", async () => {
    const order = getOrCreateOpenOrder(5);
    nextContent = JSON.stringify({ intent: "none", actions: [{ op: "add", item: DAL_MAKHANI, qty: 1 }, { op: "add", item: MASALA_DOSA, qty: 2 }] });
    const result = await runCommand(order.id, "ek dal makhani aur do dosa", "voice");
    expect(result.status).toBe("clarify");
    expect(result.clarify!.question).toBe("Which dosa?");
    expect(result.clarify!.options.map((o) => o.label)).toEqual(["Masala Dosa", "Plain Dosa"]);
    expect(lines(order.id)).toEqual(["1 Dal Makhani"]);
  });

  test("explicit dish name is not second-guessed", async () => {
    const order = getOrCreateOpenOrder(6);
    nextContent = JSON.stringify({ intent: "none", actions: [{ op: "add", item: MASALA_DOSA, qty: 1 }] });
    const result = await runCommand(order.id, "ek masala dosa", "voice");
    expect(result.status).toBe("applied");
    expect(userMessage()).toContain("AMBIGUOUS: none");
    expect(lines(order.id)).toEqual(["1 Masala Dosa"]);
  });

  test("leaked placeholder variant is rejected before it reaches the order", async () => {
    const order = getOrCreateOpenOrder(7);
    nextContent = JSON.stringify({ intent: "none", actions: [{ op: "add", item: MASALA_DOSA, qty: 1, variant: "id" }] });
    const result = await runCommand(order.id, "ek masala dosa", "voice");
    expect(result.fallbackReason).toContain('Masala Dosa has no variant "id"');
    expect(result.provider).toBe("rule");
    expect(lines(order.id)).toEqual(["1 Masala Dosa"]);
  });
});
