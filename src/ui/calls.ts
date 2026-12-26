// What the match calls out: a basket, a steal, a whistle and what it was for. Everything is
// called on the side of the screen it belongs to, under that team on the scoreboard: a basket on
// the side that scored it, a whistle on the side that gets the ball. Where a call is says whose it
// is, so the words only have to say what happened.
import { CameFrom } from "../goals/cameFrom";
import { isBig } from "../render/star";
import { dunks, Kind } from "../sim/finish";
import { EventType, type SimEvent } from "../sim/events";
import { MatchPhase, type MatchState, Stop } from "../sim/match/state";
import { onFire, Trick } from "../sim/match/tricks";
import { FREE_FOULS } from "../sim/match/tuning";
import { HOT_STREAK } from "../sim/shot";
import { CALLS } from "./labels";

/** The person's own side is on the left, as it is on the scoreboard. */
export const Side = { Mine: 0, Theirs: 1, Both: 2 } as const;
export type Side = (typeof Side)[keyof typeof Side];

export interface Call {
  side: Side;
  /** What it was worth, or 0 when it was not a basket. */
  points: number;
  /** What happened, or "" when the points say it all. */
  word: string;
  /** A line under it, or "". */
  note: string;
  /** Kept up for longer: a whistle that has to be read. */
  long: boolean;
  /** It has the picture to itself: a dunk, a three or a basket on the buzzer by the person's own side. */
  big: boolean;
}

/** How long a call has to itself, in milliseconds. A basket on the buzzer is seen before the half is over, and a dunk through a foul before the whistle. */
export const itsMoment = (c: Call): number => (c.points > 1 ? (c.big ? 1450 : 900) : 0);

/** What is said of whoever scored last, when the camera goes to see them: what they have made in this match, and how the last one was. */
export interface Credit {
  slot: number;
  points: number;
  baskets: number;
  note: string;
}

const COUNT = ["", "one", "two", "three"];

/** What a basket is called by the move it came from, and what is said under it when it has a name already. */
const MOVES: Readonly<Partial<Record<number, readonly [word: string, note: string]>>> = {
  [Trick.Lob]: [CALLS.lob, ""],
  [Trick.Round]: [CALLS.round, ""],
  [Trick.Euro]: [CALLS.euro, ""],
  [Trick.Fade]: [CALLS.fade, "On a fadeaway"],
  [Trick.Back]: [CALLS.back, "Off a step-back"],
  [Trick.Spin]: ["", "Off a spin"],
};

export class Caller {
  /** The last call was of a foul that had been whistled already, while the shot it was on was still in the air. */
  again = false;
  private me = 0;
  private them = "";
  /** A whistle has gone for a foul on a shot, and what it is worth waits for the shot to come down. */
  private waiting = false;
  private readonly from = new CameFrom();
  readonly credit: Credit = { slot: -1, points: 0, baskets: 0, note: "" };
  /** By player: points, and baskets that were not free throws. */
  private readonly points: number[] = [];
  private readonly baskets: number[] = [];

  /** Which team the person plays for, and what the other side is called. */
  sides(me: number, them: string): void {
    this.me = me;
    this.them = them;
  }

  /** A new match. */
  reset(): void {
    this.waiting = this.again = false;
    this.from.reset();
    this.points.length = this.baskets.length = 0;
    this.credit.slot = -1;
  }

