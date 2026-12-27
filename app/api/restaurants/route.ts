import { searchInput, searchRestaurants } from "@/lib/catalogue";
import { handle, parse, requireUser } from "@/lib/http";
import { getProfile } from "@/lib/profile";

const TEXT = new Set(["text", "cuisine", "sort_by"]);
const BOOLEAN = new Set(["veg", "include_closed"]);

/** Query strings are all text, so numbers and booleans are converted before validation. */
function fromQuery(params: URLSearchParams) {
  return Object.fromEntries(
    [...params].map(([key, value]) => [
      key,
      TEXT.has(key) ? value : BOOLEAN.has(key) ? value === "true" : Number(value),
    ]),
  );
}

export const GET = (request: Request) =>
  handle(async (db) => {
    const profile = await getProfile(db, await requireUser(db, request));
    return searchRestaurants(db, profile, parse(searchInput, fromQuery(new URL(request.url).searchParams)));
  });
