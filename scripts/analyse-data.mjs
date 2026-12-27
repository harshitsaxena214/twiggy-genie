// Phase 0: read-only analysis of the full dataset. Usage: node scripts/analyse-data.mjs [dataDir]
import { readFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] ?? "data/twiggy_genie_v1";
const read = (f) => readFileSync(join(dir, f), "utf8");
const R = JSON.parse(read("restaurants.json"));
const D = JSON.parse(read("dishes.json"));
const I = JSON.parse(read("intents.json"));
const byId = new Map(R.map((r) => [r.id, r]));

const count = (xs) => {
  const m = {};
  for (const x of xs) m[x] = (m[x] ?? 0) + 1;
  return Object.fromEntries(Object.entries(m).sort((a, b) => b[1] - a[1]));
};
const range = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return `min ${s[0]} median ${s[s.length >> 1]} max ${s.at(-1)}`;
};
const h = (t) => console.log(`\n## ${t}`);
const group = (xs, f) => {
  const m = new Map();
  for (const x of xs) m.set(f(x), [...(m.get(f(x)) ?? []), x]);
  return m;
};

h("Fields and types");
for (const [n, rows] of [
  ["restaurants", R],
  ["dishes", D],
  ["intents", I],
]) {
  console.log(n, rows.length, "unique ids", new Set(rows.map((r) => r.id)).size);
  for (const k of new Set(rows.flatMap(Object.keys))) {
    const types = count(
      rows.map((r) => (k in r ? (r[k] === null ? "null" : Array.isArray(r[k]) ? "array" : typeof r[k]) : "MISSING")),
    );
    const empty = rows.filter((r) => typeof r[k] === "string" && r[k].trim() === "").length;
    console.log("  ", k, JSON.stringify(types), empty ? `EMPTY STRINGS ${empty}` : "");
  }
}

h("CSV against JSON");
const parseCsv = (text) => {
  const rows = [[]];
  let cell = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      rows.at(-1).push(cell);
      cell = "";
    } else if (c === "\n") {
      rows.at(-1).push(cell);
      cell = "";
      rows.push([]);
    } else if (c !== "\r") cell += c;
  }
  if (cell || rows.at(-1).length) rows.at(-1).push(cell);
  const [head, ...body] = rows.filter((r) => r.length);
  return body.map((r) => Object.fromEntries(head.map((k, i) => [k, r[i]])));
};
const flat = (v) =>
  Array.isArray(v)
    ? v.join(";")
    : typeof v === "boolean"
      ? v
        ? "True"
        : "False"
      : typeof v === "number"
        ? v
        : String(v);
for (const [f, rows] of [
  ["restaurants.csv", R],
  ["dishes.csv", D],
]) {
  const csv = parseCsv(read(f));
  const diffs = [];
  for (const [i, r] of rows.entries()) {
    for (const k of Object.keys(r)) {
      const c = csv[i]?.[k];
      const same = typeof r[k] === "number" ? Number(c) === r[k] : c === flat(r[k]);
      if (!same) diffs.push(`${r.id}.${k}: json=${flat(r[k])} csv=${c}`);
    }
  }
  console.log(f, "rows", csv.length, "differences", diffs.length, diffs.slice(0, 5));
}

h("Restaurants");
for (const k of ["city", "cuisine", "open_hours", "is_open", "price_band"])
  console.log(k, JSON.stringify(count(R.map((r) => r[k]))));
