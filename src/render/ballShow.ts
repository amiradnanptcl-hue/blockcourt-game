// What the page where a ball is picked shows: the ball itself, over the middle of the court, as large
// as the page has room for, with the rest of the person's team behind it. One that has been put on goes
// off round them and comes back, so that the trail it leaves is seen. It is drawn from the state of a
// match, as everything is, but no match is played with it (faceOff.ts does the same for the captains).
import { demoRules } from "../levels/fiveASide";
import type { Clubs } from "../levels/matchUp";
import { SIM_HZ } from "../sim/constants";
import { createEvents, emit, EventType } from "../sim/events";
import { BallMode, createMatch, MatchPhase } from "../sim/match/state";
import { Grade } from "../sim/shot";
import { captains } from "./people";

/** How high it hangs, in metres. */
export const HANGS = 1.5;
/** From how far round it is looked at, in radians from straight down the court: a basket behind the ball is one thing too many, and this way there is the most to see behind it on every court. */
export const SEEN_FROM = -0.35;
const SIN = Math.sin(SEEN_FROM);
const COS = Math.cos(SEEN_FROM);
/** It floats: up and down by so much, once in so many seconds. */
const FLOATS = { by: 0.016, every: 4.2 };
/** Which way it turns, and how fast, in radians a second: at rest, and as another is shown in its place, which wears off by this share with each step. */
const AXIS = [0.2, 0.97, 0.12] as const;
const SLOW = 0.62;
const SPUN = 13;
const WEARS_OFF = 0.974;
/** Its way round: so far out to either side, so far back, so much up on the way out and down on the way in, in so many seconds. */
const ROUND = { out: 0.62, back: 2.2, up: 0.3, time: 1.24 };
/** Where the others stand: metres to the right of it and behind it. The first two look out from under it, one on either side. */
const BEHIND: readonly (readonly [out: number, back: number])[] = [
  [-0.6, 4.6],
  [0.6, 4.7],
  [-1.6, 5.6],
  [1.66, 5.8],
];
/** They are turned in to it, by so many radians for every metre they are out. */
const INWARDS = 0.12;
/** The other side, and the captain whose ball it is, are behind the camera. */
const AWAY = 9;
/** Ends whatever pose somebody was struck by before. */
const LONG_AGO = 600;

const smoother = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

export class BallShow {
  readonly state;
  /** It sets off, and it is back, for whoever draws its trail. To be emptied by them. */
  readonly events = createEvents();
  /** Steps into its way round, or -1 while it hangs there. */
  private ticks = -1;
  private spun = 0;
  private still = false;
  /** Whose ball it is: his own side leaves this trail. */
  private by = 0;

  constructor(private readonly size: number) {
    this.state = createMatch(1, demoRules(size));
  }

  /** On its way round. */
  get out(): boolean {
    return this.ticks >= 0;
  }

  /** From the beginning. `still`: for somebody who has asked for less motion it only turns. */
  bring(clubs: Clubs, still = false): void {
    const { state: s, size } = this;
    this.still = still;
    this.ticks = -1;
    this.spun = 0;
    this.events.count = 0;
    this.by = captains(clubs, size)[0];
    // One on one there are two men, and three a side six: whoever there is stands behind it.
    const own = Array.from({ length: size }, (_, i) => i).filter((i) => i !== this.by || size === 1);
    let n = 0;
    for (let i = 0; i < size * 2; i++) {
      const [out, back] = (own.includes(i) && BEHIND[n++]) || [0, 0];
      if (back > 0) this.place(i, out, back, SEEN_FROM - out * INWARDS);
      else this.place(i, (i - size) * 1.1, -AWAY, SEEN_FROM + Math.PI);
    }
    s.tick = LONG_AGO;
    s.phase = MatchPhase.Dead;
    s.half = 1;
    s.winner = -1;
    s.holder = s.shooter = -1;
    s.last.kind = 0;
    s.last.by = -1;
    s.last.tick = 0;
    s.ballMode = BallMode.Loose;
    const b = s.ball;
    b.x = b.px = 0;
    b.y = b.py = HANGS;
    b.z = b.pz = 0;
    b.vx = b.vy = b.vz = 0;
    this.spin();
  }

  /** `out` and `back` as they are seen: metres to the right of the ball, and behind it. */
  private place(i: number, out: number, back: number, turn: number): void {
    const p = this.state.players[i];
    if (!p) return;
    p.x = p.px = out * COS - back * SIN;
    p.z = p.pz = -out * SIN - back * COS;
    p.vx = p.vz = 0;
    p.fx = Math.sin(turn);
    p.fz = Math.cos(turn);
    p.cross = 0;
  }

  /** Another is shown in its place: it spins as it changes. */
  turn(): void {
    if (!this.still) this.spun = SPUN;
  }

  /** It has been put on: off it goes, once round. */
  send(): void {
    if (this.still || this.out) return;
    this.ticks = 0;
    this.state.ballMode = BallMode.Shot;
    const { ball } = this.state;
    emit(this.events, EventType.Release, ball.x, ball.y, ball.z, Grade.Perfect, this.by);
  }

  private spin(): void {
    const { ball } = this.state;
    const fast = SLOW + this.spun;
    ball.wx = AXIS[0] * fast;
    ball.wy = AXIS[1] * fast;
    ball.wz = AXIS[2] * fast;
  }

  /** Runs it on by one step of a match. */
  step(): void {
    const { state: s } = this;
    const b = s.ball;
    s.tick++;
    b.px = b.x;
    b.py = b.y;
    b.pz = b.z;
    this.spun = this.spun < 0.01 ? 0 : this.spun * WEARS_OFF;
    this.spin();
    b.x = b.z = 0;
    b.y = HANGS + (this.still ? 0 : FLOATS.by * Math.sin(((s.tick - LONG_AGO) * 2 * Math.PI) / (FLOATS.every * SIM_HZ)));
    if (!this.out) return;
    this.ticks++;
    const t = this.ticks / (ROUND.time * SIM_HZ);
    if (t < 1) {
      const turn = 2 * Math.PI * smoother(t);
      const out = -ROUND.out * Math.sin(turn);
      const back = (ROUND.back * (1 - Math.cos(turn))) / 2;
      b.x = out * COS - back * SIN;
      b.y += ROUND.up * Math.sin(turn);
      b.z = -out * SIN - back * COS;
      return;
    }
    this.ticks = -1;
    s.ballMode = BallMode.Loose;
    emit(this.events, EventType.Catch, b.x, b.y, b.z, 0, this.by);
  }
}