  /** What to say about something that has just happened, or null for nothing. */
  call(e: SimEvent, s: MatchState): Call | null {
    this.again = false;
    switch (e.type) {
      case EventType.Score:
        return this.count(e, this.basket(e, s));
      case EventType.Steal:
        return this.said(s.last.team, CALLS.steal, "", false);
      case EventType.Block:
        return this.said(s.last.team, CALLS.block, "", false);
      case EventType.Trick:
        this.from.onEvent(e, s);
        return null;
      case EventType.Shake:
        return this.said(s.players[e.by]?.team ?? 0, CALLS.ankles, "", false);
      case EventType.Foul: {
        if (e.strength < 0) {
          this.waiting = true;
          return this.said(1 - (s.players[s.foulBy]?.team ?? 0), CALLS.foul, "On the shot", true);
        }
        this.again = this.waiting;
        this.waiting = false;
        const free = FREE_FOULS - (s.fouls[1 - s.last.team] ?? 0);
        return this.said(s.last.team, CALLS.foul, this.owed(s.last.team, e.strength, free), true);
      }
      case EventType.BallReady:
        if (s.phase !== MatchPhase.FreeThrow) return null;
        return this.said(s.offence, CALLS.freeThrow, s.ftOf > 1 ? `${s.ftOf - s.ftLeft + 1} of ${s.ftOf}` : "", false);
      case EventType.Whistle:
        return this.said(s.offence, e.strength === Stop.ShotClock ? CALLS.shotClock : CALLS.out, this.ball(s.offence), false);
      case EventType.Buzzer:
        if (s.phase === MatchPhase.Break) return { side: Side.Both, points: 0, word: CALLS.half, note: "", long: true, big: false };
        if (s.half === 3) return { side: Side.Both, points: 0, word: CALLS.level, note: "Next basket wins", long: true, big: false };
        return null;
      default:
        return null;
    }
  }

  private basket(e: SimEvent, s: MatchState): Call {
    const points = e.strength;
    // One against the clock: it was in the air when the half ran out. The last half of all has no clock.
    const beat = points > 1 && s.half <= 2 && s.clock === 0;
    const { team } = s.last;
    const side = this.side(team);
    const kind = s.players[e.by]?.kind ?? Kind.Jumper;
    const [name, off] = this.move(e.by, s);
    let word = points === 3 ? CALLS.three : points < 2 ? "" : dunks(kind) ? CALLS.dunk : kind === Kind.Layup ? CALLS.layup : "";
    let note = "";
    if (points === 3 || name === "") note = points > 1 ? off : "";
    else if (points > 1) word = name;
    if (beat && word === "") word = CALLS.counts;
    const big = side === Side.Mine && (beat || isBig(s, team, points, kind));
    if (points > 1 && s.run[team] === HOT_STREAK && onFire(s, team)) return { side, points, word: CALLS.fire, note: "Three baskets in a row", long: true, big };
    return { side, points, word, note: beat ? "On the buzzer" : note, long: beat, big };
  }

  /** Puts a basket down to whoever scored it. */
  private count(e: SimEvent, call: Call): Call {
    const { credit, points, baskets } = this;
    credit.slot = e.by;
    credit.points = points[e.by] = (points[e.by] ?? 0) + call.points;
    credit.baskets = baskets[e.by] = (baskets[e.by] ?? 0) + (call.points > 1 ? 1 : 0);
    credit.note = call.note;
    return call;
  }

  /** What `by` did just before, as the name of a basket and as a line under it. */
  private move(by: number, s: MatchState): readonly [string, string] {
    return MOVES[this.from.of(by, s)] ?? ["", ""];
  }

  private side(team: number): Side {
    return team === this.me ? Side.Mine : Side.Theirs;
  }

  private said(team: number, word: string, note: string, long: boolean): Call {
    return { side: this.side(team), points: 0, word, note, long, big: false };
  }

  private ball(team: number): string {
    return team === this.me ? "Your ball" : `${this.them}'s ball`;
  }

  /** What a foul gives `team`: the ball, or `shots` free throws. One is only ever given after a basket. */
  private owed(team: number, shots: number, free: number): string {
    const own = team === this.me;
    if (shots === 1) return own ? "Basket counts. You shoot one" : `Basket counts. ${this.them} shoots one`;
    if (shots > 1) return own ? `You shoot ${COUNT[shots]}` : `${this.them} shoots ${COUNT[shots]}`;
    // The last one a team can give for nothing: say so, to both.
    return free === 0 ? `${this.ball(team)}. Next foul is two shots` : this.ball(team);
  }
}
