// Rules used by the match tests.
import type { MatchRules, Skill } from "../../src/sim/match/rules";

export const STEADY: Skill = {
  react: 20,
  aimSpread: 8,
  guardGap: 1.4,
  positionError: 0.3,
  stealRate: 0.5,
  blockRate: 0.5,
  fakeBite: 0.5,
  shotRange: 6.5,
  openNeed: 1.8,
  pace: 0.9,
  care: 0.5,
  pass: 0.5,
  drive: 0,
  three: 0,
  tricks: 0,
};

/** A computer player that stays where it is put, so a test can arrange the floor. */
export const STILL: Skill = { ...STEADY, pace: 0, stealRate: 0, blockRate: 0, pass: 0, positionError: 0 };

/** No help for a person's feet in defence, so that whoever a test stands somewhere stays there. */
const CLOCKS = { halfSeconds: 90, shotClockSeconds: 12, guide: 0 };

/** One against one: a person in slot 0 against a middling computer in slot 1. */
export const PRACTICE: MatchRules = { ...CLOCKS, teamSize: 1, skills: [null, STEADY], mates: [STEADY, STEADY] };
/** One against one with nobody at the controls on either side: the test drives both. */
export const HANDS_ON: MatchRules = { ...CLOCKS, teamSize: 1, skills: [null, null], mates: [STEADY, STEADY] };

/** Five a side, a person on each team, and team-mates who stand still. */
export const FIVE_STILL: MatchRules = { ...CLOCKS, teamSize: 5, skills: [null, null], mates: [STILL, STILL] };
/** Five a side, a person against the computer, with team-mates who play. */
export const FIVE: MatchRules = { ...CLOCKS, teamSize: 5, skills: [null, STEADY], mates: [STEADY, STEADY] };
/** Five a side with the computer on both teams. */
export const FIVE_WATCH: MatchRules = { ...CLOCKS, teamSize: 5, skills: [STEADY, STEADY], mates: [STEADY, STEADY] };
export const THREE_WATCH: MatchRules = { ...CLOCKS, teamSize: 3, skills: [STEADY, STEADY], mates: [STEADY, STEADY] };
