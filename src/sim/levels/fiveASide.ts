// Five a side against the computer: the match. Data only: the match reads it, nothing here runs.
import type { MatchRules, Skill } from "../match/rules";
import { EASY, GUIDE, HARD, levelsOf, marks, MEDIUM, oneOnOne, type OneOnOne, ROOKIE } from "./oneOnOne";

const HALF_SECONDS = 90;
/** Longer than one against one: the ball has to be brought up the floor to four team-mates and moved about. */
const SHOT_CLOCK_SECONDS = 16;

/**
 * A person and four team-mates against a computer team of `skill`. The team-mates are sound
 * at every level, so the level changes the other team, not how much help the person gets.
 * `size` is five. Three is kept as a fallback for a small screen.
 */
export function teamRules(skill: Skill, size = 5): MatchRules {
  return { halfSeconds: HALF_SECONDS, shotClockSeconds: SHOT_CLOCK_SECONDS, teamSize: size, skills: [null, skill], mates: [TEAM_MATE, skill], guide: GUIDE };
}

/** Behind the menu two computer teams play each other. */
export function demoRules(size = 5): MatchRules {
  return { halfSeconds: HALF_SECONDS, shotClockSeconds: SHOT_CLOCK_SECONDS, teamSize: size, skills: [TEAM_MEDIUM, TEAM_MEDIUM], mates: [TEAM_MEDIUM, TEAM_MEDIUM], guide: 0 };
}

/**
 * Struck against somebody whose defence runs 0.4 to 0.5 s behind the play, as a thumb's does.
 * On Easy somebody new to the game wins over a third and a casual player two in three; on
 * Medium a good player wins rather more than half; on Hard a good player wins about a third.
 */
export const TEAM_ROOKIE: Skill = { ...ROOKIE, react: 48, aimSpread: 40, pass: 0.4, openNeed: 1.4, stealRate: 0.003, fakeBite: 0.6, pace: 0.64 };
export const TEAM_EASY: Skill = { ...EASY, react: 34, aimSpread: 18, pass: 0.5, openNeed: 1.4, stealRate: 0.012, fakeBite: 0.5, pace: 0.72 };
export const TEAM_MEDIUM: Skill = { ...MEDIUM, aimSpread: 17, openNeed: 1.8, stealRate: 0.03, pace: 0.87, tricks: 0.35 };
export const TEAM_HARD: Skill = { ...HARD, aimSpread: 12, openNeed: 2.2, stealRate: 0.06, pace: 0.97, tricks: 0.85 };

/** Whoever plays beside a person: sound, whatever the level. */
export const TEAM_MATE: Skill = { ...MEDIUM, aimSpread: 13, openNeed: 1.8, stealRate: 0.03, pace: 0.9, tricks: 0.35 };

const MARKS = marks([TEAM_ROOKIE, TEAM_EASY, TEAM_MEDIUM, TEAM_HARD]);

/** The levels on the menu, for teams of `size`. */
export function teamLevels(size = 5): readonly OneOnOne[] {
  const name = size === 5 ? "five" : size === 3 ? "three" : `team${size}`;
  return levelsOf([`${name}-easy`, `${name}-medium`, `${name}-hard`], MARKS, ({ skill, give, windows }) => ({ ...teamRules(skill, size), give, windows }));
}

export const fiveASide: readonly OneOnOne[] = teamLevels(5);

/** The levels of a match with so many players a side. */
export const levelsFor = (size: number): readonly OneOnOne[] => (size === 1 ? oneOnOne : size === 5 ? fiveASide : teamLevels(size));
