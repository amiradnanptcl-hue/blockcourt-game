// A scripted stand-in for a person in a team match, for balance tests. It plays the way two
// thumbs would: with the ball it shoots when it has room, gives it to a better-placed
// team-mate when it is covered, and otherwise dribbles to a spot. In defence it stays between
// the ball and the basket with whichever player it has been given, hands up and a jump when
// the shot goes up. Its timing errors come from a small generator of its own, seeded per match.
import { dunks, Kind } from "../../src/sim/finish";
import { packCommand, PASS } from "../../src/sim/match/command";
import { HOOP_Z } from "../../src/sim/match/court";
import { kindFor } from "../../src/sim/match/finishing";
import { nearestRival, pickReceiver, placed } from "../../src/sim/match/read";
import type { MatchRules } from "../../src/sim/match/rules";
import { Act, BallMode, MatchPhase, type MatchState, teamOf } from "../../src/sim/match/state";
import { LOB_IDEAL, Trick } from "../../src/sim/match/tricks";
import { FT_WAIT } from "../../src/sim/match/tuning";
import { Court } from "./harness";
import { Eyes, jumpStep, letGoStep } from "./timing";

export interface TeamPerson {
  /** How far off its releases are, in steps, as a standard deviation. Three is sharp, ten is casual. */
  spread: number;
  /** Whether it ever passes. One that does not plays one against five. */
  passes: boolean;
  /** Whether it runs at the basket every time, and never settles for a jump shot. */
  drives?: boolean;
  /** Steps its defence runs behind the play. A thumb is a quarter to half a second late, which is 30 to 60. None if left out. */
  late?: number;
  /** Whether it leaves the stick alone when the other side has the ball. */
  idle?: boolean;
}

