// The computer plays to the person's level: rougher while it leads or while the person's shots will
// not fall, sharper when the person runs away with it. It is worked out from the score and the shots
// alone, and it changes how well the computer plays and nothing else.
import { describe, expect, it } from "vitest";
import { TEAM_EASY, teamLevels } from "../../src/levels/fiveASide";
import { hashState } from "../../src/sim/hash";
import type { MatchRules, Skill } from "../../src/sim/match/rules";
import { createMatch, type MatchState } from "../../src/sim/match/state";
import { easeOf, tempered } from "../../src/sim/match/temper";
import { playInTeam } from "./teamPerson";

const EASY: MatchRules = { ...teamLevels(5)[0]!.rules, give: 1 };

/** A match in which the two sides have made and missed so much. Every basket here is a two. */
function at(mine: readonly [makes: number, shots: number], theirs: readonly [makes: number, shots: number], clock = 5400): MatchState {
  const s = createMatch(1, EASY);
  [mine, theirs].forEach(([makes, shots], t) => {
    s.score[t] = 2 * makes;
    s.stats[t]!.makes = makes;
    s.stats[t]!.shots = shots;
  });
  s.clock = clock;
  return s;
}

const ease = (s: MatchState, rules = EASY) => easeOf(s, rules, 1);

describe("how far the computer gives way", () => {
  it("not at all as the match begins, nor in an even one", () => {
    expect(ease(createMatch(1, EASY))).toBe(0);
    expect(Math.abs(ease(at([4, 9], [4, 9])))).toBeLessThan(0.15);
  });

  it("more and more as it gets ahead", () => {
    const by = [0, 1, 2, 3].map((n) => ease(at([2, 4], [2 + n, 9])));
    for (let i = 1; i < by.length; i++) expect(by[i]!).toBeGreaterThan(by[i - 1]!);
    expect(by[1]).toBeGreaterThan(0);
    expect(ease(at([2, 4], [12, 14]))).toBe(1);
  });

  it("while the person keeps missing, though the score is level", () => {
    const cold = [0, 2, 4, 6].map((misses) => ease(at([1, 1 + misses], [1, 3])));
    for (let i = 1; i < cold.length; i++) expect(cold[i]!).toBeGreaterThan(cold[i - 1]!);
    expect(cold[3]).toBeGreaterThan(0.3);
  });

  it("not when the person leads and makes everything: then it plays better than it is", () => {
    expect(ease(at([5, 5], [1, 5]))).toBeLessThan(-0.4);
    expect(ease(at([12, 12], [0, 9]))).toBeGreaterThanOrEqual(-1);
  });

  it("the same lead weighs more with less time to make it up in", () => {
    const s = (clock: number) => {
      const m = at([3, 7], [5, 9], clock);
      m.half = 2;
      return m;
    };
    expect(ease(s(600))).toBeGreaterThan(ease(s(10_000)));
  });

  it("not at all between two people, between two computers, or where the rules do not say so", () => {
    const s = at([1, 9], [8, 9]);
    const { give: _, ...plain } = EASY;
    expect(easeOf(s, plain, 1)).toBe(0);
    expect(easeOf(s, { ...EASY, skills: [null, null] }, 1)).toBe(0);
    expect(easeOf(s, { ...EASY, skills: [TEAM_EASY, TEAM_EASY] }, 1)).toBe(0);
    // Nor is there any for the person's own side.
    expect(easeOf(s, EASY, 0)).toBe(0);
  });

  it("reads the match and leaves it as it was", () => {
    const s = at([1, 9], [8, 9]);
    const before = hashState(s);
    ease(s);
    expect(hashState(s)).toBe(before);
  });
});

describe("what giving way does to it", () => {
  const out = { ...TEAM_EASY } as Skill;

  it("nothing at nought", () => {
    expect(tempered(TEAM_EASY, 0, out)).toEqual(TEAM_EASY);
  });

  it("easier is slower, wilder, further off and gentler, and sharper is the other way", () => {
    const soft = { ...tempered(TEAM_EASY, 1, out) };
    const sharp = { ...tempered(TEAM_EASY, -1, out) };
    for (const [a, b] of [[soft, TEAM_EASY], [TEAM_EASY, sharp]] as const) {
      expect(a.aimSpread).toBeGreaterThan(b.aimSpread);
      expect(a.react).toBeGreaterThan(b.react);
      expect(a.guardGap).toBeGreaterThan(b.guardGap);
      expect(a.positionError).toBeGreaterThan(b.positionError);
      expect(a.stealRate).toBeLessThan(b.stealRate);
      expect(a.blockRate).toBeLessThan(b.blockRate);
      // It settles for a jump shot more often, where the ring has more to say.
      expect(a.drive).toBeLessThan(b.drive);
    }
    // It still plays basketball: it goes on shooting from the same places, and is never frozen.
    expect(soft.shotRange).toBe(TEAM_EASY.shotRange);
    expect(soft.react).toBeLessThan(90);
    expect(sharp.react).toBeGreaterThan(10);
    for (const k of [soft, sharp]) for (const share of [k.stealRate, k.blockRate, k.fakeBite]) {
      expect(share).toBeGreaterThanOrEqual(0);
      expect(share).toBeLessThanOrEqual(1);
    }
  });

  it("makes no new object: it is asked for at every step", () => {
    expect(tempered(TEAM_EASY, 0.4, out)).toBe(out);
  });
});

describe("in a match", () => {
  /** A person who cannot hit a thing. */
  const HOPELESS = { spread: 40, late: 80, passes: false };

  it("the computer's shots fall less often when the person's do not fall at all", () => {
    const made = (rules: MatchRules): number => {
      let makes = 0;
      let shots = 0;
      for (let seed = 1; seed <= 8; seed++) {
        const s = playInTeam(rules, seed, HOPELESS);
        makes += s.stats[1]!.makes;
        shots += s.stats[1]!.shots;
      }
      return makes / shots;
    };
    expect(made(EASY)).toBeLessThan(made({ ...EASY, give: 0 }) - 0.08);
  });
});
