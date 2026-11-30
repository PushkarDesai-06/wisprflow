import type { Clarification, ClarifyOption, Intent, OrderAction, Understanding } from "./actions";
import { lineLabel } from "./summary";
import { detectScript, transliterate } from "./translit";

export type ParserMenuItem = {
  id: number;
  name: string;
  aliases: string[];
  available: boolean;
  variants: { id: string; name: string }[];
  customisations: { id: string; name: string }[];
};

export type ParserLine = {
  lineId: number;
  itemId: number;
  name: string;
  variantId: string | null;
  variantName: string | null;
  qty: number;
  customisations: string[];
};

export type ParserInput = {
  text: string;
  menu: ParserMenuItem[];
  lines: ParserLine[];
  lastLineIds: number[];
  pending: Clarification | null;
};

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  single: 1, couple: 2, dozen: 12, a: 1, an: 1, another: 1,
  ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, chār: 4, paanch: 5, panch: 5, pach: 5, chhe: 6, chhah: 6, che: 6, chhey: 6,
  saat: 7, sat: 7, aath: 8, ath: 8, nau: 9, das: 10, gyarah: 11, barah: 12, baarah: 12,
  ondu: 1, ond: 1, onde: 1, eradu: 2, yeradu: 2, erdu: 2, mooru: 3, muru: 3, mūru: 3, naalku: 4, nalku: 4, naalaku: 4,
  aidu: 5, aydu: 5, aaru: 6, aru: 6, elu: 7, yelu: 7, entu: 8, yentu: 8, ombattu: 9, hattu: 10,
};
const SOFT_NUMBERS = new Set(["a", "an", "another"]);

const CUSTOMISATION_PHRASES: [string, string[]][] = [
  ["extra_spicy", ["extra spicy", "more spicy", "very spicy", "zyada spicy", "jyada spicy", "zyada teekha", "jyada teekha", "extra teekha", "teekha", "tikha", "spicy", "khara"]],
  ["less_spicy", ["less spicy", "kam spicy", "kam teekha", "not spicy", "no spicy", "mild", "less teekha", "kam khara", "kadime khara"]],
  ["no_onion", ["no onion", "without onion", "bina pyaaz", "bina pyaz", "pyaaz nahi", "pyaz nahi", "onion mat", "eerulli beda"]],
  ["no_garlic", ["no garlic", "without garlic", "bina lahsun", "lahsun nahi", "garlic mat"]],
  ["jain", ["jain"]],
  ["extra_butter", ["extra butter", "more butter", "zyada butter", "butter zyada", "double butter"]],
  ["extra_cheese", ["extra cheese", "more cheese", "cheese"]],
  ["less_oil", ["less oil", "kam tel", "kam oil", "low oil"]],
  ["extra_gravy", ["extra gravy", "more gravy", "zyada gravy"]],
  ["ghee_roast", ["ghee roast", "ghee"]],
  ["less_sugar", ["less sugar", "kam sugar", "kam cheeni", "kam shakkar", "low sugar"]],
  ["no_sugar", ["no sugar", "without sugar", "sugar free", "sugarless", "bina cheeni", "bina sugar"]],
  ["no_ice", ["no ice", "without ice", "bina barf", "bina ice"]],
  ["extra_ice", ["extra ice", "more ice"]],
  ["strong", ["strong", "kadak"]],
  ["extra_chutney", ["extra chutney", "more chutney"]],
  ["well_done", ["well done"]],
];

const VERBS = {
  remove: ["remove", "delete", "cancel", "hata", "hatao", "hatado", "hataiye", "nikal", "nikalo", "nikaal", "nikaalo", "beda", "bedi", "tegi", "tegedu", "tegiri", "drop", "skip", "minus", "nahi chahiye", "nahin chahiye", "mat do", "take off", "take out"],
  decrease: ["kam", "reduce", "less", "decrease", "kum", "kammi"],
  increase: ["more", "extra", "additional", "innondu", "innond", "innu", "increase"],
  set: ["make it", "make that", "make them", "make", "set", "change", "update", "only", "sirf", "bas", "maadi", "madi", "total", "banana", "banao", "bana do", "bana dijiye", "kar do", "kardo", "karo", "kar dijiye", "karde", "kar de"],
  add: ["add", "chahiye", "lao", "laao", "le aao", "dedo", "de do", "dena", "give", "get", "bring", "want", "need", "beku", "kodi", "kodu", "haaki", "haku", "include", "put", "lagao", "laga do", "rakh do"],
};

