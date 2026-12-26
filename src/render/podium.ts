// A championship is won, and its cup is handed over: the five who won it at the middle of the hall, and
// their captain holds it up in front of them. It is drawn from the state of a match, as everything is,
// but no match is played with it (faceOff.ts does the same for the two captains).
import { demoRules } from "../levels/fiveASide";
import type { Clubs } from "../levels/matchUp";
import { SIM_HZ } from "../sim/constants";
import { createEvents, emit, EventType } from "../sim/events";
import { BallMode, createMatch, MatchPhase, Play } from "../sim/match/state";
import { captains } from "./people";

/** Seconds he has it at his chest and looks at it, the first third of one under the band that covers the change of picture, and then as long as it takes to go up over his head. */
const HELD = 1.1;
const LIFT = 0.52;
/** The hall goes off before it is quite up. */
const OFF = 0.2;
/** Then he shakes it at them: so much of the way down again, so often, and less and less of it. */
const SHAKE = { share: 0.1, every: 0.62, keeps: 0.3, fades: 2.4 };
/** All of them face the camera, which is a little to one side, so that the far basket does not stand behind the cup. In radians. */
export const FACING = 0.17;
/** Where the others stand: metres out to either side of him, and behind him. In twos, the nearer two closer in. */
const ROUND: readonly (readonly [out: number, back: number])[] = [
  [-0.66, 0.52],
  [0.68, 0.46],
  [-1.04, 1.18],
  [1.02, 1.26],
];
/** They are turned in to him, by so many radians for every metre they are out. */
const INWARDS = 0.24;
/** The other team is behind the camera. */
const AWAY = 9.5;
/** What he looks at once it is up: the hall over the camera, metres up and off. */
const HALL = { y: 3.3, z: 7 };
/** Ends whatever pose somebody was struck by before. */
const LONG_AGO = 600;

const smoother = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
};

export class Podium {
  readonly state;
  /** The moment it goes up, for whoever lights the hall for it. To be emptied by them. */
  readonly events = createEvents();
  /** Who has the cup, by slot. The person's own team is always the first. */
  hero = 0;
  private ticks = 0;
  private still = false;

  constructor(private readonly size: number) {
    this.state = createMatch(1, demoRules(size));
  }

  /** From the beginning. `score` is how the final ended, own points first. `still`: for somebody who has asked for less motion it is up already. */
  bring(clubs: Clubs, score: readonly [number, number], still = false): void {
    const { state: s, size } = this;
    this.still = still;
    this.ticks = 0;
    this.events.count = 0;
    this.hero = captains(clubs, size)[0];
    let n = 0;
    for (let i = 0; i < size * 2; i++) {
      if (i === this.hero) this.place(i, 0, 0, FACING);
      else if (i < size) {
        const [out, back] = ROUND[n++] ?? [0, 2.4];
        const sin = Math.sin(FACING);
        const cos = Math.cos(FACING);
        this.place(i, out * cos - back * sin, -back * cos - out * sin, FACING - out * INWARDS);
      } else this.place(i, (i - size) * 1.1 - 2.2, AWAY, Math.PI);
    }
    s.tick = LONG_AGO;
    s.phase = MatchPhase.Dead;
    s.half = 2;
    s.clock = s.shotClock = 0;
    s.winner = -1;
    s.score[0] = score[0];
    s.score[1] = score[1];
    s.holder = s.shooter = -1;
    s.ballMode = BallMode.Dead;
    // The ball is not drawn. It is where he looks when he has nobody else to look at, and they look at him.
    const b = s.ball;
    b.x = b.px = 0;
    b.y = b.py = HALL.y;
    b.z = b.pz = HALL.z;
    s.last.kind = Play.Make;
    s.last.by = this.hero;
    s.last.team = 0;
    s.last.points = 2;
    s.last.tick = s.tick;
    if (still) this.won();
  }

  private place(i: number, x: number, z: number, turn: number): void {
    const p = this.state.players[i];
    if (!p) return;
    p.x = p.px = p.markX = x;
    p.z = p.pz = p.markZ = z;
    p.vx = p.vz = 0;
    p.fx = Math.sin(turn);
    p.fz = Math.cos(turn);
    p.cross = 0;
  }

  private won(): void {
    this.state.phase = MatchPhase.Over;
    this.state.winner = 0;
  }

  /** Runs it on by one step of a match. */
  step(): void {
    const { state: s } = this;
    s.tick++;
    this.ticks++;
    if (s.phase === MatchPhase.Over || this.ticks < (HELD + OFF) * SIM_HZ) return;
    this.won();
    emit(this.events, EventType.Over, 0, 0, 0, 0, this.hero);
  }

  /** How far up the cup is, `alpha` of the way from the last step to this one: at 0 it is at his chest, at 1 as high as he can hold it. */
  up(alpha: number): number {
    if (this.still) return 1;
    const t = (this.ticks - 1 + alpha) / SIM_HZ - HELD;
    const since = t - LIFT;
    const down = since > 0 ? (SHAKE.share / 2) * (1 - Math.cos((since * 2 * Math.PI) / SHAKE.every)) * (SHAKE.keeps + (1 - SHAKE.keeps) * Math.exp(-since / SHAKE.fades)) : 0;
    return smoother(t / LIFT) - down;
  }
}
