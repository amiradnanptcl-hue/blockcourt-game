// What the season's pages show for playing, in ATOS and force. The game holds no key to pay any of it. It is
// given as a test, to a balance on the phone (platform/account.ts), and the pages say so. These are the only
// numbers of it.
import type { Cups } from "../cup/cupStore";
import { STEPS } from "../levels/steps";
import type { Progress } from "../progress/ladder";

/**
 * How all this stands: only planned, with nothing paid yet; given as a test, to a balance that is called one;
 * or not to be spoken of at all.
 */
export type Rewards = "planned" | "test" | "hidden";

/** Force is what mining goes by in the Atoshi app. It is no token and cannot be withdrawn. */
export const FORCE = {
  /** For the first match of a day that is played to its end. */
  boost: { force: 1000, hours: 24 },
  /** For good: for each step of Easy, Medium and Hard, the first time it is climbed. */
  steps: [5, 10, 20],
  /** For good: for the first Bronze, Silver and Gold Cup. */
  cups: [75, 100, 150],
} as const;

/** ATOS that are still to be verified, as the app's own check-in gives them. */
export const VERIFYING = {
  /** For the day's three goals. */
  goals: 200,
  /** For five match days in a week. */
  days: 1000,
  /** By the division in which a season is ended, from Bronze to Legend. */
  league: [0, 100, 300, 800, 2000],
  /** The first so many of a season have up to so many of the ones they hold already verified. */
  first: { places: 100, unlocked: 23000 },
} as const;

/** The levels of the two games, Easy to Hard. A step counts once, in whichever of the two it was climbed. */
const LEVELS = [["five-easy", "easy"], ["five-medium", "medium"], ["five-hard", "hard"]] as const;

/** All the force for good there is. */
export const ALL_FORCE = [...FORCE.steps.map((force) => STEPS * force), ...FORCE.cups].reduce((sum, force) => sum + force, 0);

/** How much force for good somebody has reached by now. */
export function forceOf(progress: Progress, cups: Cups): number {
  let sum = 0;
  for (const [level, ids] of LEVELS.entries()) {
    const up = Math.max(...ids.map((id) => progress.climbs[id]?.up ?? 0));
    sum += Math.min(up, STEPS) * (FORCE.steps[level] ?? 0);
  }
  for (const [rank, force] of FORCE.cups.entries()) if ((cups.won[rank]?.length ?? 0) > 0) sum += force;
  return sum;
}