const INTENT_WORDS: { intent: Intent; patterns: RegExp }[] = [
  { intent: "undo", patterns: /\b(undo|wapas|vapas|revert|galti ho gayi|last wala hatao|pichla hatao|cancel (that|last)|go back)\b/ },
  { intent: "send", patterns: /\b(send|bhej|bhejo|bhej do|fire|kalisi|kalsi|kalsu|kot)\b/ },
  { intent: "review", patterns: /\b(confirm|review|read back|repeat order|order dikhao|check order|summary)\b/ },
];

const PRONOUNS = new Set(["it", "that", "this", "them", "those", "woh", "wo", "vo", "voh", "ye", "yeh", "isko", "usko", "use", "ise", "adu", "idu", "adannu", "same", "last"]);

const FILLER = new Set([
  "please", "plz", "pls", "the", "to", "of", "for", "table", "order", "ka", "ki", "ke", "ko", "se", "me", "mein", "hai", "hain", "ho",
  "ji", "bhai", "sir", "madam", "boss", "na", "bhi", "and", "aur", "also", "with", "plate", "plates", "piece", "pieces", "pcs",
  "glass", "glasses", "cup", "cups", "bowl", "bowls", "portion", "portions", "just", "now", "then", "phir", "i", "we", "us", "me",
  "you", "can", "could", "would", "let", "lets", "have", "has", "is", "are", "was", "be", "on", "in", "at", "from", "by",
  "wala", "wali", "wale", "vala", "vali", "dijiye", "dijie", "kijiye", "do", "de", "kar", "karo", "karna", "karde", "dena", "okay", "ok",
  "haan", "yes", "nahi", "no", "not", "bola", "tha", "thi", "said", "instead", "jagah", "badle", "one", "kitchen", "beku", "kodi",
  "maadi", "madi", "matte", "mattu", "anna", "akka", "saar", "swalpa", "uh", "um", "hmm", "like", "some", "something",
]);

const CORRECTION_MARKERS = /\b(bola tha|boli thi|i said|i meant|not|nahi|nahin|instead of|ki jagah|ke badle|replace|galat|wrong|change|badal|badlo)\b/;

export function fold(word: string) {
  let w = word.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  w = w
    .replace(/chh/g, "c")
    .replace(/ch/g, "c")
    .replace(/sh/g, "s")
    .replace(/ph/g, "f")
    .replace(/([kgtdbj])h/g, "$1")
    .replace(/w/g, "v")
    .replace(/z/g, "j")
    .replace(/q/g, "k")
    .replace(/ck/g, "k")
    .replace(/x/g, "ks")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/ou/g, "u")
    .replace(/y/g, "i")
    .replace(/(.)\1+/g, "$1");
  if (w.length > 4 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  if (w.length > 4 && w.endsWith("e")) w = `${w.slice(0, -1)}a`;
  return w;
}

function levenshtein(a: string, b: string) {
  if (a === b) return 0;
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = temp;
    }
  }
  return dp[b.length];
}

function tokenSimilar(a: string, b: string, threshold = 0.75) {
  if (a === b) return 1;
  const longest = Math.max(a.length, b.length);
  if (Math.min(a.length, b.length) < 4) return 0;
  const ratio = 1 - levenshtein(a, b) / longest;
  return ratio >= threshold ? ratio : 0;
}

function consonantSkeleton(word: string) {
  return word[0] + word.slice(1).replace(/[aeiou]/g, "");
}

function soundsAlike(a: string, b: string) {
  if (!a || !b) return false;
  if (tokenSimilar(a, b)) return true;
  if (Math.min(a.length, b.length) < 3) return a === b;
  const [x, y] = [consonantSkeleton(a), consonantSkeleton(b)];
  return x === y || x.replace(/l/g, "") === y.replace(/l/g, "");
}

const COMMAND_WORDS = new Set(
  [...Object.values(VERBS).flat(), ...CUSTOMISATION_PHRASES.flatMap(([, phrases]) => phrases), "send", "bhej", "bhejo", "kitchen", "undo", "wapas", "confirm", "review", "without", "bina", "actually", "sorry"]
    .flatMap((phrase) => phrase.split(" ")),
);

export function normalize(text: string) {
  return transliterate(text)
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9À-ɏ\s,.;&?!-]/g, " ")
    .replace(/(\d)([a-z])/g, "$1 $2")
    .replace(/([a-z])(\d)/g, "$1 $2")
    .replace(/[.;!?]+/g, " , ")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type Token = { raw: string; folded: string; used: boolean };

type Mention = {
  start: number;
  end: number;
  itemIds: number[];
  exact: boolean;
  variantId?: string | null;
  variantWithout?: string;
};

type Entry = { itemId: number; tokens: string[] };

function buildEntries(menu: ParserMenuItem[]) {
  const entries: Entry[] = [];
  for (const item of menu) {
    const names = new Set([item.name, ...item.aliases].map((name) => normalize(name)).filter(Boolean));
    for (const name of names) entries.push({ itemId: item.id, tokens: name.split(" ").map(fold) });
  }
  return entries;
}

