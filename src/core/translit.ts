const DEVANAGARI_VOWELS: Record<string, string> = {
  अ: "a", आ: "aa", इ: "i", ई: "ee", उ: "u", ऊ: "oo", ए: "e", ऐ: "ai", ओ: "o", औ: "au", ऋ: "ri", ऑ: "o",
};
const DEVANAGARI_MATRAS: Record<string, string> = {
  "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ृ": "ri", "ॉ": "o", "ॅ": "e",
};
const DEVANAGARI_CONSONANTS: Record<string, string> = {
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "n", च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n", ट: "t", ठ: "th", ड: "d", ढ: "dh",
  ण: "n", त: "t", थ: "th", द: "d", ध: "dh", न: "n", प: "p", फ: "ph", ब: "b", भ: "bh", म: "m", य: "y", र: "r", ल: "l",
  व: "v", श: "sh", ष: "sh", स: "s", ह: "h", ड़: "d", ढ़: "dh", क़: "k", ख़: "kh", ग़: "g", ज़: "z", फ़: "f", ळ: "l",
};
const DEVANAGARI_SIGNS: Record<string, string> = { "ं": "n", "ँ": "n", "ः": "h", "़": "" };
const DEVANAGARI_DIGITS = "०१२३४५६७८९";

const KANNADA_VOWELS: Record<string, string> = {
  ಅ: "a", ಆ: "aa", ಇ: "i", ಈ: "ee", ಉ: "u", ಊ: "oo", ಋ: "ru", ಎ: "e", ಏ: "e", ಐ: "ai", ಒ: "o", ಓ: "o", ಔ: "au",
};
const KANNADA_MATRAS: Record<string, string> = {
  "ಾ": "aa", "ಿ": "i", "ೀ": "ee", "ು": "u", "ೂ": "oo", "ೃ": "ru", "ೆ": "e", "ೇ": "e", "ೈ": "ai", "ೊ": "o", "ೋ": "o", "ೌ": "au",
};
const KANNADA_CONSONANTS: Record<string, string> = {
  ಕ: "k", ಖ: "kh", ಗ: "g", ಘ: "gh", ಙ: "n", ಚ: "ch", ಛ: "chh", ಜ: "j", ಝ: "jh", ಞ: "n", ಟ: "t", ಠ: "th", ಡ: "d", ಢ: "dh",
  ಣ: "n", ತ: "t", ಥ: "th", ದ: "d", ಧ: "dh", ನ: "n", ಪ: "p", ಫ: "ph", ಬ: "b", ಭ: "bh", ಮ: "m", ಯ: "y", ರ: "r", ಲ: "l",
  ವ: "v", ಶ: "sh", ಷ: "sh", ಸ: "s", ಹ: "h", ಳ: "l",
};
const KANNADA_SIGNS: Record<string, string> = { "ಂ": "n", "ಃ": "h" };
const KANNADA_DIGITS = "೦೧೨೩೪೫೬೭೮೯";

type Script = {
  vowels: Record<string, string>;
  matras: Record<string, string>;
  consonants: Record<string, string>;
  signs: Record<string, string>;
  virama: string;
  digits: string;
  schwaDeletion: boolean;
};

const SCRIPTS: Script[] = [
  {
    vowels: DEVANAGARI_VOWELS,
    matras: DEVANAGARI_MATRAS,
    consonants: DEVANAGARI_CONSONANTS,
    signs: DEVANAGARI_SIGNS,
    virama: "्",
    digits: DEVANAGARI_DIGITS,
    schwaDeletion: true,
  },
  {
    vowels: KANNADA_VOWELS,
    matras: KANNADA_MATRAS,
    consonants: KANNADA_CONSONANTS,
    signs: KANNADA_SIGNS,
    virama: "್",
    digits: KANNADA_DIGITS,
    schwaDeletion: false,
  },
];

function scriptOf(char: string) {
  return SCRIPTS.find(
    (script) =>
      char in script.vowels ||
      char in script.matras ||
      char in script.consonants ||
      char in script.signs ||
      char === script.virama ||
      script.digits.includes(char),
  );
}

export function hasIndicScript(text: string) {
  return /[ऀ-ॿಀ-೿]/.test(text);
}

export function detectScript(text: string): "devanagari" | "kannada" | "latin" {
  if (/[ऀ-ॿ]/.test(text)) return "devanagari";
  if (/[ಀ-೿]/.test(text)) return "kannada";
  return "latin";
}

export function transliterate(input: string) {
  if (!hasIndicScript(input)) return input;
  const chars = [...input.normalize("NFC")];
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i];
    const script = scriptOf(char);
    if (!script) {
      out += char;
      continue;
    }
    const digit = script.digits.indexOf(char);
    if (digit >= 0) {
      out += String(digit);
      continue;
    }
    if (char in script.vowels) {
      out += script.vowels[char];
      continue;
    }
    if (char in script.signs) {
      out += script.signs[char];
      continue;
    }
    if (char in script.consonants) {
      out += script.consonants[char];
      const next = chars[i + 1];
      if (next === "़") {
        i++;
      }
      const following = chars[i + 1];
      if (following && following in script.matras) {
        out += script.matras[following];
        i++;
      } else if (following === script.virama) {
        i++;
      } else {
        const atWordEnd = !following || !scriptOf(following);
        if (!(script.schwaDeletion && atWordEnd)) out += "a";
      }
      continue;
    }
  }
  return out;
}
