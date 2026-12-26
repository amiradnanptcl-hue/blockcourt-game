// A scripted stand-in for a person, for balance tests. It plays the way a thumb would: it
// walks to a spot and shoots with a release that is off by a spread of its own, and it
// defends by staying between the ball and its basket, hands up and a jump when the shot
// goes up. Its own timing errors come from a little generator of its own, seeded per match,
// so every run is the same.
import { dunks, Kind } from "../../src/sim/finish";
import { packCommand } from "../../src/sim/match/command";
import { HOOP_Z } from "../../src/sim/match/court";
import { kindFor } from "../../src/sim/match/finishing";
import type { MatchRules } from "../../src/sim/match/rules";
import { Act, BallMode, MatchPhase, type MatchState } from "../../src/sim/match/state";
import { Court } from "./harness";
import { Eyes, jumpStep, letGoStep } from "./timing";

export interface Person {
  /** How far off its releases are, in steps, as a standard deviation. Three is sharp, ten is casual. */
  spread: number;
  /** Whether it taps for steals whenever it is close, with no thought for the bounce. */
  blindTaps: boolean;
  /** Whether it runs at the basket every time, and never settles for a jump shot. */
  drives?: boolean;
  /** Steps its defence runs behind the play, as in ./teamPerson.ts. */
  late?: number;
  /** Whether it leaves the stick alone when the other side has the ball. */
  idle?: boolean;
}

export interface Played {
  s: MatchState;
  /** How many times the person reached for a steal. */
  reaches: number;
}

/** Plays one whole match as slot 0 against the computer in slot 1. */
export function playAsPerson(rules: MatchRules, seed: number, person: Person): Played {
  const c = new Court(rules, seed);
  const s = c.s;
  let r = (seed * 2654435761) >>> 0;
  const rnd = () => (r = (Math.imul(r, 1664525) + 1013904223) >>> 0) / 4294967296;
  const bell = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.732;
  let held = false;
  let releaseAt = 0;
  let lane = 1;
  let tapOff = -1;
  let nextTap = 0;
  let wasClose = false;
  let jumpAt = -1;
  let lastOffence = -1;
  let reaches = 0;
  let steps = 0;
  const eyes = new Eyes(person.late ?? 0);

  while (s.phase !== MatchPhase.Over && steps++ < 120 * 400) {
    const me = c.player(0);
    const foe = c.player(1);
    let mx = 0;
    let mz = 0;
    let swipe = 0;
    const go = (tx: number, tz: number, slowAt: number) => {
      const dx = tx - me.x;
      const dz = tz - me.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.1) return;
      const k = (Math.min(1, d / slowAt) * 7) / d;
      mx = Math.round(dx * k);
      mz = Math.round(dz * k);
    };

    if (s.phase !== MatchPhase.Live) {
      held = false;
      jumpAt = tapOff = -1;
    } else if (s.ballMode === BallMode.Held && s.holder === 0) {
      if (lastOffence !== 0) {
        lastOffence = 0;
        lane = rnd() < 0.5 ? -1 : 1;
      }
      if (me.act === Act.Shoot) {
        if (held && me.t >= releaseAt) held = false;
      } else {
        const tx = lane * 2.6;
        const tz = -HOOP_Z + 4.8;
        const toSpot = Math.hypot(tx - me.x, tz - me.z);
        const toFoe = Math.hypot(foe.x - me.x, foe.z - me.z);
        const toHoop = Math.hypot(me.x, me.z + HOOP_Z);
        const kind = kindFor(s, 0);
        if (person.drives) {
          if (dunks(kind) || (kind === Kind.Layup && toHoop < 3) || s.shotClock < 200) {
            held = true;
            releaseAt = letGoStep(s, 0, bell() * person.spread);
          } else {
            // Straight at the ring, round whoever is there, with a change of hands when they are close.
            const near = toFoe < 1.9 && foe.z < me.z + 0.3;
            go(near ? me.x + lane * 2 : 0, near ? me.z - 1.6 : -HOOP_Z, 0.3);
            if (near && toFoe < 1.5 && me.crossCool === 0 && rnd() < 0.05) {
              swipe = foe.x > me.x ? -1 : 1;
              lane = swipe;
            }
          }
        } else if (toSpot < 0.7 || (toHoop < 6 && toFoe > 1.7) || s.shotClock < 264) {
          held = true;
          releaseAt = letGoStep(s, 0, bell() * person.spread);
        } else {
          go(tx, tz, 0.3);
          if (toFoe < 1.2 && me.crossCool === 0 && rnd() < 0.02) {
            swipe = foe.x > me.x ? -1 : 1;
            lane = -lane;
          }
        }
      }
    } else if ((s.ballMode === BallMode.Held && s.holder === 1) || (s.ballMode === BallMode.Shot && s.shooter === 1)) {
      lastOffence = 1;
      const at = eyes.see(foe, 1);
      const vx = -at.x;
      const vz = HOOP_Z - at.z;
      const d = Math.hypot(vx, vz) || 1;
      if (!person.idle) go(at.x + vx / d, at.z + vz / d, 0.4);
      if (foe.act === Act.Shoot && s.ballMode === BallMode.Held) {
        if (jumpAt < 0) jumpAt = jumpStep(foe, bell() * person.spread);
        held = foe.t > 24 && foe.t < jumpAt;
      } else {
        jumpAt = -1;
        // A thumb that takes no notice of the bounce first comes down at any point of it.
        const close = Math.hypot(foe.x - me.x, foe.z - me.z) < 1.15;
        if (person.blindTaps && close && !wasClose) nextTap = Math.max(nextTap, s.tick + Math.floor(rnd() * 80));
        wasClose = close;
        if (tapOff >= 0) {
          if (s.tick >= tapOff) {
            held = false;
            tapOff = -1;
            nextTap = s.tick + 110 + Math.floor(rnd() * 80);
          }
        } else if (person.blindTaps && s.ballMode === BallMode.Held && s.tick >= nextTap && close) {
          held = true;
          tapOff = s.tick + 6;
          reaches++;
        } else held = false;
      }
    } else {
      held = false;
      jumpAt = tapOff = -1;
      go(s.ball.x, s.ball.z, 0.3);
    }
    c.cmd[0] = packCommand(mx, mz, held, swipe, 0);
    c.step();
  }
  return { s, reaches };
}
