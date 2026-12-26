// Where the players look. The eyes make somebody seem alive: up the court with the ball in hand,
// on the ball for everyone else, on the ring for whoever shoots.
import { type Bone, MathUtils, Quaternion, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { fiveASide } from "../../src/levels/fiveASide";
import type { Athlete, AthleteModel } from "../../src/render/athlete";
import { BallPath } from "../../src/render/ballPath";
import { FaceOff } from "../../src/render/faceOff";
import type { Cast } from "../../src/render/cast";
import { RIM_HEIGHT } from "../../src/sim/constants";
import { AWAY } from "../../src/sim/match/command";
import { HOOP_Z } from "../../src/sim/match/court";
import { Match } from "../../src/sim/match/match";
import { BallMode, MatchPhase, type MatchState } from "../../src/sim/match/state";
import { Court } from "../match/harness";
import { FIVE_STILL, HANDS_ON } from "../match/rules";
import { castOf, loadAthlete } from "./model";

const { radToDeg } = MathUtils;
let model: AthleteModel;
const ahead: Record<string, Vector3> = {};

beforeAll(async () => {
  model = await loadAthlete();
  const rest = model.spawn();
  rest.root.updateMatrixWorld(true);
  for (const name of ["head", "spine_03"]) ahead[name] = new Vector3(0, 0, 1).applyQuaternion((rest.root.getObjectByName(name) as Bone).getWorldQuaternion(new Quaternion()).invert());
});

const at = (a: Athlete, bone: string): Vector3 => new Vector3().setFromMatrixPosition((a.root.getObjectByName(bone) as Bone).matrixWorld);
/** Which way the head or the chest points in the world. */
const way = (a: Athlete, bone = "head"): Vector3 => (ahead[bone] as Vector3).clone().applyQuaternion((a.root.getObjectByName(bone) as Bone).getWorldQuaternion(new Quaternion()));
/** How far above level that is, in degrees. */
const up = (v: Vector3): number => radToDeg(Math.asin(v.clone().normalize().y));
/** How far the neck leans over from upright, in degrees. */
function neck(a: Athlete): number {
  const v = at(a, "head").sub(at(a, "neck_01"));
  return radToDeg(v.angleTo(new Vector3(0, 1, 0)));
}
/** How far round from the chest a place is, in degrees. */
function round(a: Athlete, to: Vector3): number {
  const c = way(a, "spine_03").setY(0);
  return radToDeg(c.angleTo(to.clone().sub(at(a, "head")).setY(0)));
}
const ballOf = (s: MatchState): Vector3 => new Vector3(s.ball.x, s.ball.y, s.ball.z);

/** Plays and draws `frames` pictures at 60 a second. */
function film(c: Court, cast: Cast, frames: number, look: (i: number) => void = () => {}): void {
  for (let i = 0; i < frames; i++) {
    c.step(2);
    cast.update(c.s, 1, 1 / 60, ballOf(c.s));
    cast.group.updateMatrixWorld(true);
    look(i);
  }
}

describe("where the players look", () => {
  function alone(out: number): Court {
    const c = Court.live(HANDS_ON);
    c.place(1, 6, 10);
    c.placeFromHoop(0, out);
    c.give(0);
    return c;
  }

  it("a player runs with the ball with their head up, and does not watch it bounce", () => {
    const c = alone(18);
    c.stick(0, 0, -7);
    const cast = castOf(model, 1);
    film(c, cast, 45);
    const a = cast.athlete(0);
    film(c, cast, 90, (i) => {
      expect(up(way(a)), `eyes, picture ${i}`).toBeGreaterThan(-14);
      expect(up(way(a)), `eyes, picture ${i}`).toBeLessThan(12);
      expect(neck(a), `neck, picture ${i}`).toBeLessThan(48);
    });
  });

  it("nor standing still with it, nor as it changes hands", () => {
    const c = alone(9);
    const cast = castOf(model, 1);
    film(c, cast, 40);
    const a = cast.athlete(0);
    // Between the legs is played low, with the back well over. The eyes stay up all the same.
    const see = (what: string, most: number) => (i: number): void => {
      expect(up(way(a)), `eyes ${what}, picture ${i}`).toBeGreaterThan(-16);
      expect(neck(a), `neck ${what}, picture ${i}`).toBeLessThan(most);
    };
    film(c, cast, 60, see("standing", 48));
    for (const dir of [1, -1, 1, -1]) {
      c.swipe(0, dir);
      film(c, cast, 45, see(`change ${dir}`, 64));
    }
  });

  it("everyone else has their eyes on whoever has the ball, as far as a neck turns", () => {
    const c = Court.live(FIVE_STILL);
    c.give(0);
    const cast = castOf(model, 5);
    film(c, cast, 60);
    const p = c.player(0);
    const chest = new Vector3(p.x, 1.2, p.z);
    let seen = 0;
    for (let i = 1; i < 10; i++) {
      const a = cast.athlete(i);
      if (round(a, chest) > 65) continue;
      seen++;
      expect(radToDeg(way(a).angleTo(chest.clone().sub(at(a, "head")))), `player ${i}`).toBeLessThan(12);
    }
    expect(seen).toBeGreaterThan(5);
  });

  it("nobody nods along with a dribble", () => {
    const c = Court.live(FIVE_STILL);
    c.give(0);
    const cast = castOf(model, 5);
    film(c, cast, 60);
    const low = new Array<number>(10).fill(90);
    const high = new Array<number>(10).fill(-90);
    film(c, cast, 90, () => {
      for (let i = 1; i < 10; i++) {
        const v = up(way(cast.athlete(i)));
        low[i] = Math.min(low[i] as number, v);
        high[i] = Math.max(high[i] as number, v);
      }
    });
    for (let i = 1; i < 10; i++) expect((high[i] as number) - (low[i] as number), `player ${i}`).toBeLessThan(3);
  });

  it("a shot is taken with the eyes on the ring, and followed up through the air by the rest", () => {
    const c = Court.live(FIVE_STILL);
    for (let i = 5; i < 10; i++) c.place(i, i % 2 ? 6.8 : -6.8, 6 + 0.5 * i);
    c.placeFromHoop(0, 6, 1);
    c.give(0);
    const cast = castOf(model, 5);
    film(c, cast, 30);
    c.press(0);
    film(c, cast, 26);
    const a = cast.athlete(0);
    const ring = new Vector3(0, RIM_HEIGHT, -HOOP_Z);
    film(c, cast, 9, (i) => expect(radToDeg(way(a).angleTo(ring.clone().sub(at(a, "head")))), `shooter, picture ${i}`).toBeLessThan(14));
    c.release(0);
    c.until(() => c.s.ballMode === BallMode.Shot, 60);
    let followed = 0;
    film(c, cast, 45, (i) => {
      if (i < 20) return;
      const ball = ballOf(c.s);
      for (let n = 1; n < 5; n++) {
        const b = cast.athlete(n);
        const to = ball.clone().sub(at(b, "head"));
        if (round(b, ball) > 60 || up(to) > 40) continue;
        followed++;
        expect(radToDeg(way(b).angleTo(to)), `player ${n}, picture ${i}`).toBeLessThan(15);
      }
    });
    expect(followed).toBeGreaterThan(25);
  });

  it("no head ever snaps round", () => {
    const m = new Match(35, (fiveASide[1] as (typeof fiveASide)[number]).rules);
    m.setCommand(0, AWAY);
    const cast = castOf(model, 5);
    const path = new BallPath();
    const was: Vector3[] = [];
    const speed = new Array<number>(10).fill(0);
    const moved: number[] = [];
    const jerks: number[] = [];
    for (let f = 0; f < 60 * 40; f++) {
      m.step();
      m.step();
      m.events.count = 0;
      cast.update(m.state, 1, 1 / 60, path.update(m.state, 1, 1 / 60));
      if (m.state.phase === MatchPhase.Break) break;
      for (let i = 0; i < 10; i++) {
        const v = way(cast.athlete(i));
        const now = f > 0 ? radToDeg(v.angleTo(was[i] as Vector3)) : 0;
        if (f > 30) {
          moved.push(now);
          jerks.push(Math.abs(now - (speed[i] as number)));
        }
        was[i] = v;
        speed[i] = now;
      }
    }
    moved.sort((a, b) => a - b);
    jerks.sort((a, b) => a - b);
    // Somebody who turns right round takes their head with them, at up to 600 degrees a second: 10 in a picture.
    expect(moved[Math.floor(moved.length * 0.99)]).toBeLessThan(11);
    expect(moved[Math.floor(moved.length * 0.9995)]).toBeLessThan(18);
    // But it gets up to that over a few pictures.
    expect(jerks[Math.floor(jerks.length * 0.995)]).toBeLessThan(5);
  });

  it("a passer's head is in no more hurry than anybody's once the ball is on its way", () => {
    let gone = 0;
    let passes = 0;
    for (const seed of [12, 35]) {
      const m = new Match(seed, (fiveASide[1] as (typeof fiveASide)[number]).rules);
      m.setCommand(0, AWAY);
      const cast = castOf(model, 5);
      const path = new BallPath();
      const was: Vector3[] = [];
      const doing = new Array<string>(10).fill("");
      const away = new Array<number>(10).fill(0);
      for (let f = 0; f < 60 * 40; f++) {
        m.step();
        m.step();
        m.events.count = 0;
        cast.update(m.state, 1, 1 / 60, path.update(m.state, 1, 1 / 60));
        for (let i = 0; i < 10; i++) {
          const v = way(cast.athlete(i)).setY(0).normalize();
          const now = f > 0 ? radToDeg(v.angleTo(was[i] as Vector3)) : 0;
          was[i] = v;
          const clip = cast.doing(i);
          if (clip === "pass" && doing[i] !== "pass") passes++;
          doing[i] = clip;
          away[i] = clip === "pass" && m.state.holder !== i ? (away[i] as number) + 1 : 0;
          if ((away[i] as number) > 9) gone = Math.max(gone, now);
        }
      }
    }
    expect(passes).toBeGreaterThan(10);
    expect(gone).toBeLessThan(17);
  });
});

describe("where the players look on the page where the teams are chosen", () => {
  it("everybody looks into the camera, and the one with the ball does while it goes through his legs", () => {
    const f = new FaceOff(5);
    f.bring(["dragons", "riptide"]);
    const cast = castOf(model, 5);
    cast.posing = true;
    const eye = new Vector3(0, 1.45, 4.4);
    const off = (i: number): number => radToDeg(way(cast.athlete(i)).angleTo(eye.clone().sub(at(cast.athlete(i), "head"))));
    const film = (frames: number, look: (i: number) => void = () => {}): void => {
      for (let i = 0; i < frames; i++) {
        f.step();
        f.step();
        cast.update(f.state, 1, 1 / 60, ballOf(f.state), eye);
        cast.group.updateMatrixWorld(true);
        look(i);
      }
    };
    film(60);
    film(60, (n) => {
      for (let i = 0; i < 10; i++) expect(off(i), `player ${i}, picture ${n}`).toBeLessThan(9);
    });
    f.greet(0);
    film(90, (n) => expect(off(f.captains[0]), `the captain, picture ${n}`).toBeLessThan(20));
  });
});