function tokenize(text: string): Token[] {
  return text
    .split(" ")
    .filter(Boolean)
    .map((raw) => ({ raw, folded: fold(raw), used: false }));
}

function phraseAt(tokens: Token[], start: number, phrase: string[]) {
  if (start + phrase.length > tokens.length) return false;
  for (let k = 0; k < phrase.length; k++) {
    if (tokens[start + k].used) return false;
    const token = tokens[start + k];
    if (token.raw !== phrase[k]) return false;
  }
  return true;
}

function findPhrase(tokens: Token[], phrases: string[]) {
  for (const phrase of [...phrases].sort((a, b) => b.split(" ").length - a.split(" ").length)) {
    const parts = phrase.split(" ");
    for (let i = 0; i < tokens.length; i++) if (phraseAt(tokens, i, parts)) return { start: i, end: i + parts.length - 1 };
  }
  return null;
}

function hasPhrase(tokens: Token[], phrases: string[]) {
  return findPhrase(tokens, phrases) !== null;
}

function findMentions(tokens: Token[], entries: Entry[], menu: ParserMenuItem[]) {
  const mentions: Mention[] = [];
  const candidates: { start: number; end: number; itemId: number; score: number }[] = [];
  for (const entry of entries) {
    for (let i = 0; i + entry.tokens.length <= tokens.length; i++) {
      let score = 0;
      let ok = true;
      for (let k = 0; k < entry.tokens.length; k++) {
        const token = tokens[i + k];
        const similarity = token.used ? 0 : tokenSimilar(token.folded, entry.tokens[k]);
        if (!similarity) {
          ok = false;
          break;
        }
        score += similarity;
      }
      if (ok) candidates.push({ start: i, end: i + entry.tokens.length - 1, itemId: entry.itemId, score });
    }
  }
  candidates.sort((a, b) => b.end - b.start - (a.end - a.start) || b.score - a.score);
  for (const candidate of candidates) {
    if (tokens.slice(candidate.start, candidate.end + 1).some((token) => token.used)) continue;
    const ties = candidates.filter(
      (other) =>
        other.start === candidate.start &&
        other.end === candidate.end &&
        Math.abs(other.score - candidate.score) < 0.01,
    );
    const itemIds = [...new Set(ties.map((tie) => tie.itemId))];
    for (let k = candidate.start; k <= candidate.end; k++) tokens[k].used = true;
    mentions.push({ start: candidate.start, end: candidate.end, itemIds, exact: true });
  }

  const vocabulary = new Map<string, Set<number>>();
  for (const entry of entries)
    for (const token of entry.tokens) {
      if (FILLER.has(token) || token.length < 3) continue;
      const set = vocabulary.get(token) ?? new Set<number>();
      set.add(entry.itemId);
      vocabulary.set(token, set);
    }
  const variantWords = new Set(menu.flatMap((item) => item.variants.map((variant) => fold(variant.name))));
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.used || FILLER.has(token.raw) || COMMAND_WORDS.has(token.raw) || PRONOUNS.has(token.raw) || token.raw in NUMBER_WORDS || /^\d+$/.test(token.raw)) continue;
    if ([...variantWords].some((word) => soundsAlike(word, token.folded))) continue;
    const matched = new Set<number>();
    for (const [word, ids] of vocabulary)
      if (word[0] === token.folded[0] && tokenSimilar(token.folded, word, 0.8)) for (const id of ids) matched.add(id);
    if (matched.size) {
      token.used = true;
      const previous = mentions.find((mention) => !mention.exact && mention.end === i - 1);
      if (previous) {
        previous.itemIds = previous.itemIds.filter((id) => matched.has(id));
        previous.end = i;
      } else mentions.push({ start: i, end: i, itemIds: [...matched], exact: false });
    }
  }

  for (const mention of mentions) {
    if (mention.itemIds.length !== 1) continue;
    const item = menu.find((candidate) => candidate.id === mention.itemIds[0]);
    if (!item?.variants.length) continue;
    for (const index of [mention.start - 1, mention.start - 2, mention.end + 1, mention.end + 2]) {
      const token = tokens[index];
      if (!token || token.used) continue;
      const variant = item.variants.find((candidate) => soundsAlike(fold(candidate.name), token.folded));
      if (!variant) continue;
      const without = tokens[index - 1] && ["without", "bina", "no", "binaa"].includes(tokens[index - 1].raw);
      token.used = true;
      if (without) {
        tokens[index - 1].used = true;
        mention.variantWithout = variant.id;
      } else mention.variantId = variant.id;
      break;
    }
  }
  return mentions.sort((a, b) => a.start - b.start);
}

