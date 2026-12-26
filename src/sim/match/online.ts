// What an online match is, for both phones and for the match server. Data and a few numbers:
// all three must agree on them, which is why they live with the simulation.
import type { MatchRules, Skill } from "./rules";

/**
 * Both ends must speak the same version, and play by the same rules. A phone with another one is asked to reload. It goes up
 * with every change to either, however small, and test/match/onlineRules.test.ts says when one to the rules has been made.
 */
export const PROTOCOL = 10;

/**
 * The most steps a phone takes back and runs again when the other person's input arrives
 * late: 300 ms. Past that a phone waits for the other instead of running further ahead.
 * It has to be more than the way to the server and back, or a person's own inputs count
 * later than they saw them: whoever turns is then pulled back to where they were.
 */
export const MAX_REWIND = 36;

/** A phone reports the hash of its state each time this many more steps are final: once a second. */
export const HASH_EVERY = 120;

/**
 * The longest the server waits for a phone before it calls a step final without it: 150 ms.
 * Nobody's match is held up for longer than this by the other person's line. An input that
 * arrives after its step is final counts at the first step that is not. So this has to be
 * more than the way to the server, on any line that is to play well.
 */
export const GRACE = 18;

/**
 * An input this many steps too late (half a second) is not acted out at all: a shot from a
 * line that stalled two seconds ago must not be taken now. Only where the thumbs were left counts.
 */
export const LATE_LIMIT = 60;

/** The furthest ahead of the server's clock a phone's step may be: half a second. */
export const FUTURE = 60;

/** A phone not heard from for this long is away, and the computer plays for its person. */
export const AWAY_AFTER_MS = 3000;

/** From the moment two people are matched to the first step, for both phones to get ready. */
export const START_DELAY_MS = 3000;

/**
 * How well a person's four team-mates play, the same on both teams. They are the team-mates
 * of src/levels/fiveASide.ts, and a test holds the two together.
 */
const MATE: Skill = {
  react: 22,
  aimSpread: 13,
  guardGap: 1.5,
  positionError: 0.4,
  stealRate: 0.03,
  blockRate: 0.45,
  fakeBite: 0.5,
  shotRange: 6.6,
  openNeed: 1.8,
  pace: 0.9,
  care: 0.55,
  pass: 0.55,
  drive: 0.35,
  three: 0.5,
  tricks: 0.35,
};

const FIVE: MatchRules = { halfSeconds: 90, shotClockSeconds: 16, teamSize: 5, skills: [null, null], mates: [MATE, MATE], guide: 0.6 };

/** The kinds of match the server can start. A match's record names its kind, so it can be played again. */
export const FORMATS: readonly string[] = ["five"];

export function formatRules(format: string): MatchRules | null {
  return format === "five" ? FIVE : null;
}