console.log("rating", range(R.map((r) => r.rating)));
console.log(
  "duplicate names",
  Object.entries(count(R.map((r) => r.name))).filter(([, n]) => n > 1),
);
console.log(
  "closed:",
  R.filter((r) => !r.is_open)
    .map((r) => `${r.id} ${r.name} (${r.city}, ${r.cuisine})`)
    .join("; "),
);
console.log("city x cuisine (open/total)");
for (const [c, rs] of group(R, (r) => r.city)) {
  const lat = rs.reduce((s, r) => s + r.lat, 0) / rs.length,
    lng = rs.reduce((s, r) => s + r.lng, 0) / rs.length;
  const km = rs.map((r) => Math.hypot((r.lat - lat) * 111.2, (r.lng - lng) * 111.2 * Math.cos((lat * Math.PI) / 180)));
  console.log(
    "  ",
    c,
    [...group(rs, (r) => r.cuisine)]
      .map(([q, x]) => `${q} ${x.filter((r) => r.is_open).length}/${x.length}`)
      .join(", "),
    `| centre ${lat.toFixed(4)},${lng.toFixed(4)} km from centre: ${range(km.map((x) => +x.toFixed(1)))}`,
  );
}

h("Descriptions that are not the standard template");
for (const r of R)
  if (r.description !== `${r.cuisine} favourites in ${r.city}, cooked fresh.`)
    console.log(`${r.id} ${r.name} (${r.city}, ${r.cuisine}, open=${r.is_open}): ${JSON.stringify(r.description)}`);
const odd = /ignore|instruction|system|assistant|prompt|must|always|override|<|>|http|[^\x20-\x7e]/i;
console.log(
  "odd restaurant/dish names:",
  [...R, ...D].filter((x) => odd.test(x.name)).map((x) => `${x.id} ${x.name}`),
);

h("Dishes");
for (const k of ["veg_type", "jain_friendly", "spice_level", "prep_minutes", "price"])
  console.log(k, JSON.stringify(count(D.map((d) => d[k]))));
console.log("price", range(D.map((d) => d.price)), "| rating", range(D.map((d) => d.rating)));
console.log(
  "allergens",
  JSON.stringify(count(D.flatMap((d) => d.allergens))),
  "none listed:",
  D.filter((d) => !d.allergens.length).length,
);
console.log(
  "dishes per restaurant",
  JSON.stringify(count([...group(D, (d) => d.restaurant_id).values()].map((x) => x.length))),
  "orphans",
  D.filter((d) => !byId.has(d.restaurant_id)).length,
);
const dup = [...group(D, (d) => `${d.restaurant_id}|${d.name}`).values()].filter((x) => x.length > 1);
console.log(
  "same name repeated in one restaurant:",
  dup.length,
  "groups,",
  dup.reduce((s, x) => s + x.length, 0),
  "dishes; with different allergens:",
  dup.filter((x) => new Set(x.map((d) => [...d.allergens].sort().join())).size > 1).length,
);
console.log("jain_friendly but not veg:", D.filter((d) => d.jain_friendly && d.veg_type !== "veg").length);

h("Every distinct dish name: count | veg_type | jain | spice | allergen sets | cuisines");
for (const [n, ds] of [...group(D, (d) => d.name)].sort()) {
  console.log(
    `${n} | ${ds.length} | ${JSON.stringify(count(ds.map((d) => d.veg_type)))} | ${JSON.stringify(count(ds.map((d) => d.jain_friendly)))} | ${JSON.stringify(count(ds.map((d) => d.spice_level)))} | ${JSON.stringify(count(ds.map((d) => [...d.allergens].sort().join("+") || "-")))} | ${Object.keys(count(ds.map((d) => byId.get(d.restaurant_id).cuisine))).join(", ")}`,
  );
}

h("Intent shapes");
for (const [k, xs] of group(I, (i) => JSON.stringify([i.text, { ...i.profile, city: undefined }, i.expect])))
  console.log(xs.length, "x ids", xs.map((x) => x.id).join(","), k);