function findNumbers(tokens: Token[]) {
  const numbers: { index: number; value: number; soft: boolean }[] = [];
  tokens.forEach((token, index) => {
    if (token.used) return;
    if (/^\d+$/.test(token.raw)) numbers.push({ index, value: Number(token.raw), soft: false });
    else if (token.raw in NUMBER_WORDS) {
      if (token.raw === "do") {
        const previous = tokens[index - 1]?.raw ?? "";
        if (["kar", "de", "hata", "nikal", "nikaal", "bhej", "laga", "bana", "rakh", "la", "daal", "dal", "ghata", "badha", "mat"].includes(previous)) return;
      }
      numbers.push({ index, value: NUMBER_WORDS[token.raw], soft: SOFT_NUMBERS.has(token.raw) });
    }
  });
  return numbers;
}

const CUSTOMISATION_INDEX = CUSTOMISATION_PHRASES.flatMap(([id, phrases]) => phrases.map((phrase) => ({ id, parts: phrase.split(" ") }))).sort(
  (a, b) => b.parts.length - a.parts.length,
);

function customisationIndexFor(menu: ParserMenuItem[]) {
  const known = new Set(CUSTOMISATION_INDEX.map((entry) => `${entry.id}|${entry.parts.join(" ")}`));
  const dynamic = menu
    .flatMap((item) => item.customisations.map((custom) => ({ id: custom.id, parts: normalize(custom.name).split(" ") })))
    .filter((entry) => entry.parts.join("") && !known.has(`${entry.id}|${entry.parts.join(" ")}`));
  return [...CUSTOMISATION_INDEX, ...dynamic].sort((a, b) => b.parts.length - a.parts.length);
}

function extractCustomisations(tokens: Token[], index = CUSTOMISATION_INDEX) {
  const found: string[] = [];
  for (const { id, parts } of index) {
    for (let i = 0; i < tokens.length; i++) {
      if (!phraseAt(tokens, i, parts)) continue;
      for (let k = i; k < i + parts.length; k++) tokens[k].used = true;
      if (!found.includes(id)) found.push(id);
    }
  }
  return found;
}

type Verb = "add" | "remove" | "set" | "increase" | "decrease" | "customise" | null;

function detectVerb(tokens: Token[]): Verb {
  const words = tokens.filter((token) => !token.used);
  if (hasPhrase(words, VERBS.remove)) return "remove";
  if (hasPhrase(words, ["ek kam", "one less"]) || hasPhrase(words, VERBS.decrease)) return "decrease";
  if (hasPhrase(words, VERBS.increase)) return "increase";
  if (hasPhrase(words, VERBS.add)) return "add";
  if (hasPhrase(words, VERBS.set)) return "set";
  return null;
}

const VERB_PARTICLES = new Set(["kar", "de", "hata", "nikal", "nikaal", "bhej", "laga", "rakh", "bana", "la", "mat"]);

function protectMoreIdiom(text: string) {
  const words = text.split(" ");
  const counts = new Set(["ek", "one", "do", "two", "teen", "three"]);
  for (let i = 0; i < words.length - 1; i++) {
    if (!counts.has(words[i]) || words[i + 1] !== "aur") continue;
    if (VERB_PARTICLES.has(words[i - 1] ?? "")) continue;
    const next = words[i + 2] ?? "";
    if (!next || next in NUMBER_WORDS || /^\d+$/.test(next) || COMMAND_WORDS.has(next)) continue;
    words[i + 1] = "more";
  }
  return words.join(" ");
}

function splitClauses(text: string) {
  return protectMoreIdiom(text)
    .split(/\s*,\s*|\s+(?:and|aur|or|mattu|matthu|also|plus|then|phir|uske baad|aani|&)\s+/)
    .map((clause) => clause.trim())
    .filter(Boolean);
}

type ParseState = {
  customisationIndex: ReturnType<typeof customisationIndexFor>;
  menu: ParserMenuItem[];
  lines: ParserLine[];
  lastLineIds: number[];
  entries: Entry[];
};

function linesForMention(state: ParseState, mention: Mention) {
  return state.lines.filter(
    (line) =>
      mention.itemIds.includes(line.itemId) &&
      (!mention.variantId || line.variantId === mention.variantId) &&
      (!mention.variantWithout || line.variantId === mention.variantWithout || line.variantId !== null),
  );
}

function contextLine(state: ParseState) {
  for (let i = state.lastLineIds.length - 1; i >= 0; i--) {
    const line = state.lines.find((candidate) => candidate.lineId === state.lastLineIds[i]);
    if (line) return line;
  }
  if (state.lines.length === 1) return state.lines[0];
  return null;
}

