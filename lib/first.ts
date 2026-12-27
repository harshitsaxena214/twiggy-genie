/** The first element of a list that can never be empty here. Fails loudly if that is ever wrong. */
export function first<T>(items: readonly T[]): T {
  const [item] = items;
  if (item === undefined) throw new Error("Expected at least one item");
  return item;
}