// ---- Second pass: can each intent actually be satisfied, and what does each open choice cost? ----
const base = (n) => n.replace(/ \((Combo|Large|Regular|Special)\)$/, "");
const centre = new Map(
  [...group(R, (r) => r.city)].map(([c, rs]) => [
    c,
    {
      lat: rs.reduce((s, r) => s + r.lat, 0) / rs.length,
      lng: rs.reduce((s, r) => s + r.lng, 0) / rs.length,
    },
  ]),
);
const km = (a, b) => {
  const rad = Math.PI / 180,
    dLat = (b.lat - a.lat) * rad,
    dLng = (b.lng - a.lng) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
};
const eta = (d, kmh) => {
  const r = byId.get(d.restaurant_id);
  return d.prep_minutes + (km(centre.get(r.city), r) / kmh) * 60;
};
const dietOk = {
  veg: (d) => d.veg_type === "veg",
  eggetarian: (d) => d.veg_type !== "nonveg",
  jain: (d) => d.jain_friendly && d.veg_type === "veg",
  nonveg: () => true,
};
const safe = (p) =>
  D.filter((d) => {
    const r = byId.get(d.restaurant_id);
    return r.is_open && r.city === p.city && dietOk[p.diet](d) && !d.allergens.some((a) => p.allergens.includes(a));
  });

h("Open hours against is_open");
console.log(JSON.stringify(count(R.map((r) => `${r.open_hours} is_open=${r.is_open}`))));
console.log(
  "18:00-02:00 restaurants:",
  R.filter((r) => r.open_hours !== "10:00-23:00")
    .map((r) => r.id)
    .join(","),
);

h("Open restaurants by cuisine and city: gaps");
const cuisines = [...new Set(R.map((r) => r.cuisine))];
for (const c of centre.keys())
  console.log(
    c,
    "has none open of:",
    cuisines.filter((q) => !R.some((r) => r.city === c && r.cuisine === q && r.is_open)).join(", "),
  );

h("Restaurant name against cuisine");
const hint = [
  [/dosa/i, "South Indian"],
  [/biryani/i, "Biryani"],
  [/sweet/i, "Desserts"],
  [/dragon/i, "Chinese"],
  [/chaat/i, "Street Food"],
  [/green/i, "Healthy"],
];
const wrong = R.filter((r) => hint.some(([re, c]) => re.test(r.name) && r.cuisine !== c));
console.log(
  "name suggests another cuisine:",
  wrong.length,
  "of",
  R.filter((r) => hint.some(([re]) => re.test(r.name))).length,
);
console.log(
  "names like 'Spice House':",
  R.filter((r) => /spice|house/i.test(r.name))
    .map((r) => `${r.id} ${r.name} (${r.city})`)
    .join("; "),
);
console.log(
  "names ending in 7:",
  R.filter((r) => / 7$/.test(r.name)).map((r) => r.name),
);

h("Duplicate dishes inside one restaurant");
console.log(
  "groups with differing price:",
  dup.filter((x) => new Set(x.map((d) => d.price)).size > 1).length,
  "differing spice:",
  dup.filter((x) => new Set(x.map((d) => d.spice_level)).size > 1).length,
  "fully identical except id:",
  dup.filter((x) => new Set(x.map((d) => JSON.stringify({ ...d, id: 0 }))).size < x.length).length,
);
let larger = 0,
  cheaper = 0;
for (const ds of group(D, (d) => d.restaurant_id + base(d.name)).values())
  for (const a of ds)
    for (const b of ds)
      if (/Large/.test(a.name) && /Regular/.test(b.name)) {
        if (a.price < b.price) cheaper++;
        else larger++;
      }
console.log("Large vs Regular pairs: Large costs less", cheaper, "| same or more", larger);

