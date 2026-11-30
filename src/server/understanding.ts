import { z } from "zod";
import type { Clarification, ClarifyOption, OrderAction, Understanding } from "@/core/actions";
import { orderActionSchema } from "@/core/actions";
import { detectLanguage, findMenuMentions, type MenuMention, type ParserInput, parseCommand } from "@/core/rule-parser";
import { config } from "./config";

export interface UnderstandingProvider {
  name: string;
  parse(input: ParserInput & { recentTurns: { transcript: string; summary: string }[] }): Promise<Understanding>;
}

export const ruleUnderstanding: UnderstandingProvider = {
  name: "rule",
  async parse(input) {
    return parseCommand(input);
  },
};

const OPS = ["add", "remove", "set_qty", "change_qty", "customise", "set_variant", "replace", "note"] as const;
const INTENTS = ["none", "send", "undo", "review"] as const;

function responseFormat() {
  return process.env.SARVAM_LLM_FORMAT === "schema" ? "schema" : "object";
}

export function buildActionSchema(input: ParserInput) {
  const itemIds = input.menu.filter((item) => item.available).map((item) => item.id);
  const lineIds = input.lines.map((line) => line.lineId);
  const customisationIds = [...new Set(input.menu.flatMap((item) => item.customisations.map((c) => c.id)))];
  const variantIds = [...new Set(input.menu.flatMap((item) => item.variants.map((variant) => variant.id)))];
  const enumOrString = (values: string[]) => (values.length ? { type: "string", enum: values } : { type: "string" });

  const properties: Record<string, unknown> = {
    op: { type: "string", enum: OPS },
    qty: { type: "integer", minimum: 1, maximum: 99 },
    delta: { type: "integer", minimum: -99, maximum: 99 },
    variant: enumOrString(variantIds),
    add: { type: "array", items: enumOrString(customisationIds) },
    remove: { type: "array", items: enumOrString(customisationIds) },
    note: { type: "string", maxLength: 120 },
  };
  if (itemIds.length) properties.item = { type: "integer", enum: itemIds };
  if (lineIds.length) properties.line = { type: "integer", enum: lineIds };

  const nullable = Object.fromEntries(Object.entries(properties).map(([key, value]) => [key, key === "op" ? value : { anyOf: [value, { type: "null" }] }]));
  const action =
    responseFormat() === "schema"
      ? { type: "object", additionalProperties: false, properties: nullable, required: Object.keys(nullable) }
      : { type: "object", additionalProperties: false, properties, required: ["op"] };
  return {
    type: "object",
    additionalProperties: false,
    properties: {
      intent: { type: "string", enum: INTENTS },
      actions: { type: "array", items: action },
      ask: {
        type: "object",
        additionalProperties: false,
        properties: { question: { type: "string" }, options: { type: "array", items: action, minItems: 2, maxItems: 6 } },
        required: ["question", "options"],
      },
      unclear: { type: "boolean" },
    },
    required: ["actions"],
  };
}

const llmAction = z.object({
  op: z.enum(OPS),
  item: z.number().int().nullish(),
  line: z.number().int().nullish(),
  variant: z.string().nullish(),
  qty: z.number().int().nullish(),
  delta: z.number().int().nullish(),
  add: z.array(z.string()).nullish(),
  remove: z.array(z.string()).nullish(),
  note: z.string().nullish(),
});

const llmResponse = z.object({
  intent: z.enum(INTENTS).nullish(),
  actions: z.array(llmAction).nullish(),
  ask: z.object({ question: z.string(), options: z.array(z.unknown()) }).nullish(),
  unclear: z.boolean().nullish(),
});

type LlmAction = z.infer<typeof llmAction>;

export class SoldOutError extends Error {
  constructor(public itemName: string) {
    super(`${itemName} is not available right now`);
  }
}

const ITEM_OPS: LlmAction["op"][] = ["add", "replace"];

