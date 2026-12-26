// The scorer close by. After a big basket by the person's own team there are three seconds in which
// everybody walks back and nobody can play. For a little of that the camera is in front of whoever
// scored it, near enough to see what it means to them, and it is back over the court before the ball is.
//
// No Three.js in here: this says who and when. The director (director.ts) says from where.
import { SIM_HZ } from "../sim/constants";
import { dunks, type Kind } from "../sim/finish";
import { Act, MatchPhase, type MatchState, Play } from "../sim/match/state";
import { onFire } from "../sim/match/tricks";
import { HOT_STREAK } from "../sim/shot";

/** Steps it holds the picture, and the least it is worth going for. */
const HOLD = 186;
const LEAST = 84;
/** It is back over the court this many steps before the ball is in play. */
const SPARE = 100;
/** Steps from the end of one to the next: a thing seen after every basket is soon seen after none. */
const GAP = 14 * SIM_HZ;
/** Steps until it is tried again when there was no good view of them. */
const AGAIN = 10;
/** Steps after which a basket is old news: the one that ended a half is not cheered at the start of the next. */
const OLD = 330;
/** A thumb that comes down this soon was still busy with the play, and does not end it. */
const SEEN = 36;
/** The last seconds of a match are not broken into. */
const LATE = 15 * SIM_HZ;

/** A basket worth making the most of: a dunk, a three, or the one that sets `team` on fire. */
export function isBig(s: MatchState, team: number, points: number, kind: Kind): boolean {
  return points > 1 && (points === 3 || dunks(kind) || (s.run[team] === HOT_STREAK && onFire(s, team)));
}

export class Star {
  /** The player it is on, or -1. */
  who = -1;
  /** The step it began, the one it ends, and the basket it was last asked about. */
  private since = 0;
  private until = 0;
  private now = 0;
  private asked = -1;
  private from = 0;
  private last = -GAP;

  /** A new match. */
  reset(): void {
    this.who = this.asked = -1;
    this.from = 0;
    this.last = -GAP;
  }

  /** The picture has been taken from it: a replay, or another page. */
  drop(): void {
    this.who = -1;
  }

  /** There is somebody in the way wherever one looks from. In a moment there may not be. */
  wait(): void {
    this.drop();
    this.asked = -1;
    this.from = this.now + AGAIN;
  }

  /** Somebody would rather play. */
  skip(): void {
    if (this.who >= 0 && this.now - this.since >= SEEN) this.until = Math.min(this.until, this.now);
  }

  /** Call for every picture. `me` is the person's team, and `may` is whether nothing else is to have the picture. */
  update(s: MatchState, me: number, may: boolean): void {
    // It is earlier than it was: another match.
    if (s.tick < this.now) this.reset();
    this.now = s.tick;
    if (this.who >= 0) {
      if (may && s.phase === MatchPhase.Reset && s.tick < this.until) return;
      this.who = -1;
      this.last = s.tick;
      return;
    }
    if (!may || s.phase !== MatchPhase.Reset || this.asked === s.last.tick || s.tick < this.from) return;
    const p = s.players[s.last.by];
    // Whoever hangs from the ring comes down first.
    if (p?.act === Act.Shoot) return;
    this.asked = s.last.tick;
    if (s.tick - s.last.tick > OLD) return;
    const { last } = s;
    if (!p || last.kind !== Play.Make || last.team !== me || !isBig(s, me, last.points, p.kind) || s.tick - this.last < GAP) return;
    if (s.half === 3 || (s.half === 2 && s.clock <= LATE)) return;
    const room = s.phaseT - SPARE;
    if (room < LEAST) return;
    this.who = s.last.by;
    this.since = s.tick;
    this.until = s.tick + Math.min(HOLD, room);
  }
}
