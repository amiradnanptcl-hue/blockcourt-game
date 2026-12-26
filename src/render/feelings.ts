// What is on the players' faces. The athlete file knows four things a face can do (tools/art/heads/express.py):
// a shout, a smile, a let-down and a blink. `feeling` says how a player takes what is going on in the
// match, and a `Face` shows it: it comes and goes as a face does, breathes, shouts in words and blinks.
import { Vector4 } from "three";
import { SIM_HZ } from "../sim/constants";
import { dunks } from "../sim/finish";
import { Act, MatchPhase, type MatchState, Play } from "../sim/match/state";

export const Feel = { Calm: 0, Run: 1, Push: 2, Roar: 3, Glad: 4, Down: 5 } as const;
export type Feel = (typeof Feel)[keyof typeof Feel];

/** How long after a basket the scorer shouts, for how long, and when it is over for everybody. Seconds. */
const FROM = 0.16;
const ROARS = 2.1;
const OVER = 3.2;
/** Those who did not score it see it a moment later. */
const SEEN = 0.34;
/** From this fast, in m/s, they breathe through the mouth. */
const RUNS = 3;

/** How player `i` takes it all just now. `over` is for how many seconds the match has been over. */
export function feeling(s: MatchState, i: number, over: number): Feel {
  const p = s.players[i];
  if (!p) return Feel.Calm;
  if (s.phase === MatchPhase.Over) {
    if (over < 0.2 + 0.07 * (i % 5)) return Feel.Calm;
    if (p.team !== s.winner) return Feel.Down;
    // Shouting comes in waves, and not from all of them at once.
    return (over + i * 0.83) % 4.2 < (over < 4 ? 3.1 : 1.3) ? Feel.Roar : Feel.Glad;
  }
  if (s.phase !== MatchPhase.Live) {
    const since = (s.tick - s.last.tick) / SIM_HZ;
    const { kind, by, points } = s.last;
    const through = kind === Play.Foul && points === 1;
    if ((kind === Play.Make || through) && since < OVER) {
      const scorer = through ? s.ftShooter : by;
      if (i === scorer) {
        if (since < FROM) return Feel.Calm;
        const big = through || points === 3 || dunks(p.kind);
        return big && since < ROARS ? Feel.Roar : Feel.Glad;
      }
      if (since > SEEN + 0.05 * (i % 5)) return p.team === s.players[scorer]?.team ? Feel.Glad : Feel.Down;
    } else if (kind === Play.Foul && i === by && since > FROM && since < OVER) return Feel.Down;
  } else if (p.act === Act.Jump || (p.act === Act.Shoot && dunks(p.kind))) return Feel.Push;
  else if (p.act === Act.Stun) return Feel.Down;
  return p.vx * p.vx + p.vz * p.vz > RUNS * RUNS ? Feel.Run : Feel.Calm;
}

/** How much of a shout, a smile and a let-down there is in each, in the order of `Feel`. */
const SHOWS: readonly (readonly [number, number, number])[] = [
  [0, 0, 0],
  [0.13, 0, 0],
  [0.46, 0.16, 0],
  [0.82, 0.5, 0],
  [0.12, 0.86, 0],
  [0, 0, 0.9],
];
/** How fast a face gets into each, and lets go of the one before, as a share of what is left a second. */
const INTO: readonly number[] = [4, 5, 14, 13, 8, 6];
/** A blink: down, shut and up again, in seconds, and the time from one to the next. */
const DOWN = 0.07;
const SHUT = 0.035;
const UP = 0.13;
const NEXT = 2.1;
const NEXT_MORE = 3.6;

/** A number from 0 to 1 that looks like any other, and is always the same for the same `n`. */
function odd(n: number): number {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

export class Face {
  /** How much of each it shows now, 0 to 1: a shout, a smile, a let-down and a blink. The shader reads it. */
  readonly shows = new Vector4(0, 0, 0, 0);
  private shout = 0;
  private smile = 0;
  private sorry = 0;
  private time: number;
  private wink: number;
  private blinks = 0;

  /** `who` is the player's number in the match: no two of them breathe or blink together. */
  constructor(private readonly who: number) {
    this.time = who * 1.93;
    this.wink = 0.4 + 3.2 * odd(who + 0.5);
  }

  reset(): void {
    this.shout = this.smile = this.sorry = 0;
    this.shows.set(0, 0, 0, 0);
  }

  /** `speed` is how fast they run, in m/s. */
  update(feel: Feel, speed: number, dt: number): void {
    this.time += dt;
    const t = this.time;
    const [shout, smile, sorry] = SHOWS[feel] as readonly [number, number, number];
    const e = 1 - Math.exp(-(INTO[feel] as number) * dt);
    this.shout += (shout - this.shout) * e;
    this.smile += (smile - this.smile) * e;
    this.sorry += (sorry - this.sorry) * e;
    let open = this.shout;
    // They shout in words, and pant as they run.
    if (feel === Feel.Roar) open *= 0.76 + 0.24 * Math.sin(t * 11.3) * Math.sin(t * 4.1 + this.who);
    else if (feel === Feel.Run) open *= (0.55 + 0.45 * Math.sin(t * 7.5)) * Math.min(1.25, speed / 5);

    this.wink -= dt;
    let lid = 0;
    if (this.wink < 0) {
      const into = -this.wink;
      if (into < DOWN) lid = into / DOWN;
      else if (into < DOWN + SHUT) lid = 1;
      else if (into < DOWN + SHUT + UP) lid = 1 - (into - DOWN - SHUT) / UP;
      else {
        this.blinks++;
        this.wink = NEXT + NEXT_MORE * odd(this.who * 17 + this.blinks);
      }
    }
    lid = lid * lid * (3 - 2 * lid);
    // A shout and a smile narrow the eyes themselves.
    this.shows.set(open, this.smile, this.sorry, lid * Math.max(0, 1 - 0.5 * open - 0.35 * this.smile));
  }
}
