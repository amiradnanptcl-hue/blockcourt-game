// One table: who is on it, where somebody stands, and its first few.
import { describe, expect, it } from "vitest";
import { type Board, EMPTY, enter, leave, manyOf, nextAbove, placeOf, TOP } from "../../server/season/board";
import { createRng, nextU32 } from "../../src/sim/rng";

/** Somebody has come from `was` points to `points`. */
const go = (b: Board, id: string, points: number, was: number | null = null): Board => enter(b, { id, turn: 0, points }, was);
const ids = (b: Board): string[] => b.top.map((r) => r.id);

describe("a table", () => {
  it("is empty at first", () => {
    expect(manyOf(EMPTY)).toBe(0);
    expect(placeOf(EMPTY, 0)).toBe(1);
    expect(EMPTY.top).toEqual([]);
  });

  it("puts the most points first, and whoever got there first before those who come level", () => {
    const b = go(go(go(go(EMPTY, "a", 20), "b", 50), "c", 20), "d", 35);
    expect(ids(b)).toEqual(["b", "d", "a", "c"]);
    expect(manyOf(b)).toBe(4);
  });

  it("gives those with as many points the same place, and leaves out the ones after it", () => {
    const b = go(go(go(go(EMPTY, "a", 50), "b", 50), "c", 50), "d", 10);
    expect([50, 10].map((p) => placeOf(b, p))).toEqual([1, 4]);
  });

  it("moves somebody who has more now, and counts them once", () => {
    let b = go(go(EMPTY, "a", 20), "b", 30);
    b = go(b, "a", 40, 20);
    expect(ids(b)).toEqual(["a", "b"]);
    expect(manyOf(b)).toBe(2);
    expect(placeOf(b, 30)).toBe(2);
  });

  it("says how many more points the next place takes", () => {
    const b = go(go(go(EMPTY, "a", 50), "b", 30), "c", 10);
    expect(nextAbove(b, 10)).toBe(30);
    expect(nextAbove(b, 30)).toBe(50);
    expect(nextAbove(b, 50)).toBeNull();
  });

  it("keeps the first few only, and still knows everybody's place", () => {
    let b = EMPTY;
    for (let i = 0; i < TOP * 3; i++) b = go(b, `p${i}`, i);
    expect(b.top.length).toBe(TOP);
    expect(b.top[0]!.points).toBe(TOP * 3 - 1);
    expect(manyOf(b)).toBe(TOP * 3);
    expect(placeOf(b, 0)).toBe(TOP * 3);
  });

  it("lets somebody go without a trace", () => {
    const b = go(go(EMPTY, "a", 50), "b", 30);
    const left = leave(b, "a", 50);
    expect(ids(left)).toEqual(["b"]);
    expect(manyOf(left)).toBe(1);
    expect(placeOf(left, 30)).toBe(1);
    // Whoever was never on it leaves nothing behind either.
    expect(leave(left, "z", null)).toEqual(left);
  });

  it("after somebody of the first few has gone, never puts anybody there who has less than one it no longer knows of", () => {
    let b = EMPTY;
    for (let i = 0; i <= TOP; i++) b = go(b, `p${i}`, 100 + i);
    // p0, with 100, is not among the first few. One of those goes, and now nobody knows that p0 would be the last of them.
    b = leave(b, `p${TOP}`, 100 + TOP);
    expect(b.top.length).toBe(TOP - 1);
    b = go(b, "late", 50);
    expect(ids(b)).not.toContain("late");
    b = go(b, "better", 500);
    expect(ids(b)[0]).toBe("better");
  });

  it("comes out the same as counting everybody, whatever happens", () => {
    const r = createRng(7);
    const all = new Map<string, number>();
    let b = EMPTY;
    for (let n = 0; n < 3000; n++) {
      const id = `p${nextU32(r) % 140}`;
      const had = all.get(id) ?? null;
      if (had !== null && nextU32(r) % 40 === 0) {
        b = leave(b, id, had);
        all.delete(id);
        continue;
      }
      const points = (had ?? 0) + 5 * (nextU32(r) % 7);
      b = go(b, id, points, had);
      all.set(id, points);
    }
    expect(manyOf(b)).toBe(all.size);
    const sorted = [...all.values()].sort((x, y) => y - x);
    for (const points of all.values()) expect(placeOf(b, points)).toBe(1 + sorted.filter((p) => p > points).length);
    // The first few are right as far as they go, and hardly anybody is missing.
    expect(b.top.map((t) => t.points)).toEqual(sorted.slice(0, b.top.length));
    for (const row of b.top) expect(all.get(row.id)).toBe(row.points);
    expect(b.top.length).toBeGreaterThan(TOP - 12);
  });
});
