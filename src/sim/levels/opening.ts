// Which of the person's moves are open after so many matches. Matches lost count like matches won.
import { Open } from "../match/rules";

/** After how many matches each one opens, the first first. */
export const OPENS_AFTER: readonly (readonly [bit: number, after: number])[] = [
  [Open.StepBack, 1],
  [Open.AlleyOop, 2],
  [Open.Fire, 3],
  [Open.Spin, 5],
  [Open.Round, 7],
  [Open.Euro, 9],
  [Open.Fade, 12],
];

/** The moves that are open after so many matches, as bits of `Open`. */
export function openAfter(played: number): number {
  let open = 0;
  for (const [bit, after] of OPENS_AFTER) if (played >= after) open |= bit;
  return open;
}