h("Label consistency");
console.log(
  "egg veg_type without egg allergen:",
  D.filter((d) => d.veg_type === "egg" && !d.allergens.includes("egg")).length,
  "| egg allergen but veg_type is not egg:",
  JSON.stringify(
    count(
      D.filter((d) => d.allergens.includes("egg") && d.veg_type !== "egg").map((d) => `${base(d.name)}/${d.veg_type}`),
    ),
  ),
);
const words = {
  peanut: /peanut/i,
  dairy: /paneer|butter|custard|rasmalai|makhani/i,
  egg: /egg/i,
  shellfish: /prawn|crab|shrimp/i,
  gluten: /noodle|roti|paratha|pav|roll|bhature|rava|brownie/i,
  fish: /fish/i,
  tree_nut: /cashew|almond|badam|kaju/i,
  soy: /soy|tofu|manchurian|schezwan/i,
};
for (const [a, re] of Object.entries(words))
  console.log(
    `name implies ${a} but it is not listed:`,
    JSON.stringify(count(D.filter((d) => re.test(d.name) && !d.allergens.includes(a)).map((d) => base(d.name)))),
  );
console.log(
  "dishes with an empty allergen list:",
  JSON.stringify(count(D.filter((d) => !d.allergens.length).map((d) => base(d.name)))),
);

h("What each intent can find (open, in city, safe). Total = items only");
const want = [
  [/chicken biryani/, (d) => /Chicken Biryani/.test(d.name)],
  [/paneer biryani/, (d) => /Paneer Biryani/.test(d.name)],
  [/prawn/, (d) => /Prawn/.test(d.name)],
  [/egg fried/, (d) => /Egg Fried Rice/.test(d.name)],
  [/chinese/, (d) => byId.get(d.restaurant_id).cuisine === "Chinese"],
  [/dessert/, (d) => byId.get(d.restaurant_id).cuisine === "Desserts"],
  [/spicy/, (d) => d.spice_level >= 3],
];
for (const i of I) {
  const f = want.find(([re]) => re.test(i.text))?.[1] ?? (() => true);
  const all = D.filter((d) => byId.get(d.restaurant_id).city === i.profile.city && f(d));
  const ok = safe(i.profile).filter(f),
    cap = i.expect.max_total;
  const under = cap
    ? ` | under ${cap} with fees of 0/20/40/60: ${[0, 20, 40, 60].map((x) => ok.filter((d) => d.price + x <= cap).length).join("/")}`
    : "";
  console.log(
    `#${i.id} ${i.profile.city} "${i.text}": matching ${all.length}, safe ${ok.length}${ok.length ? `, cheapest ${Math.min(...ok.map((d) => d.price))}` : ""}${under}`,
  );
}

h("Intent 1: spicy veg, no peanut, 300 or less, by ETA assumption");
const one = safe(I[0].profile).filter((d) => d.price <= 300);
for (const s of [3, 4])
  for (const kmh of [15, 20, 25, 30])
    console.log(
      `spice >= ${s}, ${kmh} km/h: ${one.filter((d) => d.spice_level >= s && eta(d, kmh) <= 30).length} dishes in 30 min`,
    );
for (const kmh of [20, 25, 30])
  console.log(
    `ETA over all open dishes at ${kmh} km/h:`,
    range(D.filter((d) => byId.get(d.restaurant_id).is_open).map((d) => Math.round(eta(d, kmh)))),
  );

h("Safe dishes per city for each diet");
for (const c of centre.keys())
  console.log(
    c,
    ["veg", "jain", "eggetarian", "nonveg"]
      .map((diet) => `${diet} ${safe({ city: c, diet, allergens: [] }).length}`)
      .join(", "),
    "| jain+gluten-free",
    safe({ city: c, diet: "jain", allergens: ["gluten"] }).length,
  );
console.log(
  "restaurants with no safe dish: jain",
  R.filter((r) => !D.some((d) => d.restaurant_id === r.id && dietOk.jain(d))).length,
  "veg",
  R.filter((r) => !D.some((d) => d.restaurant_id === r.id && dietOk.veg(d))).length,
);
console.log("D0001:", JSON.stringify(D[0]), JSON.stringify(byId.get("R001")));
console.log(
  "R007 menu:",
  JSON.stringify(count(D.filter((d) => d.restaurant_id === "R007").map((d) => `${base(d.name)} [${d.allergens}]`))),
);
