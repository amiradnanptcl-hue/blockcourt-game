// The shapes a hand makes, measured on the athlete's own skeleton.
import { type Bone, MathUtils, Quaternion, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import type { Athlete, AthleteModel, Hand } from "../../src/render/athlete";
import type { Cast } from "../../src/render/cast";
import { Fingers, Grip } from "../../src/render/fingers";
import { BALL_RADIUS } from "../../src/sim/constants";
import { BallMode, MatchPhase, Play } from "../../src/sim/match/state";
import { Court } from "../match/harness";
import { FIVE_STILL, HANDS_ON } from "../match/rules";
import { castOf, loadAthlete } from "./model";

let model: AthleteModel;
beforeAll(async () => {
  model = await loadAthlete();
});

const FOUR = ["index", "middle", "ring", "pinky"] as const;
const HANDS: readonly Hand[] = ["l", "r"];
const bone = (a: Athlete, name: string): Bone => a.root.getObjectByName(name) as Bone;
const at = (a: Athlete, name: string): Vector3 => new Vector3().setFromMatrixPosition(bone(a, name).matrixWorld);
/** Which way a joint's own bone points. */
const along = (a: Athlete, name: string): Vector3 => new Vector3(0, 1, 0).applyQuaternion(bone(a, name).getWorldQuaternion(new Quaternion()));
/** The end of a finger: the last joint, and the pad past it. */
const tip = (a: Athlete, finger: string, hand: Hand): Vector3 => at(a, `${finger}_03_${hand}`).addScaledVector(along(a, `${finger}_03_${hand}`), 0.02);
/** How far a finger is bent in all, from the knuckle to the tip, in degrees. */
const bent = (a: Athlete, finger: string, hand: Hand): number => MathUtils.radToDeg(along(a, `${finger}_01_${hand}`).angleTo(along(a, `${finger}_03_${hand}`)));
/** The middle of the palm. */
function palm(a: Athlete, hand: Hand): Vector3 {
  return at(a, `hand_${hand}`).lerp(at(a, `middle_01_${hand}`), 0.6);
}

function shaped(grip: Grip, second: Grip = grip, share = 0): Athlete {
  const a = model.spawn();
  a.root.updateMatrixWorld(true);
  const fingers = new Fingers(a.root, a.info.grips);
  for (const hand of HANDS) fingers.shape(hand, grip, second, share, 1);
  a.root.updateMatrixWorld(true);
  return a;
}

describe("the shapes a hand makes", () => {
  it("a fist is closed: every fingertip is in the palm", () => {
    const a = shaped(Grip.Fist);
    for (const hand of HANDS) for (const f of FOUR) expect(tip(a, f, hand).distanceTo(palm(a, hand)), `${f}_${hand}`).toBeLessThan(0.052);
  });

  it("an open hand is nearly straight, and wider than one at rest", () => {
    const open = shaped(Grip.Open);
    const easy = shaped(Grip.Easy);
    for (const hand of HANDS) {
      for (const f of FOUR) expect(bent(open, f, hand), `${f}_${hand}`).toBeLessThan(24);
      const span = (a: Athlete): number => tip(a, "index", hand).distanceTo(tip(a, "pinky", hand));
      expect(span(open)).toBeGreaterThan(span(easy) + 0.015);
    }
  });

  it("shows three: the thumb and the first finger touch, and the others stand up", () => {
    const a = shaped(Grip.Three);
    for (const hand of HANDS) {
      expect(tip(a, "index", hand).distanceTo(tip(a, "thumb", hand)), hand).toBeLessThan(0.026);
      for (const f of ["middle", "ring", "pinky"]) expect(bent(a, f, hand), `${f}_${hand}`).toBeLessThan(24);
      expect(bent(a, "index", hand)).toBeGreaterThan(60);
      // Spread, so that three can be counted from far off.
      expect(tip(a, "middle", hand).distanceTo(tip(a, "pinky", hand))).toBeGreaterThan(0.05);
    }
  });

  it("hangs loose at rest, the little finger bent the most", () => {
    const a = shaped(Grip.Easy);
    for (const hand of HANDS) {
      expect(bent(a, "index", hand)).toBeGreaterThan(20);
      expect(bent(a, "pinky", hand)).toBeGreaterThan(bent(a, "index", hand));
      expect(bent(a, "pinky", hand)).toBeLessThan(80);
    }
  });

  it("lies round a ball: every fingertip is on it, neither off it nor inside it", () => {
    const a = shaped(Grip.Ball);
    for (const hand of HANDS) {
      const ball = a.grip(hand, new Vector3());
      for (const f of FOUR) {
        const d = tip(a, f, hand).distanceTo(ball) - BALL_RADIUS;
        expect(d, `${f}_${hand}`).toBeGreaterThan(-0.006);
        expect(d, `${f}_${hand}`).toBeLessThan(0.02);
      }
      expect(tip(a, "index", hand).distanceTo(tip(a, "pinky", hand))).toBeGreaterThan(0.1);
    }
  });

  it("the two hands are the same the other way round", () => {
    for (const grip of [Grip.Easy, Grip.Ball, Grip.Open, Grip.Fist, Grip.Ring]) {
      const a = shaped(grip);
      for (const f of [...FOUR, "thumb"]) {
        const l = tip(a, f, "l").sub(at(a, "hand_l"));
        const r = tip(a, f, "r").sub(at(a, "hand_r"));
        expect(l.x).toBeCloseTo(-r.x, 2);
        expect(l.y).toBeCloseTo(r.y, 2);
        expect(l.z).toBeCloseTo(r.z, 2);
      }
    }
  });

  it("goes from one to the next a little at a time", () => {
    const a = model.spawn();
    a.root.updateMatrixWorld(true);
    const fingers = new Fingers(a.root, a.info.grips);
    fingers.shape("r", Grip.Open, Grip.Open, 0, 1);
    fingers.shape("r", Grip.Fist, Grip.Fist, 0, 0.3);
    a.root.updateMatrixWorld(true);
    const some = bent(a, "middle", "r");
    for (let i = 0; i < 30; i++) fingers.shape("r", Grip.Fist, Grip.Fist, 0, 0.3);
    a.root.updateMatrixWorld(true);
    expect(some).toBeGreaterThan(30);
    expect(some).toBeLessThan(bent(a, "middle", "r") - 60);
  });
});

describe("the hands of a cast", () => {
  /** How far the middle finger of a hand is bent in all, in degrees. */
  const curl = (cast: Cast, slot: number, hand: Hand): number => {
    const a = cast.athlete(slot);
    a.root.updateMatrixWorld(true);
    return bent(a, "middle", hand);
  };
  const film = (c: Court, cast: Cast, frames: number): void => {
    for (let i = 0; i < frames; i++) {
      c.step(2);
      cast.update(c.s, 1, 1 / 60, new Vector3(c.s.ball.x, c.s.ball.y, c.s.ball.z));
    }
  };

  it("are open to guard, loose off the ball, and half closed on a run", () => {
    const c = Court.live(FIVE_STILL);
    c.placeFromHoop(0, 7);
    const h = c.player(0);
    c.place(5, h.x, h.z - 1.4);
    c.give(0);
    const cast = castOf(model, 5);
    film(c, cast, 60);
    const guard = curl(cast, 5, "l");
    const loose = curl(cast, 1, "l");
    expect(guard).toBeLessThan(35);
    expect(loose).toBeGreaterThan(38);
    const run = Court.live(HANDS_ON);
    run.place(1, 3, 10);
    run.place(0, 0, 6);
    run.give(1);
    run.stick(0, 0, -7);
    const alone = castOf(model, 1);
    film(run, alone, 60);
    expect(curl(alone, 0, "l")).toBeGreaterThan(loose + 10);
  });

  it("lie on the ball in the hand, and open as a shot leaves it", () => {
    const c = Court.live(HANDS_ON);
    c.place(1, 6, 10);
    c.placeFromHoop(0, 5);
    c.give(0);
    const cast = castOf(model, 1);
    film(c, cast, 40);
    c.press(0);
    film(c, cast, 30);
    const a = cast.athlete(0);
    a.root.updateMatrixWorld(true);
    const ball = new Vector3(c.s.ball.x, c.s.ball.y, c.s.ball.z);
    for (const f of FOUR) expect(tip(a, f, "r").distanceTo(ball) - BALL_RADIUS, f).toBeLessThan(0.03);
    c.release(0);
    c.until(() => c.s.ballMode === BallMode.Shot, 60);
    film(c, cast, 14);
    expect(curl(cast, 0, "r")).toBeLessThan(34);
  });

  it("make a fist to cheer their own basket", () => {
    const c = Court.live(HANDS_ON);
    const cast = castOf(model, 1);
    film(c, cast, 10);
    c.s.phase = MatchPhase.Dead;
    c.s.holder = -1;
    c.s.ballMode = BallMode.Dead;
    c.s.last.kind = Play.Make;
    c.s.last.by = 0;
    c.s.last.team = 0;
    c.s.last.tick = c.s.tick;
    let most = 0;
    for (let i = 0; i < 90; i++) {
      c.s.tick += 2;
      cast.update(c.s, 1, 1 / 60, new Vector3(c.s.ball.x, c.s.ball.y, c.s.ball.z));
      most = Math.max(most, curl(cast, 0, "r"));
    }
    expect(cast.doing(0)).toBe("fist");
    expect(most).toBeGreaterThan(140);
  });
});
