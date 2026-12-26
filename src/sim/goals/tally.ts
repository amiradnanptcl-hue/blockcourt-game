// Counts a match towards its two goals. What the page after the match counts as well is read from the
// same place, so the two never disagree. The rest is told from what happens. Nothing here is asked by
// the match, which does not know that there are goals.
import { EventType, type SimEvent } from "../events";
import { dunks, Kind } from "../finish";
import type { MatchState, TeamStats } from "../match/state";
import { Trick } from "../match/tricks";
import { HOT_STREAK } from "../shot";
import { CameFrom } from "./cameFrom";
import type { Goal, GoalId } from "./goals";

/** Of these the match keeps count itself. */
const STATS: Readonly<Partial<Record<GoalId, keyof TeamStats>>> = { steal: "steals", block: "blocks", rebound: "rebounds", pass: "passes", gold: "perfects" };
const TRICKS: Readonly<Partial<Record<GoalId, Trick>>> = { back: Trick.Back, lob: Trick.Lob, spin: Trick.Spin, round: Trick.Round, euro: Trick.Euro, fade: Trick.Fade };
const BASKETS: readonly GoalId[] = ["basket", "dunk", "three", "layup", "assist", "fire"];

/** A basket comes off a pass if whoever caught it has scored within so many steps. */
const OFF_IT = 600;

export interface Row {
  readonly goal: Goal;
  /** How often it has been done, up to as often as it takes. */
  have: number;
  done: boolean;
}

export class Tally {
  readonly rows: readonly [Row, Row];
  private readonly from = new CameFrom();
  private caughtBy = -1;
  private caughtAt = 0;

  constructor(
    goals: readonly [Goal, Goal],
    /** The team the person plays for. */
    private readonly me = 0,
  ) {
    this.rows = [
      { goal: goals[0], have: 0, done: false },
      { goal: goals[1], have: 0, done: false },
    ];
  }

  /** Whether there is a way to count this goal. */
  static counts(id: GoalId): boolean {
    return STATS[id] !== undefined || TRICKS[id] !== undefined || BASKETS.includes(id);
  }

  /** How many of the two are done. */
  get won(): number {
    return this.rows.filter((r) => r.done).length;
  }

  /** Something has happened. Says which of the goals that has brought further: 1 for the first, 2 for the second, 3 for both. */
  onEvent(e: SimEvent, s: MatchState): number {
    this.from.onEvent(e, s);
    if (e.type === EventType.Catch) {
      this.caughtBy = e.by;
      this.caughtAt = s.tick;
    }
    if (e.type !== EventType.Score || s.last.team !== this.me || e.strength < 2) return 0;
    let moved = 0;
    for (const [k, row] of this.rows.entries()) if (this.scored(row.goal.id, e, s) && this.set(row, row.have + 1)) moved |= 1 << k;
    return moved;
  }

  /** Looks at what the match has counted by now, and says the same. */
  look(s: MatchState): number {
    const stats = s.stats[this.me];
    if (!stats) return 0;
    let moved = 0;
    for (let k = 0; k < 2; k++) {
      const row = this.rows[k as 0 | 1];
      const stat = STATS[row.goal.id];
      if (stat && this.set(row, stats[stat])) moved |= 1 << k;
    }
    return moved;
  }

  /** Whether the basket just scored is one that this goal asks for. */
  private scored(id: GoalId, e: SimEvent, s: MatchState): boolean {
    const kind = s.players[e.by]?.kind ?? Kind.Jumper;
    switch (id) {
      case "basket":
        return true;
      case "dunk":
        return dunks(kind);
      case "layup":
        return kind === Kind.Layup;
      case "three":
        return e.strength === 3;
      case "fire":
        return (s.run[this.me] ?? 0) >= HOT_STREAK;
      case "assist":
        return e.by === this.caughtBy && s.tick - this.caughtAt < OFF_IT;
      default: {
        const trick = TRICKS[id];
        return trick !== undefined && this.from.of(e.by, s) === trick;
      }
    }
  }

  private set(row: Row, have: number): boolean {
    const now = Math.min(have, row.goal.need);
    if (now <= row.have) return false;
    row.have = now;
    row.done = now === row.goal.need;
    return true;
  }
}
