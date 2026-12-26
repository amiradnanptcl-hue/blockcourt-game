// The new moves: when each opens, what it is called and how it is said to be done.
import { describe, expect, it } from "vitest";
import { ALL_OPEN } from "../../src/sim/match/rules";
import { NEW_MOVES, nextMove, openAfter } from "../../src/progress/moves";
import { asTheRuleSays } from "../ui/rule";

describe("the new moves", () => {
  it("are all there, and each opens once, one at a time", () => {
    expect(NEW_MOVES.reduce((all, m) => all | m.bit, 0)).toBe(ALL_OPEN);
    expect(new Set(NEW_MOVES.map((m) => m.bit)).size).toBe(NEW_MOVES.length);
    for (let i = 1; i < NEW_MOVES.length; i++) expect(NEW_MOVES[i]!.after).toBeGreaterThan(NEW_MOVES[i - 1]!.after);
  });

  it("the first opens after somebody's first match, and all of them within a few evenings", () => {
    expect(openAfter(0)).toBe(0);
    expect(NEW_MOVES[0]!.after).toBe(1);
    expect(openAfter(12)).toBe(ALL_OPEN);
    expect(openAfter(11)).not.toBe(ALL_OPEN);
  });

  it("say what comes next and how far off it is", () => {
    expect(nextMove(0)).toEqual({ move: NEW_MOVES[0], left: 1 });
    expect(nextMove(3)).toEqual({ move: NEW_MOVES[3], left: 2 });
    expect(nextMove(12)).toBeNull();
  });

  it("are named by the rule for labels, and said how to do in one short line", () => {
    for (const { title, how } of NEW_MOVES) {
      expect(title).toBe(asTheRuleSays(title));
      for (const line of typeof how === "string" ? [how] : how) {
        expect(line.length, line).toBeLessThanOrEqual(64);
        expect(line).not.toMatch(/[.!]$/);
      }
    }
  });
});
