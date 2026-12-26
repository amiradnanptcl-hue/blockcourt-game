// Takes a word to the season's server and brings its answer back. Like the hall, that server has more than one way in, for
// the same reason (knock.ts). A word may get there twice, when the answer to it was lost on the first way: the server knows
// a match that it has had before.

/** So long a way may say nothing. The server plays a whole match again in that time, and a slow line has some left. */
const LIMIT_MS = 9000;
/** Which way let this phone through last. */
const WAY_KEY = "blockcourt.seasonWay";

export function poster(ways: readonly string[], memory: { read(key: string): string; save(key: string, text: string): void }): (text: string) => Promise<string | null> {
  const known = Number(memory.read(WAY_KEY));
  let first = ways[known] === undefined ? 0 : known;

  const by = async (way: string, text: string): Promise<string | null> => {
    const patience = new AbortController();
    const timer = setTimeout(() => patience.abort(), LIMIT_MS);
    try {
      // A plain text is the one kind of body that a browser sends to another host without asking there first whether it may.
      const response = await fetch(way, {
        method: "POST",
        body: text,
        headers: { "content-type": "text/plain;charset=UTF-8" },
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        signal: patience.signal,
      });
      return response.ok ? await response.text() : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  return async (text) => {
    for (let i = 0; i < ways.length; i++) {
      const at = (first + i) % ways.length;
      const said = await by(ways[at] ?? "", text);
      if (said === null) continue;
      if (at !== first) {
        first = at;
        memory.save(WAY_KEY, String(at));
      }
      return said;
    }
    return null;
  };
}
