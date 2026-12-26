// Where the season's server puts things by. On Cloudflare that is the store of the object itself
// (cloud/season.ts), which answers at once. At home and in the tests it is a piece of memory.
export interface Shelf {
  get<T>(key: string): T | undefined;
  put(key: string, value: unknown): void;
  delete(key: string): void;
  /** Everything whose key begins like this, in the order of the keys: from the one that comes after `after` on, and no more than `most`. */
  list<T>(prefix: string, after?: string, most?: number): Iterable<[string, T]>;
  /** Everything that is put there or taken away meanwhile is, or none of it if that goes wrong. */
  atOnce<T>(act: () => T): T;
}

/** Copies come out and copies go in, as on a real one: nothing that is on it changes by itself. */
export class MemoryShelf implements Shelf {
  readonly kept = new Map<string, unknown>();
  puts = 0;

  get<T>(key: string): T | undefined {
    return structuredClone(this.kept.get(key)) as T | undefined;
  }
  put(key: string, value: unknown): void {
    this.puts++;
    this.kept.set(key, structuredClone(value));
  }
  delete(key: string): void {
    this.kept.delete(key);
  }
  list<T>(prefix: string, after = "", most = Infinity): [string, T][] {
    const keys = [...this.kept.keys()].filter((key) => key.startsWith(prefix) && key > after).sort();
    return keys.slice(0, most).map((key) => [key, this.get<T>(key) as T]);
  }
  atOnce<T>(act: () => T): T {
    const before = [...this.kept];
    try {
      return act();
    } catch (err) {
      this.kept.clear();
      for (const [key, value] of before) this.kept.set(key, value);
      throw err;
    }
  }
}
