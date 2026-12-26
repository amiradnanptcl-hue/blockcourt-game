// What has gone by in a scene of the Demo, kept as it goes, so that it can be run backwards to where it
// began: whoever has seen a move done sees everybody go back to their places, and has a go at the same thing.
import type { Match } from "../sim/match/match";
import type { MatchState } from "../sim/match/state";

/** The most pictures that are kept, and the steps between two of them to begin with. */
export const KEPT = 128;
const EVERY = 4;

export class Reel {
  /** How many pictures there are, the first of them of the scene as it began. */
  kept = 0;
  /** How many steps have gone by since then. */
  steps = 0;
  private readonly saves: MatchState[] = [];
  private every = EVERY;

  /** All the room it will ever need, taken at once: nothing is made while the game runs. */
  constructor(private readonly match: Match) {
    for (let i = 0; i < KEPT; i++) this.saves.push(match.snapshot());
  }

  /** The scene is set: this is what everything goes back to. */
  begin(): void {
    this.kept = this.steps = 0;
    this.every = EVERY;
    this.save();
  }

  /** Call after every step of the match. */
  keep(): void {
    this.steps++;
    if (this.steps % this.every !== 0) return;
    if (this.kept === KEPT) this.thin();
    if (this.steps % this.every === 0) this.save();
  }

  /** Puts the match where it was: 0 is where the scene began, and 1 the last there is of it. */
  show(share: number): void {
    const save = this.saves[Math.round(Math.min(1, Math.max(0, share)) * (this.kept - 1))];
    if (save) this.match.restore(save);
  }

  private save(): void {
    const into = this.saves[this.kept];
    if (!into) return;
    this.match.save(into);
    this.kept++;
  }

  /** It is full: every second picture goes, and from here on there are half as many. */
  private thin(): void {
    const { saves } = this;
    for (let i = 1; 2 * i < KEPT; i++) {
      const from = saves[2 * i];
      const to = saves[i];
      if (!from || !to) continue;
      // They change places, and none is lost.
      saves[i] = from;
      saves[2 * i] = to;
    }
    this.kept = KEPT / 2;
    this.every *= 2;
  }
}
