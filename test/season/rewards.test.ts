// What the season's pages show for playing, in ATOS and force. Nothing here pays any of it.
import { describe, expect, it } from "vitest";
import { STEPS } from "../../src/levels/steps";
import { START } from "../../src/progress/ladder";
import { NO_CUPS } from "../../src/cup/cupStore";
import { FORCE, forceOf, VERIFYING } from "../../src/season/rewards";
import { DIVISIONS } from "../../src/season/league";

describe("the rewards", () => {
  it("are the ones that were decided on", () => {
    expect(FORCE.boost).toEqual({ force: 1000, hours: 24 });
    expect(VERIFYING.goals).toBe(200);
    expect(VERIFYING.days).toBe(1000);
    expect(VERIFYING.league).toEqual([0, 100, 300, 800, 2000]);
    expect(VERIFYING.league).toHaveLength(DIVISIONS.length);
    expect(VERIFYING.first).toEqual({ places: 100, unlocked: 23000 });
  });

  it("come to 500 force for good in all, and no more", () => {
    const steps = FORCE.steps.reduce((sum, f) => sum + f * STEPS, 0);
    const cups = FORCE.cups.reduce((sum, f) => sum + f, 0);
    expect(steps + cups).toBe(500);
  });

  it("count a step once, in whichever game it was climbed, and each of the three cups once", () => {
    expect(forceOf(START, NO_CUPS)).toBe(0);
    const climbs = { "five-easy": { up: 3, lost: 0 }, easy: { up: 2, lost: 0 }, medium: { up: 1, lost: 0 } };
    expect(forceOf({ ...START, climbs }, NO_CUPS)).toBe(3 * FORCE.steps[0]! + FORCE.steps[1]!);
    expect(forceOf(START, { ...NO_CUPS, won: [["cobras", "frost"], [], []] })).toBe(FORCE.cups[0]);
    const all = Object.fromEntries(["five-easy", "five-medium", "five-hard", "easy", "medium", "hard"].map((id) => [id, { up: STEPS, lost: 0 }]));
    expect(forceOf({ ...START, climbs: all }, { ...NO_CUPS, won: [["cobras"], ["cobras"], ["cobras"]] })).toBe(500);
  });
});
