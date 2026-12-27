import { ALLERGENS, type Allergen, allergensIn } from "../allergens";

const YES = new Set([
  "yes",
  "yep",
  "yeah",
  "yup",
  "ok",
  "okay",
  "sure",
  "confirm",
  "confirmed",
  "proceed",
  "haan",
  "han",
  "haa",
  "ji",
  "bilkul",
  "हाँ",
  "हां",
  "जी",
]);
const YES_PHRASES = [
  "go ahead",
  "place it",
  "place the order",
  "place order",
  "order it",
  "do it",
  "sounds good",
  "looks good",
  "theek hai",
  "thik hai",
  "kar do",
  "kardo",
  "mangwa do",
  "manga do",
  "order karo",
  "order kar do",
];
const FILLER = new Set([
  "please",
  "pls",
  "thanks",
  "thank",
  "you",
  "the",
  "order",
  "it",
  "that",
  "this",
  "is",
  "fine",
  "good",
  "great",
  "perfect",
  "genie",
  "now",
  "go",
  "ahead",
  "place",
  "do",
  "sounds",
  "looks",
  "theek",
  "thik",
  "hai",
  "kar",
  "kardo",
  "karo",
  "mangwa",
  "manga",
  "bhai",
  "again",
  "i",
  "am",
  "im",
  "m",
  "sir",
]);

/**
 * True only when every word belongs to a plain yes. "Yes but make it two" is not a yes to
 * the preview, so anything unexpected goes to the model and nothing is ordered.
 */
export function isClearYes(text: string): boolean {
  if (/[?？]|^\s*(?:is|am|do i)\b/i.test(text)) return false;
  const words = text
    .toLowerCase()
    .normalize("NFC")
    .replace(/['’]/g, "")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);
  if (!words.length || words.length > 10) return false;
  const joined = ` ${words.join(" ")} `;
  const agrees = words.some((w) => YES.has(w)) || YES_PHRASES.some((p) => joined.includes(` ${p} `));
  return agrees && words.every((w) => YES.has(w) || FILLER.has(w));
}

/** A limit the user states for the whole order, such as "under 300" or "300 ke andar". */
export function statedLimit(text: string): number | null {
  const unit = "(?!\\s*(?:min|minute|hour|km|star|\\d))";
  const found = [
    ...text.matchAll(
      new RegExp(
        `\\b(?:under|below|within|less than|up ?to|max(?:imum)?|not more than)\\s*(?:₹|rs\\.?|inr)?\\s*(\\d[\\d,]*)\\b${unit}`,
        "gi",
      ),
    ),
    ...text.matchAll(/(?:₹|rs\.?\s*)?(\d[\d,]*)\s*(?:rs|rupees|rupaye)?\s*(?:ke andar|se kam|tak)\b/gi),
  ].map((m) => Number(m[1]?.replace(/,/g, "")));
  // "Under 150 each" or two different limits need judgement, so the model handles those.
  const [limit] = found;
  if (!limit || found.length > 1 || /\b(each|per|apiece|every)\b/i.test(text)) return null;
  return limit >= 30 ? limit : null;
}

const GENERIC = new Set<string>([
  ...ALLERGENS,
  "nut",
  "nuts",
  "peanuts",
  "eggs",
  "milk",
  "seafood",
  "wheat",
  "soya",
  "prawns",
  "lactose",
]);

/** Allergens the user mentions in chat. They are enforced even when the profile does not list them. */
export function statedAllergens(text: string): Allergen[] {
  const lower = text.toLowerCase();
  const allergic = [...lower.matchAll(/allerg(?:ic|y)\s+(?:to|from)\s+([^.!?;]+)/g)].flatMap((m) =>
    allergensIn(m[1] ?? ""),
  );
  const before = [...lower.matchAll(/(\p{L}+)\s+(?:allergy|allergic|se allergy)\b/gu)].flatMap((m) =>
    allergensIn(m[1] ?? ""),
  );
  const without = [...lower.matchAll(/\b(?:no|without|bina)\s+((?:tree\s+)?\p{L}+)|((?:tree\s+)?\p{L}+)[\s-]+free\b/gu)]
    .map((m) => m[1] ?? m[2] ?? "")
    .filter((w) => GENERIC.has(w) || GENERIC.has(w.replace(/\s/g, "_").replace(/s$/, "")))
    .flatMap(allergensIn);
  return [...new Set([...allergic, ...before, ...without])];
}

const HINGLISH = new Set([
  "hai",
  "hain",
  "kuch",
  "chahiye",
  "mujhe",
  "mera",
  "karo",
  "kardo",
  "kar",
  "nahi",
  "nahin",
  "wala",
  "wali",
  "aur",
  "mein",
  "ka",
  "ki",
  "ke",
  "bhai",
  "khana",
  "accha",
  "acha",
  "achha",
  "teekha",
  "tikha",
  "manga",
  "mangao",
  "haan",
  "kya",
  "kitna",
  "jaldi",
  "bhook",
  "lagi",
  "se",
  "bina",
  "thoda",
  "zyada",
  "andar",
  "theek",
]);

export function isHinglish(text: string): boolean {
  if (/\p{Script=Devanagari}/u.test(text)) return true;
  const words = text
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);
  const hits = words.filter((w) => HINGLISH.has(w)).length;
  return hits >= 2 || (hits === 1 && words.length <= 3);
}
