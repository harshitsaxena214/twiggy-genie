export const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish", "fish"] as const;
export type Allergen = (typeof ALLERGENS)[number];

const WORDS: Record<Allergen, string[]> = {
  peanut: ["peanut", "groundnut", "moongphali", "mungfali", "mungphali", "singdana", "shengdana"],
  tree_nut: [
    "treenut",
    "cashew",
    "kaju",
    "almond",
    "badam",
    "walnut",
    "akhrot",
    "pistachio",
    "pista",
    "hazelnut",
    "pecan",
    "macadamia",
  ],
  dairy: [
    "dairy",
    "milk",
    "lactose",
    "doodh",
    "cheese",
    "paneer",
    "butter",
    "ghee",
    "curd",
    "dahi",
    "yogurt",
    "yoghurt",
    "cream",
    "malai",
    "khoya",
    "mawa",
    "casein",
    "whey",
    "makhani",
    "custard",
    "rasmalai",
  ],
  gluten: [
    "gluten",
    "wheat",
    "maida",
    "atta",
    "rava",
    "sooji",
    "suji",
    "semolina",
    "barley",
    "rye",
    "celiac",
    "coeliac",
    "gehu",
  ],
  soy: ["soy", "soya", "soybean", "soyabean", "tofu"],
  egg: ["egg", "anda", "omelette", "mayonnaise", "mayo"],
  shellfish: [
    "shellfish",
    "prawn",
    "jhinga",
    "shrimp",
    "crab",
    "lobster",
    "crustacean",
    "mollusc",
    "mollusk",
    "squid",
    "oyster",
    "clam",
    "mussel",
  ],
  fish: ["fish", "machli", "machhli", "tuna", "salmon", "pomfret", "surmai", "rohu", "hilsa", "anchovy"],
};
const GROUPS: Record<string, Allergen[]> = {
  nut: ["peanut", "tree_nut"],
  dryfruit: ["tree_nut"],
  seafood: ["shellfish", "fish"],
};
const LOOKUP = new Map<string, Allergen[]>([
  ...Object.entries(WORDS).flatMap(([allergen, words]) =>
    words.map((w): [string, Allergen[]] => [w, [allergen as Allergen]]),
  ),
  ...Object.entries(GROUPS),
]);

const singular = (word: string) =>
  word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
export const wordsOf = (text: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter(Boolean)
    .map(singular);

/** Allergens named anywhere in a text, for example "Fish Fry" or "peanut butter". */
export function allergensIn(text: string): Allergen[] {
  // "tree nut" and "dry fruit" are two words but one meaning, so join them before the lookup.
  const joined = text
    .toLowerCase()
    .replace(/tree[\s_-]*nut/g, " treenut")
    .replace(/dry[\s_-]*fruit/g, " dryfruit");
  return [...new Set(wordsOf(joined).flatMap((word) => LOOKUP.get(word) ?? []))];
}

/** Splits what the user typed into allergens we can check and ones the dataset does not track. */
export function readAllergens(entries: string[]): { known: Allergen[]; unknown: string[] } {
  const known = new Set<Allergen>();
  const unknown: string[] = [];
  for (const entry of entries) {
    const found = allergensIn(entry);
    for (const allergen of found) known.add(allergen);
    if (!found.length) unknown.push(entry);
  }
  return { known: [...known], unknown };
}