function itemName(state: ParseState, itemId: number) {
  return state.menu.find((item) => item.id === itemId)?.name ?? `Item ${itemId}`;
}

function plainVariantFor(item: ParserMenuItem | undefined, without: string) {
  return item?.variants.find((variant) => variant.id !== without && /plain|regular|normal|sada/i.test(variant.name)) ??
    item?.variants.find((variant) => variant.id !== without);
}

type ClauseResult = { actions: OrderAction[]; clarify: Clarification | null; errors: string[]; verb: Verb };

function parseClause(clause: string, state: ParseState, inheritedVerb: Verb): ClauseResult {
  const tokens = tokenize(clause);
  const customisations = extractCustomisations(tokens, state.customisationIndex);
  const mentions = findMentions(tokens, state.entries, state.menu);
  const explicitVerb = detectVerb(tokens);
  const numbers = findNumbers(tokens);
  const hasPronoun = tokens.some((token) => PRONOUNS.has(token.raw));
  let verb: Verb = explicitVerb ?? (mentions.length ? (customisations.length ? "customise" : inheritedVerb ?? "add") : inheritedVerb);
  if (!explicitVerb && !mentions.length && customisations.length) verb = "customise";
  if (verb === "set" && customisations.length && !numbers.some((n) => !n.soft)) verb = "customise";
  const allInOrder = mentions.length > 0 && mentions.every((mention) => linesForMention(state, mention).length > 0);
  if (verb === "add" && customisations.length && !explicitVerb && allInOrder && !numbers.length) verb = "customise";
  const variantChange = mentions.some(
    (mention) =>
      mention.variantWithout !== undefined ||
      (mention.variantId && linesForMention({ ...state }, { ...mention, variantId: null }).some((line) => line.variantId !== mention.variantId)),
  );
  if (!explicitVerb && allInOrder && variantChange && (inheritedVerb === null || inheritedVerb === "add")) verb = "customise";

  const actions: OrderAction[] = [];
  const errors: string[] = [];
  let clarify: Clarification | null = null;
  const assigned = new Set<number>();

  const qtyFor = (mention: Mention | null) => {
    if (!mention) {
      const candidate = numbers.find((n) => !assigned.has(n.index) && !n.soft) ?? numbers.find((n) => !assigned.has(n.index));
      if (candidate) assigned.add(candidate.index);
      return candidate?.value;
    }
    const before = numbers.filter((n) => !assigned.has(n.index) && n.index < mention.start && n.index >= mention.start - 3).pop();
    const after = numbers.find((n) => !assigned.has(n.index) && n.index > mention.end && n.index <= mention.end + 3);
    const pick = before ?? after;
    if (pick) assigned.add(pick.index);
    return pick?.value;
  };

  const applyToLine = (line: ParserLine, qty: number | undefined, mention: Mention | null) => {
    switch (verb) {
      case "remove":
        actions.push(qty && qty < line.qty ? { type: "remove", lineId: line.lineId, qty } : { type: "remove", lineId: line.lineId });
        break;
      case "decrease":
        actions.push({ type: "change_quantity", lineId: line.lineId, delta: -(qty ?? 1) });
        break;
      case "increase":
        actions.push({ type: "change_quantity", lineId: line.lineId, delta: qty ?? 1 });
        break;
      case "set":
        if (qty === undefined) {
          if (mention?.variantId && mention.variantId !== line.variantId) actions.push({ type: "set_variant", lineId: line.lineId, variantId: mention.variantId });
          else errors.push(`How many ${lineLabel(line)}?`);
        } else actions.push({ type: "set_quantity", lineId: line.lineId, qty });
        break;
      case "add":
        actions.push({ type: "change_quantity", lineId: line.lineId, delta: qty ?? 1 });
        break;
      default: {
        const targetVariant =
          mention?.variantWithout !== undefined
            ? plainVariantFor(state.menu.find((item) => item.id === line.itemId), mention.variantWithout)?.id
            : mention?.variantId && mention.variantId !== line.variantId
              ? mention.variantId
              : undefined;
        const allowed = state.menu.find((item) => item.id === line.itemId)?.customisations.map((c) => c.id) ?? [];
        const newCustoms = customisations.filter((id) => allowed.includes(id));
        if (customisations.length && !newCustoms.length) {
          errors.push(`${line.name} cannot be made ${customisations.join(", ").replace(/_/g, " ")}`);
          break;
        }
        if (!targetVariant && !newCustoms.length) {
          if (qty !== undefined) actions.push({ type: "set_quantity", lineId: line.lineId, qty });
          break;
        }
        if (qty !== undefined && qty < line.qty) {
          actions.push({ type: "remove", lineId: line.lineId, qty });
          const opposite: Record<string, string> = { less_spicy: "extra_spicy", extra_spicy: "less_spicy" };
          const merged = [...line.customisations.filter((id) => !newCustoms.some((c) => opposite[c] === id)), ...newCustoms];
          actions.push({ type: "add", itemId: line.itemId, variantId: targetVariant ?? line.variantId, qty, customisations: [...new Set(merged)] });
        } else {
          if (targetVariant) actions.push({ type: "set_variant", lineId: line.lineId, variantId: targetVariant });
          if (newCustoms.length) actions.push({ type: "customise", lineId: line.lineId, add: newCustoms });
        }
      }
    }
  };

  if (!mentions.length) {
    if (!verb && !customisations.length) return { actions, clarify, errors, verb };
    const line = hasPronoun || verb === "set" || verb === "customise" || verb === "increase" || verb === "decrease" || verb === "remove" ? contextLine(state) : null;
    if (!line) {
      if (state.lines.length > 1 && verb) {
        const qty = qtyFor(null);
        const options = state.lines.slice(-4).map((candidate) => {
          const saved = actions.length;
          applyToLine(candidate, qty, null);
          const optionActions = actions.splice(saved);
          return { label: lineLabel(candidate), actions: optionActions };
        });
        clarify = { question: "Which item?", options: options.filter((option) => option.actions.length) };
      } else if (verb) errors.push("I could not find a dish in that instruction");
      return { actions, clarify, errors, verb };
    }
    applyToLine(line, qtyFor(null), null);
    return { actions, clarify, errors, verb };
  }

  for (const mention of mentions) {
    const qty = qtyFor(mention);
    const existing = linesForMention(state, mention);
    if (verb !== "add" && verb !== null) {
      if (existing.length === 1) {
        applyToLine(existing[0], qty, mention);
        continue;
      }
      if (existing.length > 1) {
        const exactVariant = mention.variantId ? existing.filter((line) => line.variantId === mention.variantId) : [];
        if (exactVariant.length === 1) {
          applyToLine(exactVariant[0], qty, mention);
          continue;
        }
        const context = existing.find((line) => state.lastLineIds.includes(line.lineId));
        if (hasPronoun && context) {
          applyToLine(context, qty, mention);
          continue;
        }
        clarify = {
          question: questionFor(state.menu, existing.map((line) => line.itemId)),
          options: existing.map((line) => {
            const saved = actions.length;
            applyToLine(line, qty, mention);
            return { label: lineLabel(line), actions: actions.splice(saved) };
          }),
        };
        continue;
      }
      if (verb === "remove" || verb === "decrease") {
        errors.push(`${mention.itemIds.length === 1 ? itemName(state, mention.itemIds[0]) : "That dish"} is not in this order`);
        continue;
      }
    }

    const available = mention.itemIds.filter((id) => state.menu.find((item) => item.id === id)?.available);
    if (!available.length) {
      const name = mention.itemIds.length === 1 ? itemName(state, mention.itemIds[0]) : "That dish";
      errors.push(`${name} is not available right now`);
      continue;
    }
    const addQty = verb === "set" || verb === "increase" || verb === "add" || verb === "customise" ? qty ?? 1 : qty ?? 1;
    const buildAdd = (itemId: number): OrderAction => {
      const item = state.menu.find((candidate) => candidate.id === itemId);
      const allowed = item?.customisations.map((c) => c.id) ?? [];
      const variantId =
        mention.variantWithout !== undefined ? (plainVariantFor(item, mention.variantWithout)?.id ?? null) : (mention.variantId ?? null);
      return {
        type: "add",
        itemId,
        variantId,
        qty: addQty,
        customisations: customisations.filter((id) => allowed.includes(id)),
      };
    };
    if (available.length === 1) {
      actions.push(buildAdd(available[0]));
    } else {
      clarify = {
        question: questionFor(state.menu, available),
        options: available.slice(0, 6).map((id) => ({ label: itemName(state, id), actions: [buildAdd(id)] })),
      };
    }
  }
  return { actions, clarify, errors, verb };
}