export function llmActionRules(input: ParserInput) {
  const available = new Map(input.menu.filter((item) => item.available).map((item) => [item.id, item]));
  const lineItems = new Map(input.lines.map((line) => [line.lineId, line.itemId]));
  return llmAction.superRefine((raw, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    const needsItem = ITEM_OPS.includes(raw.op);
    const needsLine = raw.op !== "add";
    if (needsItem && (raw.item == null || !available.has(raw.item))) fail(`item ${raw.item} is not an available menu item`);
    if (needsLine && (raw.line == null || !lineItems.has(raw.line))) fail(`line ${raw.line} is not in the order`);
    if (raw.op === "set_qty" && raw.qty == null) fail("set_qty needs qty");
    if (raw.op === "change_qty" && !raw.delta) fail("change_qty needs delta");
    if (raw.op === "set_variant" && !raw.variant) fail("set_variant needs variant");

    const targetId = needsItem ? raw.item : raw.line != null ? lineItems.get(raw.line) : undefined;
    const target = input.menu.find((item) => item.id === targetId);
    if (!target) return;
    const usesVariant = needsItem || raw.op === "set_variant";
    if (usesVariant && raw.variant != null && !target.variants.some((variant) => variant.id === raw.variant)) {
      fail(`${target.name} has no variant "${raw.variant}"`);
    }
    if (raw.op === "add" || raw.op === "customise") {
      const invalid = [...(raw.add ?? []), ...(raw.remove ?? [])].filter((id) => !target.customisations.some((c) => c.id === id));
      if (invalid.length) fail(`${target.name} does not allow: ${invalid.join(", ")}`);
    }
  });
}

export function convertLlmAction(raw: LlmAction, input: ParserInput): OrderAction {
  if (ITEM_OPS.includes(raw.op)) {
    const soldOut = input.menu.find((item) => item.id === raw.item && !item.available);
    if (soldOut) throw new SoldOutError(soldOut.name);
  }
  const checked = llmActionRules(input).safeParse(raw);
  if (!checked.success) throw new Error(checked.error.issues.map((issue) => issue.message).join("; "));

  const line = raw.line!;
  const item = raw.item!;
  const positiveQty = raw.qty && raw.qty > 0 ? raw.qty : undefined;
  let action: OrderAction;
  switch (raw.op) {
    case "add":
      action = { type: "add", itemId: item, variantId: raw.variant ?? null, qty: positiveQty ?? 1, customisations: raw.add ?? [], note: raw.note ?? undefined };
      break;
    case "remove":
      action = { type: "remove", lineId: line, qty: positiveQty };
      break;
    case "set_qty":
      action = { type: "set_quantity", lineId: line, qty: raw.qty! };
      break;
    case "change_qty":
      action = { type: "change_quantity", lineId: line, delta: raw.delta! };
      break;
    case "customise":
      action = { type: "customise", lineId: line, add: raw.add ?? [], remove: raw.remove ?? [] };
      break;
    case "set_variant":
      action = { type: "set_variant", lineId: line, variantId: raw.variant! };
      break;
    case "replace":
      action = { type: "replace", lineId: line, itemId: item, variantId: raw.variant ?? null };
      break;
    case "note":
      action = { type: "set_note", lineId: line, note: raw.note ?? "" };
      break;
  }
  return orderActionSchema.parse(action);
}

function ambiguousMentions(input: ParserInput) {
  return findMenuMentions(input).filter((mention) => mention.itemIds.length > 1);
}

function describeAmbiguous(mentions: MenuMention[], input: ParserInput) {
  if (!mentions.length) return "none";
  const name = (id: number) => input.menu.find((item) => item.id === id)?.name ?? `Item ${id}`;
  return mentions.map((mention) => `"${mention.phrase}" = ${mention.itemIds.map((id) => `${id} ${name(id)}`).join(" | ")}`).join("; ");
}

export function askInsteadOfGuessing(actions: OrderAction[], clarify: Clarification | null, input: ParserInput) {
  if (clarify) return { actions, clarify };
  const mentions = findMenuMentions(input);
  const namedExactly = new Set(mentions.filter((mention) => mention.itemIds.length === 1).map((mention) => mention.itemIds[0]));
  for (const mention of mentions) {
    if (mention.itemIds.length < 2) continue;
    const guess = actions.find((action) => action.type === "add" && mention.itemIds.includes(action.itemId) && !namedExactly.has(action.itemId));
    if (guess?.type !== "add") continue;
    const options = mention.itemIds.slice(0, 6).map((itemId): ClarifyOption => {
      const allowed = input.menu.find((item) => item.id === itemId)?.customisations.map((c) => c.id) ?? [];
      const option: OrderAction = {
        type: "add",
        itemId,
        variantId: null,
        qty: guess.qty,
        customisations: (guess.customisations ?? []).filter((id) => allowed.includes(id)),
        note: guess.note,
      };
      return { label: optionLabel(option, input), actions: [option] };
    });
    return { actions: actions.filter((action) => action !== guess), clarify: { question: `Which ${mention.phrase}?`, options } };
  }
  return { actions, clarify };
}

