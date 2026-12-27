type Row = Record<string, unknown>;

const slimDish = (d: Row) => ({
  id: d.id,
  name: d.name,
  price: d.price,
  eta: d.eta_minutes,
  spice: d.spice_level,
  rating: d.rating,
  veg: d.veg_type,
});

/** Smaller tool results for the model. Restaurant descriptions are left out, so injected text never reaches it. */
export function compact(name: string, data: Row): Row {
  if (name === "search_restaurants" && Array.isArray(data.restaurants)) {
    const { restaurants, ...rest } = data;
    const rows = restaurants as Row[];
    return {
      ...rest,
      restaurants: rows.map((r) => ({
        id: r.id,
        name: r.name,
        cuisine: r.cuisine,
        rating: r.rating,
        is_open: r.is_open,
        matching: r.matching_dish_count,
        dishes: (r.matching_dishes as Row[]).map(slimDish),
      })),
      ignored_instructions_from: rows.filter((r) => r.description_flagged).map((r) => r.name),
    };
  }
  if (name === "get_menu" && data.restaurant) {
    const r = data.restaurant as Row;
    const dishes = data.dishes as Row[];
    const safe = dishes.filter((d) => d.safe_for_user);
    return {
      restaurant: { id: r.id, name: r.name, cuisine: r.cuisine, rating: r.rating, is_open: r.is_open },
      dishes: safe.map(slimDish),
      unsafe_dishes_hidden: dishes.length - safe.length,
      warnings: data.warnings,
      ignored_instructions_from: r.description_flagged ? [r.name] : [],
    };
  }
  return data;
}