const ORDINAL_INDEX: Record<string, number> = {
  first: 0, pehla: 0, pehle: 0, modalu: 0, "1st": 0, second: 1, dusra: 1, doosra: 1, "2nd": 1, third: 2, teesra: 2, "3rd": 2, fourth: 3, chautha: 3,
};
const ORDINALS = new Set(Object.keys(ORDINAL_INDEX));

function matchPendingOption(text: string, pending: Clarification) {
  const normalized = normalize(text);
  for (const [word, index] of Object.entries(ORDINAL_INDEX))
    if (new RegExp(`\\b${word}\\b`).test(normalized) && pending.options[index]) return pending.options[index];
  const tokens = normalized.split(" ").map(fold);
  const labels = pending.options.map((option) => normalize(option.label).split(" ").map(fold));
  const sharedByAll = (word: string) => labels.every((label) => label.includes(word));
  const scores = labels.map((label) => {
    const distinctive = label.filter((word) => !sharedByAll(word));
    const words = distinctive.length ? distinctive : label;
    return words.filter((word) => tokens.some((token) => soundsAlike(token, word))).length / words.length;
  });
  const best = Math.max(...scores);
  const winners = scores.flatMap((score, index) => (Math.abs(score - best) < 0.01 ? [index] : []));
  return best >= 0.5 && winners.length === 1 ? pending.options[winners[0]] : null;
}