export function extractJson(content: string): unknown {
  const text = content.replace(/```(?:json)?/g, "").trim();
  const start = text.indexOf("{");
  if (start < 0) throw new Error("no JSON object in model reply");
  try {
    return JSON.parse(text.slice(start));
  } catch {
    let depth = 0;
    let inString = false;
    for (let i = start; i < text.length; i++) {
      const char = text[i];
      if (inString) {
        if (char === "\\") i++;
        else if (char === '"') inString = false;
      } else if (char === '"') inString = true;
      else if (char === "{") depth++;
      else if (char === "}" && --depth === 0) return JSON.parse(text.slice(start, i + 1));
    }
    throw new Error("model reply has incomplete JSON");
  }
}

function describeMenu(input: ParserInput) {
  return input.menu
    .map((item) => {
      const parts = [`${item.id} ${item.name}`];
      if (item.aliases.length) parts.push(`aka ${item.aliases.join(", ")}`);
      if (item.variants.length) parts.push(`variants ${item.variants.map((v) => v.id).join("/")}`);
      if (item.customisations.length) parts.push(`custom ${item.customisations.map((c) => c.id).join(",")}`);
      if (!item.available) parts.push("SOLD OUT");
      return parts.join(" | ");
    })
    .join("\n");
}

function describeOrder(input: ParserInput) {
  if (!input.lines.length) return "(empty)";
  return input.lines
    .map(
      (line) =>
        `line ${line.lineId}: ${line.qty} x ${line.name}${line.variantName ? ` (${line.variantName})` : ""} [item ${line.itemId}]${line.customisations.length ? ` custom ${line.customisations.join(",")}` : ""}`,
    )
    .join("\n");
}

const SYSTEM_PROMPT = `You turn an Indian restaurant waiter's command into JSON order actions. The waiter mixes English, Hindi and Kannada.
Numbers: ek/ondu=1, do/eradu=2, teen/mooru=3, char/naalku=4, paanch/aidu=5.

Output ONLY one compact JSON object: {"intent":"none","actions":[...]} and, only when truly needed, "ask".
Action fields (include only the ones that apply):
- {"op":"add","item":ID,"qty":N} plus optional "variant":VARIANT_ID (only if that item lists variants), "add":[CUSTOM_ID], "note":"text"
- {"op":"remove","line":ID} or {"op":"remove","line":ID,"qty":N} to remove only N
- {"op":"set_qty","line":ID,"qty":N}      "make it N", "N kar do", "N maadi"
- {"op":"change_qty","line":ID,"delta":N}  "N more", "ek aur", "innondu" (negative to reduce)
- {"op":"customise","line":ID,"add":["less_spicy"],"remove":[]}
- {"op":"set_variant","line":ID,"variant":"plain"}  ("naan without butter" = plain)
- {"op":"replace","line":ID,"item":ID}     "X bola tha, Y nahi" / "I said X not Y": replace line of Y with item X
- {"op":"note","line":ID,"note":"text"}

Rules:
1. Only use item IDs from MENU and line IDs from CURRENT ORDER. Never invent dishes. Never add SOLD OUT items.
2. If the dish is already in CURRENT ORDER, act on its line (set_qty, change_qty, remove, customise). Use add only for new dishes.
3. "it", "woh", "that", "adu" mean the LAST CHANGED line.
4. A word that matches exactly one item's name or alias is that item (coffee = Filter Coffee, naan = Naan, soda = Fresh Lime Soda). Do not ask.
5. AMBIGUOUS lists words that match several menu dishes, e.g. "chicken" or "dosa". For those, use "ask" with one complete action per option and leave that dish out of actions. Never pick one of them yourself. The only exception is when exactly one of them is already in CURRENT ORDER: then act on that line. Do not ask about anything else.
6. intent "send" for send to kitchen / KOT bhej do; "undo" for undo / wapas; "review" only for confirm / review / repeat the order. Otherwise "none".
7. Noise or no order instruction: {"intent":"none","actions":[],"unclear":true}.
8. A new dish split into groups is one add per group, and only the groups, never the total as well: "3 biryani, 2 full 1 half" = add 2 full + add 1 half; "add 5 biryani, make 2 of them less spicy and 3 extra spicy" = add 2 less_spicy + add 3 extra_spicy. Words like "of them", "usme se", "उसमें से" right after a new dish refer to that new dish, not to CURRENT ORDER.
   For a dish already in CURRENT ORDER, a number smaller than its line's qty means only that many: "2 of these", "inme se 2", "isme 2", "ek ko", "do ko". Remove that many from the line and add them back with the change. Change the whole line when no such number is given or the waiter says all / sab / ellaa.
   Never touch a line the waiter did not refer to. A dish you add in this reply has no line ID yet, so never follow an add with set_variant, customise or set_qty for it. Never send two set_variant for the same line.
9. Set "variant" only when the waiter says it (butter naan, half biryani, plain). Otherwise leave it out.`;

const FEW_SHOTS = `Examples:
Order: line 3: 2 x Naan (Butter) [item 19]
"naan four kar do aur ek dal makhani" => {"intent":"none","actions":[{"op":"set_qty","line":3,"qty":4},{"op":"add","item":11,"qty":1}]}
"do aur naan" => {"intent":"none","actions":[{"op":"change_qty","line":3,"delta":2}]}
"ek naan without butter" => {"intent":"none","actions":[{"op":"remove","line":3,"qty":1},{"op":"add","item":19,"qty":1,"variant":"plain"}]}
"3 chicken biryani kar do, usme se 2 full aur 1 half" => {"intent":"none","actions":[{"op":"add","item":25,"qty":2,"variant":"full"},{"op":"add","item":25,"qty":1,"variant":"half"}]}
"add 5 chicken biryani, make 2 of them less spicy and 3 of them extra spicy" => {"intent":"none","actions":[{"op":"add","item":25,"qty":2,"add":["less_spicy"]},{"op":"add","item":25,"qty":3,"add":["extra_spicy"]}]}
"make it four" (last changed line 3) => {"intent":"none","actions":[{"op":"set_qty","line":3,"qty":4}]}
"add one chicken" (AMBIGUOUS: "chicken" = 15 Butter Chicken | 4 Chicken Tikka | 25 Chicken Biryani) => {"intent":"none","actions":[],"ask":{"question":"Which chicken?","options":[{"op":"add","item":15,"qty":1},{"op":"add","item":4,"qty":1},{"op":"add","item":25,"qty":1}]}}
"ek dal makhani aur ek dosa" (AMBIGUOUS: "dosa" = 27 Masala Dosa | 28 Plain Dosa) => {"intent":"none","actions":[{"op":"add","item":11,"qty":1}],"ask":{"question":"Which dosa?","options":[{"op":"add","item":27,"qty":1},{"op":"add","item":28,"qty":1}]}}
"KOT bhej do" => {"intent":"send","actions":[]}
"4 naan" => {"intent":"none","actions":[{"op":"add","item":19,"qty":4}]}

Order: line 5: 4 x Mutton Biryani [item 26]
line 6: 3 x Chicken Biryani (Full) [item 25]
"ab 2 spicy hona chahiye isme" (last changed line 5) => {"intent":"none","actions":[{"op":"remove","line":5,"qty":2},{"op":"add","item":26,"qty":2,"add":["extra_spicy"]}]}
"sab spicy kar do" (last changed line 5) => {"intent":"none","actions":[{"op":"customise","line":5,"add":["extra_spicy"]}]}
"chicken biryani mein se ek half kar do" => {"intent":"none","actions":[{"op":"remove","line":6,"qty":1},{"op":"add","item":25,"qty":1,"variant":"half"}]}`;

function optionLabel(action: OrderAction, input: ParserInput) {
  const item = "itemId" in action ? input.menu.find((candidate) => candidate.id === action.itemId) : undefined;
  if (item) {
    const variant = "variantId" in action && action.variantId ? item.variants.find((v) => v.id === action.variantId) : undefined;
    return variant && item.variants[0]?.id !== variant.id ? `${variant.name} ${item.name}` : item.name;
  }
  const line = "lineId" in action ? input.lines.find((candidate) => candidate.lineId === action.lineId) : undefined;
  return line?.name ?? "Option";
}

function buildClarification(ask: { question: string; options: unknown[] }, actions: OrderAction[], input: ParserInput): Clarification | null {
  const actedItems = new Set(actions.flatMap((action) => ("itemId" in action ? [action.itemId] : [])));
  const actedLines = new Set(actions.flatMap((action) => ("lineId" in action ? [action.lineId] : [])));
  const options: ClarifyOption[] = [];
  const seen = new Set<string>();
  for (const rawOption of ask.options) {
    const parsed = llmAction.safeParse(rawOption);
    if (!parsed.success) continue;
    let converted: OrderAction;
    try {
      converted = convertLlmAction(parsed.data, input);
    } catch {
      continue;
    }
    if ("itemId" in converted && actedItems.has(converted.itemId)) continue;
    if (!("itemId" in converted) && "lineId" in converted && actedLines.has(converted.lineId)) continue;
    const label = optionLabel(converted, input);
    if (seen.has(label)) continue;
    seen.add(label);
    options.push({ label, actions: [converted] });
  }
  if (options.length < 2) return null;
  return { question: ask.question.trim() || "Which one?", options };
}

async function requestCompletion(apiKey: string, model: string, user: string, schema: object) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.llmTimeoutMs);
  try {
    const response = await fetch("https://api.sarvam.ai/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json", "api-subscription-key": apiKey },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 500,
        reasoning_effort: null,
        messages: [
          { role: "system", content: `${SYSTEM_PROMPT}\n\n${FEW_SHOTS}` },
          { role: "user", content: responseFormat() === "schema" ? user : `${user}\n\nJSON SCHEMA (follow exactly):\n${JSON.stringify(schema)}` },
        ],
        response_format:
          responseFormat() === "schema"
            ? { type: "json_schema", json_schema: { name: "order_actions", strict: true, schema } }
            : { type: "json_object" },
      }),
    });
    if (!response.ok) throw new Error(`Sarvam chat ${response.status}: ${(await response.text()).slice(0, 200)}`);
    const body = (await response.json()) as { choices?: { message?: { content?: string | null } }[] };
    return body.choices?.[0]?.message?.content ?? "";
  } finally {
    clearTimeout(timer);
  }
}

export function createSarvamUnderstanding(apiKey: string, model: string): UnderstandingProvider {
  return {
    name: `sarvam:${model}`,
    async parse(input) {
      const recent = input.recentTurns.slice(-4).map((turn) => `- "${turn.transcript}" => ${turn.summary || "no change"}`).join("\n") || "(none)";
      const pending = input.pending ? `OPEN QUESTION: ${input.pending.question} (${input.pending.options.map((option) => option.label).join(" | ")})` : "OPEN QUESTION: none";
      const user = `MENU:\n${describeMenu(input)}\n\nCURRENT ORDER:\n${describeOrder(input)}\nLAST CHANGED LINE: ${input.lastLineIds.at(-1) ?? "none"}\nRECENT:\n${recent}\n${pending}\nAMBIGUOUS: ${describeAmbiguous(ambiguousMentions(input), input)}\n\nWAITER SAID: "${input.text}"`;
      const schema = buildActionSchema(input);

      let parsed: z.infer<typeof llmResponse> | null = null;
      let lastError: unknown = null;
      for (let attempt = 0; attempt < 2 && !parsed; attempt++) {
        try {
          parsed = llmResponse.parse(extractJson(await requestCompletion(apiKey, model, user, schema)));
        } catch (error) {
          lastError = error;
          if (error instanceof Error && /Sarvam chat \d|abort/i.test(error.message + error.name)) break;
        }
      }
      if (!parsed) throw lastError instanceof Error ? lastError : new Error(String(lastError));

      const language = detectLanguage(input.text);
      const intent = parsed.intent ?? "none";
      let actions: OrderAction[];
      try {
        actions = (parsed.actions ?? []).map((action) => convertLlmAction(action, input));
      } catch (error) {
        if (error instanceof SoldOutError) return { actions: [], intent: "none", clarify: null, language, provider: this.name, error: error.message };
        throw error;
      }
      const guarded = askInsteadOfGuessing(actions, parsed.ask ? buildClarification(parsed.ask, actions, input) : null, input);
      actions = guarded.actions;
      const clarify = guarded.clarify;
      if (!actions.length && !clarify && intent === "none") {
        return { actions: [], intent, clarify: null, language, provider: this.name, error: "Unclear instruction" };
      }
      return { actions, intent, clarify, language, provider: this.name };
    },
  };
}

export function getUnderstanding(): UnderstandingProvider {
  if (config.understandingProvider === "sarvam" && config.sarvamApiKey) {
    return createSarvamUnderstanding(config.sarvamApiKey, config.sarvamLlmModel);
  }
  return ruleUnderstanding;
}