/** Plays one whole match as the person on team 0. `onStep` is for a test that wants to watch. */
export function playInTeam(rules: MatchRules, seed: number, person: TeamPerson, onStep?: (c: Court) => void): MatchState {
  const c = new Court(rules, seed);
  const s = c.s;
  let r = (seed * 2654435761) >>> 0;
  const rnd = () => (r = (Math.imul(r, 1664525) + 1013904223) >>> 0) / 4294967296;
  const bell = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.732;
  let held = false;
  let releaseAt = 0;
  let lane = 1;
  let jumpAt = -1;
  let had = -1;
  let steps = 0;
  const eyes = new Eyes(person.late ?? 0);

  while (s.phase !== MatchPhase.Over && steps++ < 120 * 400) {
    const i = s.control[0] ?? 0;
    const me = c.player(i);
    let mx = 0;
    let mz = 0;
    let flick = 0;
    const go = (tx: number, tz: number, slowAt: number) => {
      const dx = tx - me.x;
      const dz = tz - me.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.1) return;
      const k = (Math.min(1, d / slowAt) * 7) / d;
      mx = Math.round(dx * k);
      mz = Math.round(dz * k);
    };

    if (s.phase === MatchPhase.FreeThrow) {
      // At the line: a breath, then the same hold and let go as any shot.
      jumpAt = -1;
      if (s.ftShooter !== i || s.ballMode !== BallMode.Held) held = false;
      else if (me.act === Act.Shoot) {
        if (held && me.t >= releaseAt) held = false;
      } else if (!held && s.ftT < FT_WAIT - 60) {
        held = true;
        releaseAt = letGoStep(s, i, bell() * person.spread);
      }
    } else if (s.phase !== MatchPhase.Live) {
      held = false;
      jumpAt = -1;
    } else if (me.trick === Trick.Lob) {
      // Its pass was thrown up at the ring, as the button said it would be: a tap as the ball gets there.
      if (me.act !== Act.Shoot || me.t < 20) {
        held = false;
        releaseAt = LOB_IDEAL + Math.round(bell() * person.spread);
      } else held = me.t >= releaseAt;
    } else if (s.ballMode === BallMode.Held && s.holder === i) {
      if (had !== i) {
        // A new pair of hands: pick a side to attack down.
        had = i;
        lane = me.x < -0.5 ? -1 : me.x > 0.5 ? 1 : rnd() < 0.5 ? -1 : 1;
      }
      const foe = c.player(nearestRival(s, i));
      const toFoe = Math.hypot(foe.x - me.x, foe.z - me.z);
      const toHoop = Math.hypot(me.x, me.z + HOOP_Z);
      if (me.act === Act.Shoot) {
        if (held && me.t >= releaseAt) held = false;
      } else {
        const tx = lane * 2.6;
        const tz = -HOOP_Z + 4.8;
        const toSpot = Math.hypot(tx - me.x, tz - me.z);
        const mate = pickReceiver(s, i, 0, 0);
        const there = mate >= 0 ? placed(s, i, mate) : 0;
        // Caught with room: shoot it, as anyone would. This is what a pass is for.
        const caught = s.tick - s.heldSince < 45 && s.stats[0]!.passes > 0 && toFoe > 2 && toHoop < 8.2;
        const kind = kindFor(s, i);
        if (person.drives) {
          if (dunks(kind) || (kind === Kind.Layup && toHoop < 3) || s.shotClock < 200) {
            held = true;
            releaseAt = letGoStep(s, i, bell() * person.spread);
          } else {
            // Straight at the ring, round whoever is there, with a change of hands when they are close.
            const near = toFoe < 1.9 && foe.z < me.z + 0.3;
            go(near ? me.x + lane * 2 : 0, near ? me.z - 1.6 : -HOOP_Z, 0.3);
            if (near && toFoe < 1.5 && me.crossCool === 0 && rnd() < 0.05) {
              flick = foe.x > me.x ? -1 : 1;
              lane = flick;
            }
          }
        } else if (caught || (toHoop < 6.4 && toFoe > 1.7) || toSpot < 0.7 || s.shotClock < 264) {
          held = true;
          releaseAt = letGoStep(s, i, bell() * person.spread);
        } else if (person.passes && there > 0.9 && toFoe < 2.2 && s.tick - s.heldSince > 50 && rnd() < 0.05) {
          // Covered, with a team-mate free: the second button, stick at rest.
          flick = PASS;
        } else {
          go(tx, tz, 0.3);
          if (toFoe < 1.2 && me.crossCool === 0 && rnd() < 0.02) {
            flick = foe.x > me.x ? -1 : 1;
            lane = -lane;
          }
        }
      }
    } else if ((s.ballMode === BallMode.Held && teamOf(s, s.holder) === 1) || (s.ballMode === BallMode.Shot && teamOf(s, s.shooter) === 1)) {
      had = -1;
      const foe = c.player(s.ballMode === BallMode.Held ? s.holder : s.shooter);
      const at = eyes.see(foe, s.ballMode === BallMode.Held ? s.holder : s.shooter);
      const vx = -at.x;
      const vz = HOOP_Z - at.z;
      const d = Math.hypot(vx, vz) || 1;
      if (!person.idle) go(at.x + vx / d, at.z + vz / d, 0.4);
      if (foe.act === Act.Shoot && s.ballMode === BallMode.Held) {
        if (jumpAt < 0) jumpAt = jumpStep(foe, bell() * person.spread);
        held = foe.t > 24 && foe.t < jumpAt;
      } else {
        jumpAt = -1;
        held = false;
      }
    } else if (s.ballMode === BallMode.Pass) {
      held = false;
      jumpAt = -1;
    } else {
      had = -1;
      held = false;
      jumpAt = -1;
      go(s.ball.x, s.ball.z, 0.3);
    }
    c.cmd[0] = packCommand(flick === PASS ? 0 : mx, flick === PASS ? 0 : mz, held, flick, 0);
    c.step();
    if (onStep) onStep(c);
  }
  return s;
}
