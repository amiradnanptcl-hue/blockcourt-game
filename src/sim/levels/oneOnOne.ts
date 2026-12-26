// One against one, against the computer. Data only: the match reads it, nothing here runs.
import { ALL_OPEN, type MatchRules, type Skill } from "../match/rules";
import { levelOf, type Mark, STEPS, stepsBetween } from "./steps";

/*
 * With nobody beside you there is nobody to cover for a late step, so the computer's legs are
 * slower and its shot is looser here than in a team. Struck against somebody whose defence runs
 * 0.4 to 0.5 s behind the play: on Easy a newcomer wins about half and a casual player two in
 * three, on Medium a good player six in ten, on Hard a good player rather more than one in four.
 * A stick has seven steps each way, so a small change of pace may do nothing, and the next a lot.
 */

/** For somebody's first match ever: half asleep, all thumbs, and never near the ball. */
export const ROOKIE: Skill = {
  react: 56,
  aimSpread: 42,
  guardGap: 2.6,
  positionError: 1.1,
  stealRate: 0.006,
  blockRate: 0.04,
  fakeBite: 0.8,
  shotRange: 7.2,
  openNeed: 1.0,
  pace: 0.6,
  care: 0.1,
  pass: 0.25,
  drive: 0.3,
  three: 0.2,
  tricks: 0,
};

/** Slow to react, and takes shots it should not. */
export const EASY: Skill = {
  react: 44,
  aimSpread: 20,
  guardGap: 1.9,
  positionError: 0.7,
  stealRate: 0.03,
  blockRate: 0.15,
  fakeBite: 0.7,
  shotRange: 7.2,
  openNeed: 1.0,
  pace: 0.68,
  care: 0.2,
  pass: 0.3,
  drive: 0.35,
  three: 0.25,
  tricks: 0.06,
};

/** In between: sound, not sharp. */
export const MEDIUM: Skill = {
  react: 22,
  aimSpread: 14,
  guardGap: 1.5,
  positionError: 0.4,
  stealRate: 0.07,
  blockRate: 0.45,
  fakeBite: 0.5,
  shotRange: 6.6,
  openNeed: 1.4,
  pace: 0.75,
  care: 0.55,
  pass: 0.55,
  drive: 0.35,
  three: 0.5,
  tricks: 0.25,
};

/** Quicker, and goes for steals and blocks. */
export const HARD: Skill = {
  react: 14,
  aimSpread: 12,
  guardGap: 1.25,
  positionError: 0.25,
  stealRate: 0.1,
  blockRate: 0.7,
  fakeBite: 0.25,
  shotRange: 6.2,
  openNeed: 1.7,
  pace: 0.85,
  care: 0.9,
  pass: 0.8,
  drive: 0.35,
  three: 0.6,
  tricks: 0.5,
};

export interface OneOnOne {
  id: string;
  /** On its button. */
  name: string;
  /** The same in full, for a screen reader. The computer is always called the computer. */
  label: string;
  /** As hard as the level gets: the last of its steps. */
  rules: MatchRules;
  /** From the first time somebody picks it to its hardest. */
  steps: readonly MatchRules[];
}

/** The rules of one of the steps, counted through all the levels of a kind of match, for somebody to whom these moves are open. The computer has them all. */
export function rulesAtStep(levels: readonly OneOnOne[], step: number, open: number): MatchRules {
  const rules = levels[levelOf(step)]?.steps[step % STEPS];
  if (!rules) throw new Error(`No step ${step}`);
  return { ...rules, open: [open, ALL_OPEN] };
}

/** The marks between which the steps of the three levels lie, for four computers from the softest to the hardest. */
export function marks(skills: readonly [Skill, Skill, Skill, Skill]): readonly [Mark, Mark, Mark, Mark] {
  const [rookie, easy, medium, hard] = skills;
  return [
    { skill: rookie, give: 1, windows: 1.35 },
    { skill: easy, give: 0.8, windows: 1 },
    { skill: medium, give: 0.4, windows: 1 },
    { skill: hard, give: 0.15, windows: 1 },
  ];
}

/** The three levels with their steps, for a kind of match whose rules are made by `rules`. */
export function levelsOf(ids: readonly [string, string, string], [rookie, easy, medium, hard]: readonly [Mark, Mark, Mark, Mark], rules: (mark: Mark) => MatchRules): readonly OneOnOne[] {
  const level = (id: string, name: string, from: Mark, to: Mark): OneOnOne => {
    const steps = stepsBetween(from, to, from === rookie, rules);
    return { id, name, label: `Computer: ${name.toLowerCase()}`, rules: steps[steps.length - 1] as MatchRules, steps };
  };
  return [level(ids[0], "Easy", rookie, easy), level(ids[1], "Medium", easy, medium), level(ids[2], "Hard", medium, hard)];
}

const HALF_SECONDS = 90;
const SHOT_CLOCK_SECONDS = 12;
/** How much a person's feet are helped in defence, at every level and online. The levels change the computer, not the person. */
export const GUIDE = 0.6;

const rulesAt = ({ skill, give, windows }: Mark): MatchRules => ({
  halfSeconds: HALF_SECONDS,
  shotClockSeconds: SHOT_CLOCK_SECONDS,
  teamSize: 1,
  skills: [null, skill],
  mates: [MEDIUM, skill],
  guide: GUIDE,
  give,
  windows,
});

export const oneOnOne: readonly OneOnOne[] = levelsOf(["easy", "medium", "hard"], marks([ROOKIE, EASY, MEDIUM, HARD]), rulesAt);
