// Finding sounds in the files they are packed in (takes.ts), and choosing between takes of one thing.

/** The click stands within this of the front of the file, whatever the browser's decoder adds. */
const WITHIN = 0.15;
/** Quieter than this at its loudest, there is no click. */
const FAINT = 0.12;

/**
 * The sample a file's opening click stands on, or -1. Browsers leave different amounts of silence
 * at the front of an MP3, up to a twentieth of a second. Everything in the file is counted from the click.
 */
export function clickAt(data: Float32Array, rate: number): number {
  const end = Math.min(data.length, Math.round(WITHIN * rate));
  let at = -1;
  let most = FAINT;
  for (let i = 0; i < end; i++) {
    const v = Math.abs(data[i] ?? 0);
    if (v > most) {
      most = v;
      at = i;
    }
  }
  return at;
}

/** Deals out takes of one thing in no order, and never the same one twice running. */
export class Deck {
  private last = -1;

  /** `chance` is a number from 0 up to 1. */
  next(count: number, chance: number): number {
    if (count < 2) return (this.last = 0);
    if (this.last < 0) return (this.last = Math.floor(chance * count) % count);
    const step = 1 + (Math.floor(chance * (count - 1)) % (count - 1));
    return (this.last = (this.last + step) % count);
  }
}