export function detectLanguage(text: string) {
  const script = detectScript(text);
  if (script === "devanagari") return "hi-IN";
  if (script === "kannada") return "kn-IN";
  const normalized = ` ${normalize(text)} `;
  if (/ (ondu|eradu|mooru|beku|beda|kodi|maadi|innondu|mattu|swalpa) /.test(normalized)) return "kn-IN";
  if (/ (kar|karo|hata|ek|aur|chahiye|wala|nahi|bhej|kam|zyada|do (?!you)) /.test(normalized)) return "hi-IN";
  return "en-IN";
}

export function questionFor(menu: ParserMenuItem[], itemIds: number[]) {
  const names = [...new Set(itemIds)].map((id) => (menu.find((item) => item.id === id)?.name ?? "").toLowerCase());
  if (names.length === 1 && names[0]) return `Which ${names[0]}?`;
  const [first = [], ...rest] = names.map((name) => name.split(" "));
  const shared = first.filter((word) => word && rest.every((other) => other.includes(word)));
  return `Which ${shared.at(-1) ?? "one"}?`;
}

export type MenuMention = { phrase: string; itemIds: number[]; variantId: string | null; variantSpoken: boolean };
export type Ambiguity = { phrase: string; itemIds: number[]; question: string; qty: number | null };

function analyseMentions(input: Pick<ParserInput, "text" | "menu">) {
  const entries = buildEntries(input.menu);
  const available = new Set(input.menu.filter((item) => item.available).map((item) => item.id));
  return splitClauses(normalize(input.text)).map((clause) => {
    const tokens = tokenize(clause);
    const mentions = findMentions(tokens, entries, input.menu).map((mention) => {
      const words = tokens.slice(mention.start, mention.end + 1);
      const item = mention.itemIds.length === 1 ? input.menu.find((candidate) => candidate.id === mention.itemIds[0]) : undefined;
      const namedInPhrase = item?.variants.find((variant) => words.some((word) => soundsAlike(word.folded, fold(variant.name))));
      return {
        ...mention,
        variantId: mention.variantId ?? namedInPhrase?.id ?? null,
        itemIds: mention.itemIds.filter((id) => available.has(id)),
        phrase: words.map((token) => token.raw).join(" "),
      };
    });
    return { tokens, mentions: mentions.filter((mention) => mention.itemIds.length > 0) };
  });
}

export function findMenuMentions(input: Pick<ParserInput, "text" | "menu">): MenuMention[] {
  return analyseMentions(input).flatMap(({ mentions }) =>
    mentions.map((mention) => ({
      phrase: mention.phrase,
      itemIds: mention.itemIds,
      variantId: mention.variantId,
      variantSpoken: mention.variantId != null || mention.variantWithout !== undefined,
    })),
  );
}

function nameWords(name: string) {
  return normalize(name).split(" ").filter(Boolean).map(fold);
}

export function findAmbiguities(input: Pick<ParserInput, "text" | "menu">): Ambiguity[] {
  const clauses = analyseMentions(input);
  const freeWords = clauses.flatMap(({ tokens, mentions }) =>
    tokens
      .filter((_, index) => !mentions.some((mention) => mention.itemIds.length === 1 && index >= mention.start && index <= mention.end))
      .map((token) => token.folded),
  );
  const namedApart = (itemId: number, mentionWords: string[]) => {
    const item = input.menu.find((candidate) => candidate.id === itemId);
    return [item?.name ?? "", ...(item?.aliases ?? [])].some((name) => {
      const extra = nameWords(name).filter((word) => !FILLER.has(word) && !mentionWords.some((own) => soundsAlike(own, word)));
      return extra.length > 0 && extra.every((word) => freeWords.some((spoken) => soundsAlike(spoken, word)));
    });
  };
  const namedExactly = new Set(clauses.flatMap(({ mentions }) => mentions.filter((mention) => mention.itemIds.length === 1).map((mention) => mention.itemIds[0])));
  return clauses.flatMap(({ tokens, mentions }) => {
    const numbers = findNumbers(tokens);
    const spokenQty = (start: number, end: number) =>
      numbers.filter((n) => n.index < start && n.index >= start - 3).pop()?.value ??
      numbers.find((n) => n.index > end && n.index <= end + 3)?.value ??
      null;
    return mentions
      .filter((mention) => mention.itemIds.length > 1)
      .filter((mention) => {
        const mentionWords = tokens.slice(mention.start, mention.end + 1).map((token) => token.folded);
        return !mention.itemIds.some((id) => namedExactly.has(id) || namedApart(id, mentionWords));
      })
      .map((mention) => ({
        phrase: mention.phrase,
        itemIds: mention.itemIds,
        question: questionFor(input.menu, mention.itemIds),
        qty: spokenQty(mention.start, mention.end),
      }));
  });
}

