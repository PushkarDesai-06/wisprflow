import { SEED_MENU } from "../src/server/seed";
import { createSarvamUnderstanding } from "../src/server/understanding";

let id = 0;
const menu = SEED_MENU.flatMap((group) =>
  group.items.map((item) => ({
    id: ++id,
    name: item.name,
    aliases: item.aliases,
    available: item.available ?? true,
    variants: (item.variants ?? []).map(({ id, name }) => ({ id, name })),
    customisations: (item.customisations ?? []).map(({ id, name }) => ({ id, name })),
  })),
);
const lines = [
  { lineId: 1, itemId: 19, name: "Naan", variantId: "butter", variantName: "Butter", qty: 2, customisations: [] },
  { lineId: 2, itemId: 8, name: "Paneer Butter Masala", variantId: null, variantName: null, qty: 1, customisations: [] },
  { lineId: 3, itemId: 34, name: "Fresh Lime Soda", variantId: "sweet", variantName: "Sweet", qty: 3, customisations: [] },
];

type Case = { text: string; expect: string };
const cases: Case[] = [
  { text: "naan four kar do aur ek soda hata do", expect: '[{"type":"set_quantity","lineId":1,"qty":4},{"type":"remove","lineId":3,"qty":1}]' },
  { text: "make the paneer less spicy", expect: '[{"type":"customise","lineId":2,"add":["less_spicy"],"remove":[]}]' },
  { text: "add one chicken", expect: "ask" },
  { text: "ondu masala dose mattu eradu coffee", expect: '[{"type":"add","itemId":27,"variantId":null,"qty":1,"customisations":[]},{"type":"add","itemId":32,"variantId":null,"qty":2,"customisations":[]}]' },
  { text: "make it four", expect: '[{"type":"set_quantity","lineId":3,"qty":4}]' },
  { text: "do aur naan", expect: '[{"type":"change_quantity","lineId":1,"delta":2}]' },
  { text: "woh paneer hata do", expect: '[{"type":"remove","lineId":2}]' },
  { text: "Paneer tikka bola tha, paneer butter masala nahi", expect: '[{"type":"replace","lineId":2,"itemId":1,"variantId":null}]' },
  { text: "send the order to the kitchen", expect: "send" },
  { text: "ek fish amritsari", expect: "nothing" },
  {
    text: "inme se 2 soda salted kar do",
    expect: '[{"type":"remove","lineId":3,"qty":2},{"type":"add","itemId":34,"variantId":"salted","qty":2,"customisations":[]}]',
  },
  { text: "sab soda salted kar do", expect: '[{"type":"set_variant","lineId":3,"variantId":"salted"}]' },
  { text: "4 नान", expect: "ask" },
  {
    text: "3 chicken बिरयानी कर दो। उसमें से 2 full और 1 half होना चाहिए।",
    expect: '[{"type":"add","itemId":25,"variantId":"full","qty":2,"customisations":[]},{"type":"add","itemId":25,"variantId":"half","qty":1,"customisations":[]}]',
  },
  {
    text: "Add 5 full chicken biryanis, make 2 of them less spicy and 3 of them more spicy.",
    expect: '[{"type":"add","itemId":25,"variantId":"full","qty":2,"customisations":["less_spicy"]},{"type":"add","itemId":25,"variantId":"full","qty":3,"customisations":["extra_spicy"]}]',
  },
];

const model = process.argv[2] ?? "sarvam-105b-conversations";
const provider = createSarvamUnderstanding(process.env.SARVAM_API_KEY ?? "", model);
let passed = 0;
const latencies: number[] = [];
for (const { text, expect } of cases) {
  const started = performance.now();
  let verdict = "FAIL";
  let detail = "";
  try {
    const result = await provider.parse({ text, menu, lines, lastLineIds: [3], pending: null, recentTurns: [] });
    const got = JSON.stringify(result.actions);
    detail = `${got}${result.clarify ? ` ask:${result.clarify.options.map((o) => o.label).join("/")}` : ""} intent:${result.intent}`;
    const ok =
      expect === "ask" ? Boolean(result.clarify) && !result.actions.length
      : expect === "send" ? result.intent === "send"
      : expect === "nothing" ? !result.actions.length && /not available/.test(result.error ?? "")
      : got === expect;
    if (ok) {
      verdict = "PASS";
      passed++;
    }
  } catch (error) {
    detail = `ERROR ${String(error).slice(0, 140)}`;
  }
  const ms = Math.round(performance.now() - started);
  latencies.push(ms);
  console.log(`${verdict} ${String(ms).padStart(5)}ms  ${text}\n        ${detail}`);
}
latencies.sort((a, b) => a - b);
console.log(`\n${model}: ${passed}/${cases.length} passed, median ${latencies[Math.floor(latencies.length / 2)]}ms, max ${latencies.at(-1)}ms`);
