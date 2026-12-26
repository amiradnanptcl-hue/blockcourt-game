// The moves that open as somebody plays, and how each is done. Matches lost count like matches won, so
// nobody is kept from anything by losing. Data and a little counting.
import { Open } from "../sim/match/rules";
import { openAfter, OPENS_AFTER } from "../sim/levels/opening";
import type { Words } from "../tour/script";

export { openAfter };

export interface NewMove {
  /** Its bit of `Open`. */
  bit: number;
  /** It opens once so many matches have been played to the end. */
  after: number;
  title: string;
  /** How it is done, for thumbs and for keys. */
  how: Words;
  /** Its lesson in the Demo. */
  lesson: string;
}

const SAID: Readonly<Record<number, Omit<NewMove, "bit" | "after">>> = {
  [Open.StepBack]: { title: "Step-Back", how: ["Flick down on the right to hop back, then shoot", "Press C to hop back, then shoot"], lesson: "stepback" },
  [Open.AlleyOop]: { title: "Alley-Oop", how: ["Pass turns gold? Tap it, then tap as the ball gets there", "Pass turns gold? Press Shift, then Space as the ball gets there"], lesson: "alleyoop" },
  [Open.Fire]: { title: "On Fire", how: "Three baskets in a row: shots get easier until you miss", lesson: "fire" },
  [Open.Spin]: { title: "Spin Move", how: ["Flick up on the run to spin past them", "Press V on the run to spin past them"], lesson: "spin" },
  [Open.Round]: { title: "360 Dunk", how: ["Going up to dunk? Slide sideways to turn in the air", "Going up to dunk? Press Q or E to turn in the air"], lesson: "round" },
  [Open.Euro]: { title: "Euro Step", how: ["Laying it up? Slide sideways to go round them", "Laying it up? Press Q or E to go round them"], lesson: "euro" },
  [Open.Fade]: { title: "Fadeaway", how: ["Pull the stick back as you shoot, out of their reach", "Hold S as you shoot, out of their reach"], lesson: "fade" },
};

export const NEW_MOVES: readonly NewMove[] = OPENS_AFTER.map(([bit, after]) => {
  const said = SAID[bit];
  if (!said) throw new Error(`Nothing is said of move ${bit}`);
  return { bit, after, ...said };
});

/** The one that comes next, and how many more matches it takes. Nothing once they are all open. */
export function nextMove(played: number): { move: NewMove; left: number } | null {
  const move = NEW_MOVES.find((m) => m.after > played);
  return move ? { move, left: move.after - played } : null;
}

/** The one that opened with exactly this many matches, if one did. */
export function openedAt(played: number): NewMove | null {
  return NEW_MOVES.find((m) => m.after === played) ?? null;
}
