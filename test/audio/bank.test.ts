import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clickAt, Deck } from "../../src/audio/bank";
import { type Take, TAKES } from "../../src/audio/takes";

const RATE = 44100;

/** A file as a browser hands it over: some silence, the click, more silence, then a sound louder than the click. */
function decoded(late: number, click = 0.8): Float32Array {
  const data = new Float32Array(RATE);
  for (let i = 0; i < data.length; i++) data[i] = 0.002 * Math.sin(i * 1.7);
  const at = Math.round(late * RATE);
  for (let k = -12; k <= 12; k++) data[at + k]! += click * Math.cos((k / 12) * (Math.PI / 2));
  for (let i = Math.round((late + 0.12) * RATE); i < data.length; i++) data[i] = 0.95 * Math.sin(i * 0.3);
  return data;
}

describe("the click a sound file opens with", () => {
  it.each([0.05, 0.075, 0.098])("is found wherever the browser's decoder leaves it (%s s)", (late) => {
    expect(clickAt(decoded(late), RATE) / RATE).toBeCloseTo(late, 4);
  });

  it("is found when the encoder has worn it down", () => {
    expect(clickAt(decoded(0.06, 0.3), RATE) / RATE).toBeCloseTo(0.06, 4);
  });

  it("is not made up in a file without one", () => {
    expect(clickAt(new Float32Array(RATE), RATE)).toBe(-1);
  });
});

describe("a deck of takes", () => {
  it("never plays the same take twice running, and plays them all", () => {
    const deck = new Deck();
    const seen = new Set<number>();
    let last = -1;
    let seed = 1;
    for (let i = 0; i < 200; i++) {
      seed = (seed * 16807) % 2147483647;
      const take = deck.next(5, seed / 2147483647);
      expect(take).not.toBe(last);
      expect(take).toBeGreaterThanOrEqual(0);
      expect(take).toBeLessThan(5);
      seen.add((last = take));
    }
    expect(seen.size).toBe(5);
  });

  it("plays the only take when there is one", () => {
    const deck = new Deck();
    expect([deck.next(1, 0.3), deck.next(1, 0.9)]).toEqual([0, 0]);
  });
});

/** Seconds of sound in an MP3, by counting its frames. */
function seconds(path: string): number {
  const b = readFileSync(path);
  const KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
  const HZ = [44100, 48000, 32000];
  let at = 0;
  let time = 0;
  while (at + 4 < b.length) {
    if (b[at] !== 0xff || (b[at + 1]! & 0xfe) !== 0xfa) {
      at++;
      continue;
    }
    const hz = HZ[(b[at + 2]! >> 2) & 3]!;
    time += 1152 / hz;
    at += Math.floor((144000 * KBPS[b[at + 2]! >> 4]!) / hz) + ((b[at + 2]! >> 1) & 1);
  }
  return time;
}

describe.each(Object.entries(TAKES))("the sounds of %s", (place, table) => {
  const path = `public/audio/${place}.mp3`;

  it("are all inside their file, one after another with a gap between", () => {
    expect(existsSync(path)).toBe(true);
    const long = seconds(path);
    let end = 0.1;
    for (const takes of Object.values(table) as (readonly Take[])[]) {
      expect(takes.length).toBeGreaterThan(0);
      for (const [start, length] of takes) {
        expect(start).toBeGreaterThan(end);
        end = start + length + 0.05;
      }
    }
    // The click stands 0.05 s in, and an encoder adds a little to the end.
    expect(end).toBeLessThan(long);
    expect(end).toBeGreaterThan(long - 1);
  });
});
