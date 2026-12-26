// How somebody gets on from their first match to the hardest computer: the steps they climb, the help
// after a run of losses, and the moves that open along the way.
import { describe, expect, it } from "vitest";
import { fiveASide } from "../../src/levels/fiveASide";
import { oneOnOne, type OneOnOne } from "../../src/levels/oneOnOne";
import { levelOf, STEPS } from "../../src/levels/steps";
import { climbOf, counted, easierBy, finished, matchAt, type Progress, readProgress, START, stepFor, writeProgress } from "../../src/progress/ladder";
import { ALL_OPEN, Open } from "../../src/sim/match/rules";
import { rulesOf } from "../../src/sim/season/played";

const EASY = 0;
const MEDIUM = 1;
const HARD = 2;
const levels = fiveASide;

/** Plays so many matches of a level: "W" for a win, "L" for a loss. */
function plays(from: Progress, level: number, results: string): Progress {
  let p = from;
  for (const r of results) p = finished(p, levels, level, r === "W").progress;
  return p;
}
/** The rules of their next match on a level. */
const rulesFor = (p: Progress, of: readonly OneOnOne[], index: number) => rulesOf(matchAt(p, of === oneOnOne ? 1 : 5, stepFor(p, of, index), "street"));
const skillAt = (p: Progress, level: number) => rulesFor(p, levels, level).skills[1];

describe("the way up", () => {
  it("starts at the first step of whichever level somebody picks", () => {
    for (const i of [EASY, MEDIUM, HARD]) expect(skillAt(START, i)).toEqual(levels[i]!.steps[0]!.skills[1]);
  });

  it("goes up one step with a win, and never down with a loss", () => {
    const one = plays(START, EASY, "W");
    expect(climbOf(one, levels[EASY]!.id).up).toBe(1);
    expect(skillAt(one, EASY)).toEqual(levels[EASY]!.steps[1]!.skills[1]);
    expect(climbOf(plays(one, EASY, "L"), levels[EASY]!.id).up).toBe(1);
    expect(skillAt(plays(one, EASY, "L"), EASY)).toEqual(levels[EASY]!.steps[1]!.skills[1]);
  });

  it("ends at the top of its level and stays there", () => {
    const top = plays(START, EASY, "WWWWWWW");
    expect(climbOf(top, levels[EASY]!.id).up).toBe(STEPS);
    expect(skillAt(top, EASY)).toEqual(levels[EASY]!.rules.skills[1]);
  });

  it("says so when the last step of a level has been won, once", () => {
    const four = plays(START, EASY, "WWWW");
    const five = finished(four, levels, EASY, true);
    expect(five.climbed && five.done).toBe(true);
    const six = finished(five.progress, levels, EASY, true);
    expect(six.climbed || six.done).toBe(false);
  });

  it("each level is climbed by itself, and so is each kind of match", () => {
    const p = plays(START, MEDIUM, "WW");
    expect(skillAt(p, EASY)).toEqual(levels[EASY]!.steps[0]!.skills[1]);
    expect(rulesFor(p, oneOnOne, MEDIUM).skills[1]).toEqual(oneOnOne[MEDIUM]!.steps[0]!.skills[1]);
  });
});

