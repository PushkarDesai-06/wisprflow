import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DATABASE_PATH = join(mkdtempSync(join(tmpdir(), "orderit-llm-")), "test.db");
process.env.UNDERSTANDING_PROVIDER = "sarvam";
process.env.SARVAM_API_KEY = "test-key";

const { seedDatabase } = await import("../src/server/seed");
const { getOrCreateOpenOrder } = await import("../src/server/orders");
const { runCommand, buildParserInput, resolveClarification } = await import("../src/server/commands");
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
    const result = await runCommand(order.id, "ek butter naan", "voice");
    expect(result.provider).toBe("rule");
    expect(lines(order.id)).toContain("1 Naan");
  });

  test("model clarification becomes chips", async () => {
    const order = getOrCreateOpenOrder(2);
    const option = (item: number) => ({ op: "add", item, qty: 1 });
    nextContent = JSON.stringify({ intent: "none", unclear: false, actions: [], ask: { question: "Which chicken?", options: [option(15), option(4), option(25)] } });
    const result = await runCommand(order.id, "add one chicken", "voice");
    expect(result.status).toBe("clarify");
    expect(result.clarify!.options.map((o) => o.label)).toEqual(["Chicken Tikka", "Chicken 65", "Tandoori Chicken", "Butter Chicken", "Chicken Tikka Masala", "Chicken Biryani"]);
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

  test("leaked placeholder variant is dropped and the dish still added", async () => {
    const order = getOrCreateOpenOrder(7);
    nextContent = JSON.stringify({ intent: "none", actions: [{ op: "add", item: MASALA_DOSA, qty: 1, variant: "id" }] });
    const result = await runCommand(order.id, "ek masala dosa", "voice");
    expect(result.fallbackReason).toBeUndefined();
    expect(result.provider).toBe("sarvam:sarvam-105b-conversations");
    expect(lines(order.id)).toEqual(["1 Masala Dosa"]);
  });
});

describe("variants and ambiguity from real transcripts", () => {
  const NAAN = 19;
  const CHICKEN_BIRYANI = 25;
  const MASALA_DOSA = 27;
  const PLAIN_DOSA = 28;
  const reply = (actions: object[]) => JSON.stringify({ intent: "none", actions });

  test("naan without a spoken variant asks which naan", async () => {
    const order = getOrCreateOpenOrder(8);
    nextContent = reply([{ op: "add", item: NAAN, qty: 4 }]);
    const result = await runCommand(order.id, "4 नान।", "voice");
    expect(result.status).toBe("clarify");
    expect(result.clarify!.question).toBe("Which naan?");
    expect(result.clarify!.options.map((o) => o.label)).toEqual(["Butter Naan", "Plain Naan", "Garlic Naan"]);
    expect(lines(order.id)).toEqual([]);
  });

  test("model filling in the default variant unasked still asks", async () => {
    const order = getOrCreateOpenOrder(9);
    nextContent = reply([{ op: "add", item: NAAN, qty: 2, variant: "butter" }]);
    const result = await runCommand(order.id, "do naan", "voice");
    expect(result.status).toBe("clarify");
  });

  test("butter naan spoken in Devanagari is applied directly", async () => {
    const order = getOrCreateOpenOrder(10);
    nextContent = reply([{ op: "add", item: NAAN, qty: 4, variant: "butter" }]);
    const result = await runCommand(order.id, "4 बटर नान।", "voice");
    expect(result.status).toBe("applied");
    expect(lines(order.id)).toEqual(["4 Naan"]);
  });

  test("split biryani variants are applied without a question", async () => {
    const order = getOrCreateOpenOrder(11);
    nextContent = reply([
      { op: "add", item: CHICKEN_BIRYANI, qty: 2, variant: "full" },
      { op: "add", item: CHICKEN_BIRYANI, qty: 1, variant: "half" },
    ]);
    const result = await runCommand(order.id, "3 chicken biryani, 2 full और 1 half.", "voice");
    expect(result.status).toBe("applied");
    expect(getOrderDetail(order.id)!.lines.map((l) => `${l.qty} ${l.variantName}`)).toEqual(["2 Full", "1 Half"]);
  });

  test("dosa named as masala and plain is not second-guessed", async () => {
    const order = getOrCreateOpenOrder(12);
    nextContent = reply([
      { op: "add", item: MASALA_DOSA, qty: 3 },
      { op: "add", item: PLAIN_DOSA, qty: 1 },
    ]);
    const result = await runCommand(order.id, "मुझे 4 डोसा चाहिए, उसमें से 3 मसाला और 1 plain चाहिए।", "voice");
    expect(String((lastBody as any).messages[1].content)).toContain("AMBIGUOUS: none");
    expect(result.status).toBe("applied");
    expect(lines(order.id)).toEqual(["3 Masala Dosa", "1 Plain Dosa"]);
  });

  test("guessed biryani asks with a readable question", async () => {
    const order = getOrCreateOpenOrder(3);
    nextContent = reply([{ op: "add", item: CHICKEN_BIRYANI, qty: 4, variant: "full" }]);
    const result = await runCommand(order.id, "4 बिरयानी add कर दीजिए।", "voice");
    expect(result.status).toBe("clarify");
    expect(result.clarify!.question).toBe("Which biryani?");
    expect(result.clarify!.options.map((o) => o.label)).toEqual(["Veg Biryani", "Chicken Biryani", "Mutton Biryani"]);
  });

  test("one size question covers every unsized add of the same dish", async () => {
    const order = getOrCreateOpenOrder(2);
    nextContent = reply([
      { op: "add", item: CHICKEN_BIRYANI, qty: 2, add: ["less_spicy"] },
      { op: "add", item: CHICKEN_BIRYANI, qty: 3, add: ["extra_spicy"] },
    ]);
    const result = await runCommand(order.id, "5 chicken biryani, 2 less spicy and 3 extra spicy", "voice");
    expect(result.status).toBe("clarify");
    expect(result.clarify!.options.map((o) => o.label)).toEqual(["Full Chicken Biryani", "Half Chicken Biryani"]);
    const before = getOrderDetail(order.id)!.lines.length;
    const answer = resolveClarification(order.id, 1);
    expect(answer.status).toBe("applied");
    const added = getOrderDetail(order.id)!.lines.slice(before).map((l) => `${l.qty} ${l.variantName} ${l.customisations.join(",")}`);
    expect(added).toEqual(["2 Half less_spicy", "3 Half extra_spicy"]);
  });
});

