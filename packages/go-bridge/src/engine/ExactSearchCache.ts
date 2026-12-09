/** Bound both entry count and serialized key volume. Eviction only repeats work;
 * it never removes a scenario or changes a search result. */
export function rememberExactSearch<T>(
  cache: Map<string, T>,
  key: string,
  value: T,
  maxKeyCharacters = 4_000_000,
  maxEntries = 32
): void {
  cache.delete(key)
  if (key.length > maxKeyCharacters) return
  let characters = key.length
  for (const existing of cache.keys()) characters += existing.length
  while (cache.size >= maxEntries || characters > maxKeyCharacters) {
    const oldest = cache.keys().next().value
    if (oldest === undefined) break
    characters -= oldest.length
    cache.delete(oldest)
  }
  cache.set(key, value)
}
