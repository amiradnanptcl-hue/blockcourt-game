// A pass as it is drawn: gathered in both hands, the chest turned to whoever it is for, and pushed.
import { type Bone, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import type { Athlete, AthleteModel } from "../../src/render/athlete";
import { BallPath } from "../../src/render/ballPath";
import { PUSH_TICK } from "../../src/sim/match/dribble";
import { BallMode } from "../../src/sim/match/state";
import { Court } from "../match/harness";
import { FIVE_STILL } from "../match/rules";
import { castOf, loadAthlete } from "./model";

let model: AthleteModel;
beforeAll(async () => {
  model = await loadAthlete();
});

const at = (a: Athlete, bone: string): Vector3 => new Vector3().setFromMatrixPosition((a.root.getObjectByName(bone) as Bone).matrixWorld);
/** Which way the chest points, over the floor. */
function chest(a: Athlete): Vector3 {
  const across = at(a, "upperarm_l").sub(at(a, "upperarm_r"));
  return new Vector3(-across.z, 0, across.x).normalize();
}

interface Picture {
  held: boolean;
  /** From each hand to the ball. */
  l: number;
  r: number;
  /** How squarely the chest is turned to the one it is for: 1 is straight at them. */
  square: number;
  /** How far the hands are out from the neck, towards the one it is for. */
  out: number;
  speed: number;
}

/** Player 0 passes to player 2, who stands (x, z) from it, `bounce` steps into a bounce and on the move with the stick at (mx, mz). Drawn 60 times a second. */
function passes(bounce: number, x: number, z: number, mx = 0, mz = 0): Picture[] {
  const c = Court.live(FIVE_STILL);
  for (let i = 3; i < 10; i++) c.place(i, i < 5 ? -6 : 6.5, i < 5 ? 8 + i : 5 + i);
  c.place(0, 0, 0);
  c.place(1, -6.5, 10);
  c.place(2, x, z);
  c.give(0);
  const cast = castOf(model, 5);
  const path = new BallPath();
  const draw = (): Vector3 => {
    const ball = path.update(c.s, 1, 1 / 60);
    cast.update(c.s, 1, 1 / 60, ball);
    return ball;
  };
  c.stick(0, mx, mz);
  for (let i = 0; i < 60 || c.s.bounce >> 1 !== bounce >> 1; i++) {
    if (i > 200) throw new Error("That bounce never came");
    c.step(2);
    draw();
    c.place(2, c.player(0).x + x, c.player(0).z + z);
  }
  const l = Math.hypot(x, z);
  c.stick(0, Math.round((7 * x) / l), Math.round((7 * z) / l));
  c.pass(0);
  c.stick(0, mx, mz);
  c.step();
  const out: Picture[] = [];
  const a = cast.athlete(0);
  let was = draw().clone();
  for (let i = 0; i < 40; i++) {
    c.step(2);
    const ball = draw();
    a.root.updateMatrixWorld(true);
    const p = c.player(0);
    const q = c.player(2);
    const to = new Vector3(q.x - p.x, 0, q.z - p.z).normalize();
    const hands = a.grip("l", new Vector3()).add(a.grip("r", new Vector3())).multiplyScalar(0.5).sub(at(a, "neck_01"));
    out.push({
      held: c.s.ballMode === BallMode.Held,
      l: a.grip("l", new Vector3()).distanceTo(ball),
      r: a.grip("r", new Vector3()).distanceTo(ball),
      square: chest(a).dot(to),
      out: hands.dot(to),
      speed: ball.distanceTo(was) * 60,
    });
    was = ball.clone();
  }
  return out;
}

const WAYS = [[5, 0], [-5, 0], [0, -5], [0, 5], [4, 4]] as const;

describe("a pass as it is drawn", () => {
  it("has both hands on the ball as it goes, wherever the bounce was and whoever it is for", () => {
    for (const [x, z] of WAYS) {
      for (const bounce of [4, 30, 48, PUSH_TICK + 8]) {
        const all = passes(bounce, x, z);
        const gone = all.findIndex((p) => !p.held);
        expect(gone).toBeGreaterThan(2);
        const last = all[gone - 1] as Picture;
        expect(last.l, `left, from ${bounce}, to ${x},${z}`).toBeLessThan(0.07);
        expect(last.r, `right, from ${bounce}, to ${x},${z}`).toBeLessThan(0.07);
      }
    }
  });

  it("turns the chest to them by then, standing or on the run", () => {
    for (const [mx, mz] of [[0, 0], [0, -7]] as const) {
      for (const [x, z] of WAYS) {
        const all = passes(30, x, z, mx, mz);
        const gone = all.findIndex((p) => !p.held);
        // Running flat out the other way, nobody gets right round: that one goes back over the shoulder.
        const behind = x * mx + z * mz < 0;
        expect((all[gone] as Picture).square, `to ${x},${z}, stick ${mx},${mz}`).toBeGreaterThan(Math.cos(behind ? 1.2 : 0.9));
      }
    }
  });

  it("follows through: the hands stay out after the ball for a moment, and come down", () => {
    for (const [x, z] of WAYS) {
      const all = passes(30, x, z);
      const gone = all.findIndex((p) => !p.held);
      expect((all[gone + 3] as Picture).out, `to ${x},${z}`).toBeGreaterThan(0.4);
      expect((all[gone + 24] as Picture).out).toBeLessThan(0.35);
    }
  });
});
