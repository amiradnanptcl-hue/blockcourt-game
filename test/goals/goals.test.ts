// The two small goals of a match: which they are, that whoever gets them can do them, and how they read.
import { describe, expect, it } from "vitest";
import { goalsFor, wordsOf } from "../../src/goals/goals";
import { NEW_MOVES, openAfter } from "../../src/progress/moves";

const MANY = 140;
const matches = Array.from({ length: MANY }, (_, n) => n);

describe("the two goals of a match", () => {
  it("are two different ones, and the same two however often the match is begun again", () => {
    for (const size of [1, 3, 5])
      for (const n of matches) {
        const [a, b] = goalsFor(n, size, 0);
        expect(a.id, `match ${n}, ${size} a side`).not.toBe(b.id);
        expect(goalsFor(n, size, 0)).toEqual([a, b]);
      }
  });

  it("ask for nothing that has not opened yet", () => {
    for (const size of [1, 5])
      for (const n of matches)
        for (const { bit, id } of goalsFor(n, size, 0)) expect(bit & ~openAfter(n), `${id} in match ${n}`).toBe(0);
  });

  it("are about a move in the match after it has opened", () => {
    for (const { bit, after, title } of NEW_MOVES) expect(goalsFor(after, 5, 0)[0].bit, title).toBe(bit);
  });

  it("ask somebody in their first match only for what they will do anyway", () => {
    expect(goalsFor(0, 5, 0).map(({ id }) => id)).toEqual(["basket", "pass"]);
    expect(goalsFor(0, 1, 0).map(({ id }) => id)).toEqual(["basket", "rebound"]);
  });

  it("never need a team-mate where there is none", () => {
    for (const n of matches) for (const { id } of goalsFor(n, 1, 0)) expect(["pass", "assist", "lob"], `match ${n}`).not.toContain(id);
  });

  it("are not the ones of the match before", () => {
    for (const size of [1, 5])
      for (const n of matches.slice(1)) {
        const before = goalsFor(n - 1, size, 0).map(({ id }) => id);
        for (const { id } of goalsFor(n, size, 0)) expect(before, `match ${n}, ${size} a side`).not.toContain(id);
      }
  });

  it("come round to every one of them, and take long to bring the same two together again", () => {
    const pairs = matches.slice(13).map((n) => goalsFor(n, 5, 0).map(({ id }) => id));
    expect(new Set(pairs.flat()).size).toBe(15);
    const first = pairs[0]!.join();
    expect(pairs.slice(1).findIndex((p) => p.join() === first)).toBeGreaterThan(50);
  });

  it("ask for more of it against a better computer, and never for less", () => {
    let more = 0;
    for (const n of matches)
      for (const k of [0, 1] as const) {
        const [easy, medium, hard] = [0, 1, 2].map((level) => goalsFor(n, 5, level)[k]);
        expect(medium!.id).toBe(easy!.id);
        expect(medium!.need).toBeGreaterThanOrEqual(easy!.need);
        expect(hard!.need).toBeGreaterThanOrEqual(medium!.need);
        if (hard!.need > easy!.need) more++;
      }
    expect(more).toBeGreaterThan(80);
  });
});

describe("what a goal says", () => {
  const all = [1, 5].flatMap((size) => [0, 1, 2].flatMap((level) => matches.flatMap((n) => goalsFor(n, size, level))));

  it("fits on one line of a narrow phone, and is a sentence with no stop", () => {
    for (const goal of all) {
      const words = wordsOf(goal);
      expect(words.length, words).toBeLessThanOrEqual(27);
      expect(words, words).toMatch(/^[A-Z][^.]*[^. ]$/);
    }
  });

  it("says how many it takes, when it takes more than one", () => {
    for (const goal of all) if (goal.need > 1) expect(wordsOf(goal), goal.id).toMatch(/twice|two|three|four|five|six/i);
  });
});
