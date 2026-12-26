// Where the game's files are.

/** A mark for every file in public that is fetched by name, made of what is in it: put here by vite.config.ts. */
declare const __FILE_MARKS__: Record<string, string>;

/**
 * The address of a file in public, such as "models/ball.webp". The mark at its end changes when the file does, so a
 * phone may keep the file for a year (vercel.json) and is still never given an old one.
 */
export function address(file: string): string {
  const mark = __FILE_MARKS__[file];
  return `${import.meta.env.BASE_URL}${file}${mark ? `?v=${mark}` : ""}`;
}

/** A phone's line comes and goes. How long to wait before a file that did not come is asked for again, in milliseconds. */
const WAITS = [500, 2000];

/** Asks for a file until it is here, three times at most: what the game would otherwise have to do without for the whole visit. */
export async function insist<T>(ask: () => Promise<T>): Promise<T> {
  for (let tries = 0; ; tries++) {
    try {
      return await ask();
    } catch (err) {
      const wait = WAITS[tries];
      if (wait === undefined) throw err;
      await new Promise((done) => setTimeout(done, wait));
    }
  }
}