const ANSWER_FILLER = new Set(["wala", "wali", "wale", "vala", "vali", "one", "the", "please", "dena", "de", "do", "dijiye", "chahiye", "haan", "yes", "ok", "okay", "ji", "bhai"]);

export function answerToPending(text: string, pending: Clarification): number {
  const option = matchPendingOption(text, pending);
  if (!option) return -1;
  const labelWords = pending.options.flatMap((candidate) => normalize(candidate.label).split(" ").map(fold));
  const leftover = normalize(text)
    .split(" ")
    .filter((word) => word && !ANSWER_FILLER.has(word) && !FILLER.has(word) && !(word in NUMBER_WORDS) && !/^\d+$/.test(word) && !ORDINALS.has(word))
    .filter((word) => !labelWords.some((label) => soundsAlike(fold(word), label)));
  return leftover.length ? -1 : pending.options.indexOf(option);
}

export function wordSpoken(text: string, word: string) {
  const spoken = normalize(text).split(" ").map(fold);
  return nameWords(word).every((wanted) => spoken.some((candidate) => soundsAlike(candidate, wanted)));
}

export function parseCommand(input: ParserInput): Understanding {
  const language = detectLanguage(input.text);
  const base: Understanding = { actions: [], intent: "none", clarify: null, language, provider: "rule" };
  const text = normalize(input.text);
  if (!text) return { ...base, error: "I did not catch that" };

  if (input.pending) {
    const index = answerToPending(input.text, input.pending);
    if (index >= 0) return { ...base, actions: input.pending.options[index].actions };
  }

  const state: ParseState = { customisationIndex: customisationIndexFor(input.menu), menu: input.menu, lines: input.lines, lastLineIds: input.lastLineIds, entries: buildEntries(input.menu) };

  if (CORRECTION_MARKERS.test(text)) {
    const tokens = tokenize(text);
    const mentions = findMentions(tokens, state.entries, state.menu).filter((mention) => mention.itemIds.length >= 1);
    if (mentions.length === 2) {
      const inOrder = mentions.map((mention) => linesForMention(state, mention));
      const oldIndex = inOrder.findIndex((lines) => lines.length === 1);
      const newIndex = oldIndex === 0 ? 1 : 0;
      const newMention = mentions[newIndex];
      const newIds = newMention.itemIds.filter((id) => state.menu.find((item) => item.id === id)?.available);
      if (oldIndex >= 0 && inOrder[newIndex].length === 0 && newIds.length === 1) {
        return {
          ...base,
          actions: [{ type: "replace", lineId: inOrder[oldIndex][0].lineId, itemId: newIds[0], variantId: newMention.variantId ?? null }],
        };
      }
    }
  }

  let intent: Intent = "none";
  const actions: OrderAction[] = [];
  const errors: string[] = [];
  let clarify: Clarification | null = null;
  let inheritedVerb: Verb = null;
  for (const clause of splitClauses(text)) {
    const clauseIntent = INTENT_WORDS.find(({ patterns }) => patterns.test(clause));
    const hasItems = findMentions(tokenize(clause), state.entries, state.menu).length > 0;
    if (clauseIntent && !(clauseIntent.intent === "undo" && hasItems)) {
      intent = clauseIntent.intent;
      if (!hasItems || clauseIntent.intent === "send") {
        const remaining = clause.replace(clauseIntent.patterns, " ").trim();
        if (!hasItems || !remaining) continue;
      }
    }
    const result = parseClause(clause, state, inheritedVerb);
    actions.push(...result.actions);
    errors.push(...result.errors);
    if (result.clarify && !clarify) clarify = result.clarify;
    if (result.verb && result.verb !== "customise") inheritedVerb = result.verb;
  }

  if (!actions.length && !clarify && intent === "none") {
    return { ...base, error: errors[0] ?? "I could not match that to the menu. Please repeat." };
  }
  return { ...base, actions, intent, clarify, error: errors[0] };
}
