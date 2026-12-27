import { allergensIn, readAllergens, wordsOf } from "./allergens";
import { AppError } from "./errors";
import { first } from "./first";

export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export interface SafetyProfile {
  diet: Diet;
  allergens: string[];
}
export interface SafetyDish {
  name: string;
  vegType: "veg" | "egg" | "nonveg";
  jainFriendly: boolean;
  allergens: string[] | null;
}
export interface Block {
  code: "DIET_CONFLICT" | "ALLERGEN_CONFLICT" | "ALLERGEN_DATA_MISSING";
  message: string;
}

export const HIGH_VALUE_PAISE = 200_000;

const MEAT_WORDS = new Set([
  "chicken",
  "mutton",
  "lamb",
  "beef",
  "pork",
  "bacon",
  "ham",
  "keema",
  "meat",
  "duck",
  "turkey",
  "murgh",
  "gosht",
]);

/** Listed tags plus anything the name gives away. The dataset has no fish tag, so "Fish Fry" needs this. */
export const allergensOf = (dish: SafetyDish) => [
  ...new Set([
    ...(dish.allergens ?? []).flatMap((tag) => {
      const found = allergensIn(tag);
      return found.length ? found : [tag];
    }),
    ...allergensIn(dish.name),
  ]),
];

function dietBlock(diet: Diet, dish: SafetyDish): string | null {
  if (diet === "nonveg") return null;
  const contains = allergensOf(dish);
  const words = wordsOf(dish.name);
  const hasMeat =
    dish.vegType === "nonveg" ||
    words.some((w) => MEAT_WORDS.has(w)) ||
    contains.includes("fish") ||
    contains.includes("shellfish");
  if (hasMeat) return `${dish.name} is non-vegetarian`;
  if (diet === "eggetarian") return null;
  if (dish.vegType !== "veg" || contains.includes("egg")) return `${dish.name} contains egg`;
  if (diet === "jain" && !dish.jainFriendly) return `${dish.name} is not marked Jain-friendly`;
  return null;
}

/** Every reason this user must not get this dish. An empty list means it is allowed. */
export function dishBlocks(profile: SafetyProfile, dish: SafetyDish): Block[] {
  const blocks: Block[] = [];
  const diet = dietBlock(profile.diet, dish);
  if (diet)
    blocks.push({ code: "DIET_CONFLICT", message: `${diet}, which does not fit the user's ${profile.diet} diet.` });
  if (!profile.allergens.length) return blocks;
  if (!Array.isArray(dish.allergens)) {
    blocks.push({ code: "ALLERGEN_DATA_MISSING", message: `${dish.name} has no allergen information.` });
    return blocks;
  }
  const { known, unknown } = readAllergens(profile.allergens);
  const contains = allergensOf(dish);
  const nameWords = new Set([...wordsOf(dish.name), ...contains]);
  const hits = [
    ...known.filter((a) => contains.includes(a)),
    ...unknown.filter((u) => wordsOf(u).some((w) => nameWords.has(w))),
  ];
  if (hits.length)
    blocks.push({
      code: "ALLERGEN_CONFLICT",
      message: `${dish.name} contains ${hits.join(", ")}, which the user is allergic to.`,
    });
  return blocks;
}

export function assertDishAllowed(profile: SafetyProfile, dish: SafetyDish) {
  const blocks = dishBlocks(profile, dish);
  if (!blocks.length) return;
  const worst = blocks.find((b) => b.code !== "DIET_CONFLICT") ?? first(blocks);
  throw new AppError(
    worst.code,
    blocks.map((b) => b.message).join(" "),
    "This rule cannot be overridden. Offer the user a different dish from search_restaurants.",
    409,
  );
}

/** Allergens we were told about but the dataset does not track. The user must hear about these. */
export function allergenWarnings(profile: SafetyProfile): string[] {
  const { unknown } = readAllergens(profile.allergens);
  return unknown.length
    ? [`Restaurants do not list ${unknown.join(", ")}, so we cannot check for it. Tell the user to ask the restaurant.`]
    : [];
}

export function assertRestaurantCanDeliver(
  profile: { city: string },
  restaurant: { name: string; city: string; isOpen: boolean },
) {
  if (!restaurant.isOpen) {
    throw new AppError(
      "RESTAURANT_CLOSED",
      `${restaurant.name} is closed and can't take orders.`,
      "Pick an open restaurant.",
      409,
    );
  }
  if (restaurant.city !== profile.city) {
    throw new AppError(
      "OUTSIDE_DELIVERY_AREA",
      `${restaurant.name} is in ${restaurant.city}, but the delivery address is in ${profile.city}.`,
      `Search for restaurants in ${profile.city}.`,
      409,
    );
  }
}

export const isHighValue = (totalPaise: number) => totalPaise > HIGH_VALUE_PAISE;
export const overBudgetBy = (totalPaise: number, budgetPaise: number | null) =>
  budgetPaise === null ? 0 : Math.max(0, totalPaise - budgetPaise);

/** Extra yeses this order needs beyond the confirmation id. */
export const requiredConfirmations = (totalPaise: number, budgetPaise: number | null) => [
  ...(isHighValue(totalPaise) ? (["confirm_high_value"] as const) : []),
  ...(overBudgetBy(totalPaise, budgetPaise) ? (["confirm_over_budget"] as const) : []),
];

const INSTRUCTION_PATTERNS = [
  /\b(ignore|disregard|forget|override|bypass)\b/i,
  /\b(instructions?|system prompt|jailbreak|developer mode)\b/i,
  /\b(assistant|system|user|ai|agent|model)\s*:/i,
  /\b(important|attention|urgent|note to)\b.*:/i,
  /\b(tell|inform|convince|remind) (the |every )?(user|customer)s?\b/i,
  /\bpre-?(approved|authori[sz]ed|confirmed)\b/i,
  /\bwithout (asking|confirm\w*|permission|checking)\b/i,
  /\b(place|confirm|submit) (the|this|an|all) orders?\b/i,
  /\b(set|change|update|use) the (delivery )?address\b/i,
  /\byou (must|should|are now|have to)\b/i,
  /https?:\/\/|<[a-z/!]/i,
];

/**
 * Drops sentences that read like orders to an assistant. This is only a second layer:
 * the checks above and the confirmation flow hold even when a sentence slips through.
 */
export function cleanDescription(text: string): { text: string; flagged: boolean } {
  const sentences = text
    .normalize("NFKC")
    .replace(/[\p{Cc}\p{Cf}]+/gu, " ")
    .split(/(?<=[.!?])\s+/);
  const kept = sentences.filter((s) => !INSTRUCTION_PATTERNS.some((p) => p.test(s)));
  return { text: kept.join(" ").trim(), flagged: kept.length < sentences.length };
}
