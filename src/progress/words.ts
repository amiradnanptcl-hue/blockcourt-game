// What the pages say of how somebody is getting on: one sentence at a time, and never two pieces of news in it.
import type { OneOnOne } from "../levels/oneOnOne";
import { STEPS } from "../levels/steps";
import { type After, climbOf, type Progress } from "./ladder";
import { NEW_MOVES, type NewMove, nextMove } from "./moves";

/** Under the steps of the level, on the page after a match. */
export function climbLine(after: After, levels: readonly OneOnOne[], index: number, won: boolean): string {
  const level = levels[index];
  const next = levels[index + 1]?.name ?? "";
  if (!level) return "";
  const { up, lost } = climbOf(after.progress, level.id);
  if (after.done) return next === "" ? `${level.name} is done. Nobody plays better` : `${level.name} is done. On to ${next}`;
  if (after.climbed) return "One step up. The computer gets a little better";
  if (after.back) return "Next time the computer plays at your step again";
  if (won) return next === "" ? "Still nobody better than you" : `You have beaten ${level.name}. Try ${next}`;
  if (after.easier > 1) return "The computer holds back a little more next time";
  if (after.easier > 0) return "The computer holds back a little next time";
  if (lost > 1) return "The Demo shows you how, one step at a time";
  return up < STEPS ? "A win takes you one step up" : "";
}

function opens(move: NewMove, left: number): string {
  return left === 1 ? `${move.title} opens after this match` : `${move.title} opens in ${left} matches`;
}

/** Under the button that starts a match, which is half as wide as a phone: the move that comes next, or once they are all open how many steps of the level have been won. */
export function homeLine(p: Progress, up: number): string {
  const next = nextMove(p.played);
  if (!next) return `${up} of ${STEPS} steps won`;
  return next.left === 1 ? `${next.move.title} opens next` : `${next.move.title} in ${next.left} matches`;
}

/** In answer to a flick for a move that is not open yet: when it will be. */
export function closedLine(p: Progress, bit: number): string {
  const move = NEW_MOVES.find((m) => m.bit === bit);
  return move && move.after > p.played ? opens(move, move.after - p.played) : "";
}

/** Under the name of a lesson about a move that is not open in matches yet: when it will be. */
export function lessonLine(p: Progress, lesson: string): string {
  const move = NEW_MOVES.find((m) => m.lesson === lesson);
  if (!move || move.after <= p.played) return "";
  const left = move.after - p.played;
  return left === 1 ? "Opens after your next match" : `Opens in ${left} matches`;
}
