// What gives a body weight. Somebody who stops dead, turns on their heel or comes down from a jump takes it in the knees:
// the hips go down over feet that stay where they are, and come up again.
import { type Bone, Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { Athlete, Hand, Layer } from "../../src/render/athlete";
import { Act } from "../../src/sim/match/state";
import { Court } from "../match/harness";
import { castOf, loadAthlete } from "./model";
import { FIVE_STILL } from "../match/rules";

const model = await loadAthlete();
const layer = (clip: string, time: number): Layer => ({ clip, time, weight: 1, trunk: 1, yaw: 0, pin: false });
const bone = (a: Athlete, name: string): Bone => a.root.getObjectByName(name) as Bone;
const place = (a: Athlete, name: string): Vector3 => new Vector3().setFromMatrixPosition(bone(a, name).matrixWorld);
const turned = (a: Athlete, name: string): Quaternion => bone(a, name).getWorldQuaternion(new Quaternion());
const DEGREES = 180 / Math.PI;

/** The same pose twice: as it was captured, and with the hips `by` metres lower. */
function both(clip: string, time: number, by: number): [Athlete, Athlete] {
  const [was, now] = [model.spawn(), model.spawn()];
  for (const a of [was, now]) {
    a.pose([layer(clip, time)], 1);
    a.hinge();
  }
  now.sink(by);
  for (const a of [was, now]) a.root.updateMatrixWorld(true);
  return [was, now];
}
/** How far a knee is bent, in degrees: 0 for a straight leg. */
function knee(a: Athlete, side: Hand): number {
  const [hip, mid, ankle] = [place(a, `thigh_${side}`), place(a, `calf_${side}`), place(a, `foot_${side}`)];
  return mid.clone().sub(hip).angleTo(ankle.sub(mid)) * DEGREES;
}

const POSES: [string, number][] = [["stand", 0.5], ["dribble_stand", 0.4], ["run", 0.1], ["run", 0.35], ["jog", 0.2], ["walk", 0.3]];

describe("a body that sinks", () => {
  it.each(POSES)("goes down over feet that stay where they are, and stay turned as they are: %s at %f s", (clip, time) => {
    const [was, now] = both(clip, time, 0.08);
    const down = place(was, "pelvis").y - place(now, "pelvis").y;
    expect(down).toBeGreaterThan(0.05);
    expect(down).toBeLessThan(0.1);
    for (const name of ["foot_l", "foot_r", "ball_l", "ball_r"]) {
      expect(place(now, name).distanceTo(place(was, name)), name).toBeLessThan(0.002);
      expect(turned(now, name).angleTo(turned(was, name)) * DEGREES, name).toBeLessThan(0.5);
    }
  });

  it.each(POSES)("does it by bending both knees, forwards: %s at %f s", (clip, time) => {
    const [was, now] = both(clip, time, 0.08);
    for (const side of ["l", "r"] as const) {
      expect(knee(now, side), side).toBeGreaterThan(knee(was, side) + 2);
      // The knee is on the side of the leg the toes point to.
      const [hip, mid, ankle] = [place(now, `thigh_${side}`), place(now, `calf_${side}`), place(now, `foot_${side}`)];
      const along = ankle.clone().sub(hip).normalize();
      const out = mid.clone().sub(hip);
      out.addScaledVector(along, -out.dot(along));
      expect(out.z, side).toBeGreaterThan(0);
      // No bone is any longer or shorter for it.
      expect(mid.distanceTo(hip)).toBeCloseTo(place(was, `calf_${side}`).distanceTo(place(was, `thigh_${side}`)), 4);
      expect(mid.distanceTo(ankle)).toBeCloseTo(place(was, `calf_${side}`).distanceTo(place(was, `foot_${side}`)), 4);
    }
  });

  it("sits back into it and brings the chest forward, so that it does not fall over", () => {
    const [was, now] = both("stand", 0.5, 0.1);
    expect(place(now, "pelvis").z).toBeLessThan(place(was, "pelvis").z - 0.01);
    const lean = (a: Athlete): number => {
      const up = place(a, "neck_01").sub(place(a, "pelvis"));
      return Math.atan2(up.z, up.y) * DEGREES;
    };
    expect(lean(now)).toBeGreaterThan(lean(was) + 4);
    expect(lean(now)).toBeLessThan(lean(was) + 20);
  });

  it("has nothing left to give where it is low already, and does nothing when nothing is asked", () => {
    const [was, now] = both("knees", 0.6, 0);
    expect(place(now, "pelvis").distanceTo(place(was, "pelvis"))).toBeLessThan(1e-6);
    const [low, lower] = both("slide", 0.3, 0.12);
    const [high, dropped] = both("stand", 0.5, 0.12);
    expect(place(low, "pelvis").y - place(lower, "pelvis").y).toBeLessThan(place(high, "pelvis").y - place(dropped, "pelvis").y);
  });
});

describe("the weight of a player", () => {
  it("does not throw the hips to one side in a single picture as somebody with the ball cuts across", () => {
    const c = Court.live(FIVE_STILL);
    const cast = castOf(model, 5);
    c.placeFromHoop(0, 8);
    c.give(0);
    const p = c.player(0);
    let was: [number, number] | null = null;
    let most = 0;
    for (let i = 0; i < 240; i++) {
      if (i % 40 === 20) c.swipe(0, i % 80 === 20 ? 1 : -1);
      c.step(2);
      cast.update(c.s, 1, 1 / 60, new Vector3(c.s.ball.x, c.s.ball.y, c.s.ball.z), new Vector3(0, 3, 0));
      const at = place(cast.athlete(0), "pelvis");
      // From where the match has them: only the leaning is left.
      const now: [number, number] = [at.x - p.x, at.z - p.z];
      if (was && i > 20) most = Math.max(most, Math.hypot(now[0] - was[0], now[1] - was[1]));
      was = now;
    }
    expect(most).toBeGreaterThan(0.005);
    expect(most).toBeLessThan(0.05);
  });

  const hips = (cast: ReturnType<typeof castOf>, i: number): number => place(cast.athlete(i), "pelvis").y;
  const eye = new Vector3(0, 3, 0);
  const show = (cast: ReturnType<typeof castOf>, c: Court): void => cast.update(c.s, 1, 1 / 60, new Vector3(c.s.ball.x, c.s.ball.y, c.s.ball.z), eye);

  it("shows when somebody at a run stops dead: down in the hips, and up again within a second", () => {
    const c = Court.live(FIVE_STILL);
    const cast = castOf(model, 5);
    const p = c.player(3);
    const run = (speed: number): void => {
      p.px = p.x;
      p.pz = p.z;
      p.vx = speed;
      p.vz = 0;
      p.x += speed / 60;
      c.s.tick += 2;
      show(cast, c);
    };
    p.x = -5;
    p.z = 0;
    p.act = Act.Free;
    for (let i = 0; i < 90; i++) run(4.2);
    const high = Array.from({ length: 40 }, () => (run(4.2), hips(cast, 3)));
    const stopping = Array.from({ length: 20 }, () => (run(0), hips(cast, 3)));
    for (let i = 0; i < 70; i++) run(0);
    const after = hips(cast, 3);
    const lowest = Math.min(...stopping);
    expect(lowest, "against the run").toBeLessThan(Math.min(...high) - 0.02);
    expect(lowest, "against standing").toBeLessThan(after - 0.05);
    expect(lowest, "without sitting down").toBeGreaterThan(after - 0.17);
  });
});
