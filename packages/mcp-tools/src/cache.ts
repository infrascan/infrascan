/**
 * recent
 *
 * Remembers the values last loaded, by key, so that each is loaded once
 * while it is in use: at most `max` of them, dropping the one read longest
 * ago. For values whose key names contents that never change, such as a
 * graph by its id.
 *
 * Calls for one key while it loads share the load. A load that fails, or
 * resolves to undefined, is not remembered, so a later call tries again.
 */
export function recent<V>(
  max: number,
): (key: string, load: () => Promise<V>) => Promise<V> {
  // In order of last use: a Map lists its keys in insertion order.
  const entries = new Map<string, Promise<V>>();

  return (key, load) => {
    const known = entries.get(key);
    if (known != null) {
      entries.delete(key);
      entries.set(key, known);
      return known;
    }
    const loading = load();
    entries.set(key, loading);
    if (entries.size > max) {
      entries.delete(entries.keys().next().value as string);
    }
    const forget = () => {
      // Unless it has been loaded again since.
      if (entries.get(key) === loading) entries.delete(key);
    };
    loading.then((value) => {
      if (value === undefined) forget();
    }, forget);
    return loading;
  };
}