describe("after a run of losses", () => {
  it("says which step a match is really played at, counted through all three levels", () => {
    expect(stepFor(START, levels, EASY)).toBe(0);
    expect(stepFor(plays(START, MEDIUM, "WW"), levels, MEDIUM)).toBe(STEPS + 2);
    // Two losses at the first step of Medium: the next is played against the last step of Easy, whatever the menu says.
    const helped = plays(START, MEDIUM, "LL");
    expect(stepFor(helped, levels, MEDIUM)).toBe(STEPS - 1);
    expect(levelOf(stepFor(helped, levels, MEDIUM))).toBe(EASY);
    expect(skillAt(helped, MEDIUM)).toEqual(levels[EASY]!.steps[STEPS - 1]!.skills[1]);
  });

  it("one loss changes nothing, the second makes the next match a step easier, and so does every one after it", () => {
    const three = plays(START, EASY, "WWW");
    const id = levels[EASY]!.id;
    expect(easierBy(plays(three, EASY, "L"), levels, EASY)).toBe(0);
    expect(easierBy(plays(three, EASY, "LL"), levels, EASY)).toBe(1);
    expect(easierBy(plays(three, EASY, "LLL"), levels, EASY)).toBe(2);
    expect(skillAt(plays(three, EASY, "LL"), EASY)).toEqual(levels[EASY]!.steps[2]!.skills[1]);
    expect(climbOf(plays(three, EASY, "LLL"), id).up, "nothing that was won is taken away").toBe(3);
  });

  it("there is nothing easier than the first step of all, and it never says that there is", () => {
    const lost = plays(START, EASY, "LLLLLL");
    expect(skillAt(lost, EASY)).toEqual(levels[EASY]!.steps[0]!.skills[1]);
    expect(easierBy(lost, levels, EASY)).toBe(0);
    expect(easierBy(plays(START, EASY, "WLLLLL"), levels, EASY)).toBe(1);
  });

  it("goes down into the level before, where there is one", () => {
    const p = plays(START, MEDIUM, "LL");
    expect(skillAt(p, MEDIUM)).toEqual(levels[EASY]!.steps[STEPS - 1]!.skills[1]);
    expect(easierBy(plays(START, MEDIUM, "LLL"), levels, MEDIUM)).toBe(2);
  });

  it("a win against a computer that held back brings it back to its step, and is no step up", () => {
    const low = plays(START, EASY, "WWWLL");
    const after = finished(low, levels, EASY, true);
    expect(after.climbed).toBe(false);
    expect(after.back).toBe(true);
    expect(climbOf(after.progress, levels[EASY]!.id)).toEqual({ up: 3, lost: 0 });
    expect(easierBy(after.progress, levels, EASY)).toBe(0);
    expect(finished(after.progress, levels, EASY, true).climbed).toBe(true);
  });

  it("a win on the first step after losing there is a step up like any other: nothing was made easier", () => {
    const after = finished(plays(START, EASY, "LLL"), levels, EASY, true);
    expect(after.climbed).toBe(true);
    expect(after.back).toBe(false);
  });
});

describe("the moves", () => {
  const open = (p: Progress): number => rulesFor(p, levels, EASY).open?.[0] ?? -1;

  it("open by matches finished, won or lost, at whatever level", () => {
    expect(open(START)).toBe(0);
    expect(open(plays(START, EASY, "L"))).toBe(Open.StepBack);
    expect(open(plays(START, HARD, "LL"))).toBe(Open.StepBack | Open.AlleyOop);
    expect(open(plays(START, EASY, "LWLWLWLWLWLW"))).toBe(ALL_OPEN);
  });

  it("say which one a match has opened, and nothing when it has not", () => {
    const first = finished(START, levels, EASY, false);
    expect(first.move?.bit).toBe(Open.StepBack);
    const four = plays(START, EASY, "LLL");
    expect(finished(four, levels, EASY, true).move).toBeNull();
  });

  it("the computer has them all from the start: how often it does them is its level's business", () => {
    expect(rulesFor(START, levels, HARD).open?.[1]).toBe(ALL_OPEN);
  });
});

describe("a match that is on none of the levels, as in a championship", () => {
  it("opens moves as any other does, and leaves the levels alone", () => {
    const p = plays(START, EASY, "WL");
    const after = counted(p);
    expect(after.progress).toEqual({ ...p, played: 3 });
    expect(after.move?.bit).toBe(Open.Fire);
    expect(counted(after.progress).move).toBeNull();
  });
});

describe("what is kept on the phone", () => {
  it("comes back as it was", () => {
    const p = { ...plays(START, EASY, "WWLL"), stars: 7 };
    expect(readProgress(writeProgress(p))).toEqual(p);
  });

  it("nothing, or nonsense, is somebody new", () => {
    for (const text of ["", "null", "7", "[]", "{", '{"played":-3,"climbs":{"easy":{"up":99,"lost":-1}},"stars":"many"}']) {
      const p = readProgress(text);
      expect(p.played).toBe(0);
      expect(p.stars).toBe(0);
      for (const climb of Object.values(p.climbs)) {
        expect(climb.up).toBeLessThanOrEqual(STEPS);
        expect(climb.lost).toBeGreaterThanOrEqual(0);
      }
    }
  });
});
