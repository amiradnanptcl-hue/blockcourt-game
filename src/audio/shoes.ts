// What shoes say. A hard stop or a cut squeaks, a leap ends in a thud, and the player being followed
// is heard stride by stride. It is all worked out from how the players move: the simulation says nothing
// about shoes, because nothing in the match turns on them.
import { dunks } from "../sim/finish";
import { Act, type Athlete } from "../sim/match/state";
import { feetHeight } from "../sim/match/step";

/** As much of a player as their shoes know. */
export type Runner = Pick<Athlete, "vx" | "vz" | "act" | "t" | "kind">;

/** What hears about it. `who` is the player's place in the list. */
export interface Tread {
  squeak(who: number, level: number): void;
  step(who: number, level: number): void;
  land(who: number, level: number): void;
}

/** How long a shoe remembers the way it was going, in seconds. */
const MEMORY = 0.11;
/** The change of speed, in m/s, that makes it slip. */
const SLIP = 1.9;
/** How loud a slip is goes by the speed gone into it, or out of it: least at the first, most at the second. */
const EASY = 2;
const FAST = 5.2;
/** The least time between two squeaks by one player, and between any two. */
const AGAIN = 0.75;
const APART = 0.14;
/** Not every slip can be heard. */
const HEARD = 0.7;
/** Metres in a stride when running. */
const STRIDE = 1.25;
const WALKING = 1.2;
/** Off the floor by this much, in metres. */
const OFF = 0.12;

interface Shoe {
  vx: number;
  vz: number;
  rest: number;
  gone: number;
  up: boolean;
  dunked: boolean;
}

export class Shoes {
  private readonly all: Shoe[] = [];
  private since = 1;

  constructor(private readonly random: () => number) {}

  /** `followed` is the player whose strides are heard, or -1. */
  update(dt: number, players: readonly Runner[], followed: number, tread: Tread): void {
    this.since += dt;
    const keep = Math.exp(-dt / MEMORY);
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (!p) continue;
      const shoe = (this.all[i] ??= { vx: p.vx, vz: p.vz, rest: 0, gone: 0, up: false, dunked: false });
      shoe.rest -= dt;
      shoe.vx = p.vx + (shoe.vx - p.vx) * keep;
      shoe.vz = p.vz + (shoe.vz - p.vz) * keep;

      const height = feetHeight(p);
      if (height > OFF) {
        shoe.up = true;
        shoe.dunked = p.act === Act.Shoot && dunks(p.kind);
      } else if (shoe.up && height < 0.01) {
        shoe.up = false;
        shoe.rest = AGAIN;
        tread.land(i, shoe.dunked ? 1 : 0.5);
      }
      if (shoe.up) continue;

      const slip = Math.hypot(p.vx - shoe.vx, p.vz - shoe.vz);
      if (slip > SLIP && shoe.rest <= 0 && this.since > APART) {
        shoe.rest = AGAIN;
        if (this.random() < HEARD) {
          this.since = 0;
          const speed = Math.max(Math.hypot(shoe.vx, shoe.vz), Math.hypot(p.vx, p.vz));
          tread.squeak(i, 0.35 + 0.65 * Math.min(1, Math.max(0, (speed - EASY) / (FAST - EASY))));
        }
      }
      if (i !== followed) continue;
      const speed = Math.hypot(p.vx, p.vz);
      shoe.gone += speed * dt;
      if (shoe.gone < STRIDE * Math.min(1, 0.45 + 0.12 * speed)) continue;
      shoe.gone = 0;
      if (speed > WALKING) tread.step(i, Math.min(1, speed / 5));
    }
  }
}
