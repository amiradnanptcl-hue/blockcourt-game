// The three goals of a day: which they are, and what a match does for them.
import { describe, expect, it } from "vitest";
import { Tally } from "../../src/goals/tally";
import { KINDS } from "../../src/goals/goals";
import { countedOf, type DayGoal, goalsOf, reached, wordsOf } from "../../src/season/today";
import type { Finished } from "../../src/season/points";

const DAYS = Array.from({ length: 400 }, (_, i) => 20808 + i);
const match = (more: Partial<Finished> = {}): Finished => ({ level: 0, won: true, size: 5, court: "arena", cup: -1, score: [12, 8], counts: [0, 0], ...more });
const goal = (id: DayGoal["id"], need: number): DayGoal => ({ id, need });

describe("the goals of a day", () => {
  it("are three, and the same whenever they are asked for", () => {
    for (const day of DAYS) {
      expect(goalsOf(day)).toHaveLength(3);
      expect(goalsOf(day)).toEqual(goalsOf(day));
    }
  });

  it("are one about matches, and two that are counted in them", () => {
    for (const day of DAYS) {
      const [first, ...counted] = goalsOf(day);
      expect(first.id in KINDS).toBe(false);
      for (const { id } of counted) expect(Tally.counts(id as never)).toBe(true);
    }
  });

  it("ask for no move that somebody new has not opened yet", () => {
    for (const day of DAYS) for (const { id } of goalsOf(day)) if (id in KINDS) expect(KINDS[id as keyof typeof KINDS].bit).toBeUndefined();
  });

  it("never ask for the same two days running", () => {
    for (const day of DAYS) {
      const before = goalsOf(day - 1).map((g) => g.id);
      for (const { id } of goalsOf(day)) expect(before).not.toContain(id);
    }
  });

  it("come round to everything there is", () => {
    const seen = new Set(DAYS.flatMap((day) => goalsOf(day).map((g) => g.id)));
    for (const id of ["play", "win", "clear", "alone", "street", "beach", "arena", "week", "basket", "three", "dunk", "gold", "layup", "rebound", "block", "assist", "steal", "pass"]) expect(seen).toContain(id);
  });

  it("are said in one short sentence", () => {
    for (const day of DAYS) for (const g of goalsOf(day)) {
      expect(wordsOf(g)).toMatch(/^[A-Z][^.]{5,34}$/);
    }
    expect(wordsOf(goal("play", 3))).toBe("Finish three matches");
    expect(wordsOf(goal("dunk", 4))).toBe("Dunk four times");
    expect(wordsOf(goal("rebound", 15))).toBe("Win 15 rebounds");
  });
});

describe("what a match does for them", () => {
  it("counts it once when it is finished, won or lost", () => {
    expect(reached(goal("play", 3), match({ won: false }), 0)).toBe(1);
    expect(reached(goal("win", 2), match({ won: false }), 0)).toBe(0);
    expect(reached(goal("win", 2), match(), 0)).toBe(1);
  });

  it("knows a clear win, a match one on one, a place and a match of the Weekly Cup", () => {
    expect(reached(goal("clear", 1), match({ score: [14, 8] }), 0)).toBe(1);
    expect(reached(goal("clear", 1), match({ score: [13, 8] }), 0)).toBe(0);
    expect(reached(goal("alone", 1), match({ size: 1 }), 0)).toBe(1);
    expect(reached(goal("alone", 1), match(), 0)).toBe(0);
    expect(reached(goal("beach", 2), match({ court: "beach" }), 0)).toBe(1);
    expect(reached(goal("beach", 2), match(), 0)).toBe(0);
    expect(reached(goal("week", 2), match({ cup: 0 }), 0)).toBe(1);
    expect(reached(goal("week", 2), match(), 0)).toBe(0);
  });

  it("takes what was counted during it for the rest", () => {
    expect(reached(goal("rebound", 15), match(), 6)).toBe(6);
  });

  it("asks a match only for what is still missing", () => {
    const day = DAYS[0]!;
    const [, a, b] = goalsOf(day);
    const [x, y] = countedOf(day, [0, 0, b.need - 1]);
    expect(x).toMatchObject({ id: a.id, need: a.need });
    expect(y).toMatchObject({ id: b.id, need: 1 });
    // One that is done asks for nothing more.
    expect(countedOf(day, [0, a.need, 0])[0].need).toBe(0);
  });
});
