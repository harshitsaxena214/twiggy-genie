import { CITIES, DIETS } from "@/lib/options";
import type { Profile } from "./api";

const ALLERGEN_CHOICES = [
  ["peanut", "Peanut"],
  ["tree_nut", "Tree nuts"],
  ["dairy", "Dairy"],
  ["gluten", "Gluten"],
  ["soy", "Soy"],
  ["egg", "Egg"],
  ["shellfish", "Shellfish"],
  ["fish", "Fish"],
] as const;

export function readProfile(form: FormData) {
  const other = String(form.get("other_allergens") ?? "")
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean);
  const budget = Number(form.get("budget"));
  return {
    address: String(form.get("address")),
    city: String(form.get("city")),
    diet: String(form.get("diet")),
    allergens: [...form.getAll("allergens").map(String), ...other],
    budget: budget > 0 ? budget : null,
  };
}

export function ProfileFields({ profile }: { profile?: Profile }) {
  const known = new Set<string>(ALLERGEN_CHOICES.map(([value]) => value));
  return (
    <>
      <label>
        Delivery address
        <input
          name="address"
          required
          minLength={5}
          maxLength={300}
          defaultValue={profile?.address}
          autoComplete="street-address"
        />
      </label>
      <div className="row">
        <label>
          City
          <select name="city" defaultValue={profile?.city}>
            {CITIES.map((city) => (
              <option key={city}>{city}</option>
            ))}
          </select>
        </label>
        <label>
          Diet
          <select name="diet" defaultValue={profile?.diet}>
            {DIETS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <fieldset>
        <legend>Allergies</legend>
        <div className="choices">
          {ALLERGEN_CHOICES.map(([value, label]) => (
            <label key={value} className="choice">
              <input
                type="checkbox"
                name="allergens"
                value={value}
                defaultChecked={profile?.allergens.includes(value)}
              />
              {label}
            </label>
          ))}
        </div>
        <label>
          Others, separated by commas
          <input
            name="other_allergens"
            maxLength={200}
            defaultValue={profile?.allergens.filter((a) => !known.has(a)).join(", ")}
          />
        </label>
      </fieldset>
      <label>
        Usual budget per order in ₹ (optional)
        <input name="budget" type="number" min={1} max={100000} defaultValue={profile?.budget ?? undefined} />
      </label>
    </>
  );
}