describe("total beside groups", () => {
  const add = (qty: number, variantId: string | null = null, customisations: string[] = []) => ({ type: "add" as const, itemId: 25, variantId, qty, customisations });

  test("drops the total when the groups add up to it", async () => {
    const { dropTotalBesideGroups } = await import("../src/server/understanding");
    const result = dropTotalBesideGroups([add(5, "full"), add(2, "full", ["less_spicy"]), add(3, "full", ["extra_spicy"])]);
    expect(result.map((a) => (a as any).qty)).toEqual([2, 3]);
  });

  test("keeps separate lines of different sizes that happen to add up", async () => {
    const { dropTotalBesideGroups } = await import("../src/server/understanding");
    const naan = [add(5, "butter"), add(2, "plain"), add(3, "garlic")];
    expect(dropTotalBesideGroups(naan)).toEqual(naan);
  });
});

describe("repair, spoken variants and question queue", () => {
  const PBM = 8;
  const NAAN = 19;
  const CHICKEN_TIKKA = 4;
  const CHICKEN_BIRYANI = 25;
  const FILTER_COFFEE = 32;
  const SODA = 34;
  const GULAB_JAMUN = 37;
  const reply = (body: object) => JSON.stringify({ intent: "none", ...body });
  const describe = (l: any) => `${l.qty} ${l.name}${l.variantName ? `/${l.variantName}` : ""}${l.customisations.length ? `[${l.customisations.join(",")}]` : ""}`;
  const newLines = (orderId: number, before: number) => getOrderDetail(orderId)!.lines.slice(before).map(describe);
  const count = (orderId: number) => getOrderDetail(orderId)!.lines.length;
  const quantities = (orderId: number) => {
    const totals = new Map<string, number>();
    for (const line of getOrderDetail(orderId)!.lines) {
      const key = describe({ ...line, qty: "" }).trim();
      totals.set(key, (totals.get(key) ?? 0) + line.qty);
    }
    return totals;
  };
  const changes = (after: Map<string, number>, before: Map<string, number>) =>
    [...after].flatMap(([key, qty]) => (qty !== (before.get(key) ?? 0) ? [`+${qty - (before.get(key) ?? 0)} ${key}`] : [])).sort();

  test("stray edit on a not-yet-existing line is folded into the dish just added", async () => {
    const order = getOrCreateOpenOrder(1);
    const before = quantities(order.id);
    nextContent = reply({
      actions: [
        { op: "add", item: PBM, qty: 1 },
        { op: "add", item: NAAN, qty: 2, variant: "butter" },
        { op: "add", item: CHICKEN_BIRYANI, qty: 1, variant: "half" },
        { op: "customise", line: 4, add: ["less_spicy"] },
      ],
    });
    const result = await runCommand(order.id, "एक पनीर बटर मसाला दो बटर नान एक हाफ चिकन बिरयानी बिरयानी थोड़ा कम स्पाइसी रखना", "voice");
    expect(result.status).toBe("applied");
    expect(result.provider).toBe("sarvam:sarvam-105b-conversations");
    expect(changes(quantities(order.id), before)).toEqual(["+1 Chicken Biryani/Half[less_spicy]", "+1 Paneer Butter Masala", "+2 Naan/Butter"]);
  });

  test("variant on a dish without variants is dropped, the rest and send still apply", async () => {
    const order = getOrCreateOpenOrder(2);
    const before = count(order.id);
    nextContent = JSON.stringify({
      intent: "send",
      actions: [
        { op: "add", item: FILTER_COFFEE, qty: 3, variant: "sweet" },
        { op: "add", item: SODA, qty: 2, variant: "sweet" },
        { op: "add", item: GULAB_JAMUN, qty: 4 },
      ],
    });
    const result = await runCommand(order.id, "तीन फिल्टर कॉफी दो स्वीट लाइम सोडा और चार गुलाब जामुन और केओटी भेज दो", "voice");
    expect(result.status).toBe("sent");
    expect(newLines(order.id, before)).toEqual(["3 Filter Coffee", "2 Fresh Lime Soda/Sweet", "4 Gulab Jamun"]);
  });

  test("a variant the waiter never said is asked, not trusted", async () => {
    const order = getOrCreateOpenOrder(3);
    nextContent = reply({ actions: [{ op: "add", item: SODA, qty: 2, variant: "mixed" }] });
    const result = await runCommand(order.id, "Fizzy do.", "voice");
    expect(result.status).toBe("clarify");
    expect(result.clarify!.options.map((o) => o.label)).toEqual(["Sweet Fresh Lime Soda", "Salted Fresh Lime Soda", "Mixed Fresh Lime Soda"]);
  });

  test("two ambiguous names are asked one after another, keeping each quantity", async () => {
    const order = getOrCreateOpenOrder(4);
    const before = count(order.id);
    const option = (item: number) => ({ op: "add", item, qty: 1 });
    nextContent = reply({ actions: [], ask: { question: "Which chicken and which dosa?", options: [4, 5, 6, 15, 16, 25, 27, 28].map(option) } });
    const first = await runCommand(order.id, "ek chicken aur do dosa", "voice");
    expect(first.clarify!.question).toBe("Which chicken?");
    const second = resolveClarification(order.id, first.clarify!.options.findIndex((o) => o.label === "Butter Chicken"));
    expect(second.status).toBe("clarify");
    expect(second.clarify!.question).toBe("Which dosa?");
    const third = resolveClarification(order.id, second.clarify!.options.findIndex((o) => o.label === "Masala Dosa"));
    expect(third.status).toBe("applied");
    expect(newLines(order.id, before)).toEqual(["1 Butter Chicken", "2 Masala Dosa"]);
  });

  test("two unspoken sizes are both asked, and a spoken answer moves the queue on", async () => {
    const order = getOrCreateOpenOrder(5);
    const before = count(order.id);
    nextContent = reply({ actions: [{ op: "add", item: NAAN, qty: 2 }, { op: "add", item: CHICKEN_TIKKA, qty: 1 }] });
    const first = await runCommand(order.id, "do naan aur ek chicken tikka", "voice");
    expect(first.clarify!.question).toBe("Which naan?");
    const second = await runCommand(order.id, "plain wala", "voice");
    expect(second.status).toBe("clarify");
    expect(second.clarify!.question).toBe("Which chicken tikka?");
    const third = await runCommand(order.id, "half", "voice");
    expect(third.status).toBe("applied");
    expect(newLines(order.id, before)).toEqual(["2 Naan/Plain", "1 Chicken Tikka/Half"]);
  });

  test("a new command in the middle of the queue drops the remaining questions", async () => {
    const order = getOrCreateOpenOrder(6);
    nextContent = reply({ actions: [{ op: "add", item: NAAN, qty: 2 }, { op: "add", item: CHICKEN_TIKKA, qty: 1 }] });
    await runCommand(order.id, "do naan aur ek chicken tikka", "voice");
    nextContent = reply({ actions: [{ op: "add", item: FILTER_COFFEE, qty: 1 }] });
    const result = await runCommand(order.id, "ek filter coffee", "voice");
    expect(result.status).toBe("applied");
    expect(getOrderDetail(order.id)!.order.context.pending).toBeNull();
  });

  test("a remove on the line the same reply replaces is dropped", async () => {
    const { repairLlmActions } = await import("../src/server/understanding");
    const order = getOrCreateOpenOrder(7);
    const input = buildParserInput(order.id, "Paneer tikka bola tha, masala dosa nahi");
    const lineId = input.lines[0].lineId;
    const repaired = repairLlmActions([{ op: "replace", line: lineId, item: 1 }, { op: "remove", line: lineId }] as never, input);
    expect(repaired.map((action) => action.op)).toEqual(["replace"]);
  });
});
