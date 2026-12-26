// The move a basket came from: the last one anybody made, if it was the scorer's and not long before.
import { EventType, type SimEvent } from "../events";
import type { MatchState } from "../match/state";
import { Trick } from "../match/tricks";

/** Steps after which a move no longer has anything to do with the basket that follows it. */
const FROM_IT = 420;

export class CameFrom {
  private trick: Trick = Trick.None;
  private by = -1;
  private at = 0;

  reset(): void {
    this.trick = Trick.None;
    this.by = -1;
  }

  /** To be told of everything that happens. */
  onEvent(e: SimEvent, s: MatchState): void {
    if (e.type !== EventType.Trick) return;
    this.trick = e.strength as Trick;
    this.by = e.by;
    this.at = s.tick;
  }

  /** What `by` has scored from just now, or none. */
  of(by: number, s: MatchState): Trick {
    return by === this.by && s.tick - this.at < FROM_IT ? this.trick : Trick.None;
  }
}
