// The way up against the computer. Easy, Medium and Hard have five steps each, from somebody's first
// match ever to a computer that gives nothing away. A win goes one step up. Data and a little
// arithmetic: a match is told the rules of its step and knows nothing of the others.
import type { MatchRules, Skill } from "../match/rules";

export const STEPS = 5;

/** The level that a step belongs to, with the steps counted through all three: 0 Easy, 1 Medium, 2 Hard. */
export const levelOf = (step: number): number => Math.floor(step / STEPS);

/** The computer at one of the marks the steps are measured between. */
export interface Mark {
  skill: Skill;
  /** How far it plays to the person's level: see `MatchRules.give`. */
  give: number;
  /** How wide the timing windows are, for both sides: see `MatchRules.windows`. */
  windows: number;
}

const lerp = (a: number, b: number, share: number): number => (share >= 1 ? b : a + (b - a) * share);

/** A computer player part of the way from one to another. At 1 it is the other. */
export function between(a: Skill, b: Skill, share: number): Skill {
  const out = { ...b };
  for (const key of Object.keys(b) as (keyof Skill)[]) out[key] = lerp(a[key], b[key], share);
  return out;
}

/**
 * The five steps of a level that ends at `to`. The first level starts right at `from`. Every later one
 * starts a step past it, since `from` is where the level before it ended.
 */
export function stepsBetween(from: Mark, to: Mark, isFirst: boolean, rules: (mark: Mark) => MatchRules): readonly MatchRules[] {
  return Array.from({ length: STEPS }, (_, i) => {
    const share = isFirst ? i / (STEPS - 1) : (i + 1) / STEPS;
    return rules({
      skill: share >= 1 ? to.skill : between(from.skill, to.skill, share),
      give: lerp(from.give, to.give, share),
      windows: lerp(from.windows, to.windows, share),
    });
  });
}
