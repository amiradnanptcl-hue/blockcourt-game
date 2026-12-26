// How the drawn ball turns: in the hands, thrown to somebody between plays, and free.
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { spin } from "../../src/render/spin";
import { CATCH_TICK, PUSH_TICK } from "../../src/sim/match/dribble";
import { Act, BallMode, MatchPhase } from "../../src/sim/match/state";
import { Court } from "../match/harness";
import { FIVE_STILL } from "../match/rules";

const out = new Vector3();
/** How fast the top of the ball goes the way the ball does, over how fast the bottom goes back. Below nothing is backspin. */
const forward = (turn: Vector3, x: number, z: number): number => {
  const top = turn.clone().cross(new Vector3(0, 1, 0));
  return (top.x * x + top.z * z) / Math.hypot(x, z);
};

describe("the turn of the ball", () => {
  it("is off the fingers of whoever dribbles it, on its way down and up again", () => {
    const c = Court.live(FIVE_STILL);
    c.give(0);
    c.step(4);
    c.s.catchT = 0;
    c.s.bounce = PUSH_TICK + 6;
    const p = c.player(0);
    p.fx = 0.6;
    p.fz = 0.8;
    spin(c.s, out);
    expect(out.length()).toBeGreaterThan(2);
    expect(forward(out, p.fx, p.fz)).toBeLessThan(-2);
    c.s.bounce = CATCH_TICK - 6;
    spin(c.s, out);
    expect(forward(out, p.fx, p.fz)).toBeLessThan(-2);
  });

  it("stops while a hand has hold of it", () => {
    const c = Court.live(FIVE_STILL);
    c.give(0);
    c.step(4);
    const p = c.player(0);
    const still = (): number => spin(c.s, out).length();
    // Carried up and down in a dribble.
    c.s.catchT = 0;
    c.s.bounce = (CATCH_TICK + PUSH_TICK) >> 1;
    expect(still()).toBe(0);
    // Just caught, whatever the bounce was at.
    c.s.bounce = PUSH_TICK + 6;
    c.s.catchT = 8;
    expect(still()).toBe(0);
    // Up for a shot, or caught in a leap.
    c.s.catchT = 0;
    for (const act of [Act.Shoot, Act.Jump]) {
      p.act = act;
      expect(still()).toBe(0);
    }
    // On its way from one hand to the other it is in neither.
    p.act = Act.Free;
    c.s.bounce = (CATCH_TICK + PUSH_TICK) >> 1;
    p.cross = 10;
    expect(still()).toBeGreaterThan(2);
  });

  it("is backwards along its own way while it is thrown to them between plays, wherever they look", () => {
    const c = Court.live(FIVE_STILL);
    c.give(0);
    c.s.phase = MatchPhase.Reset;
    c.s.catchT = 60;
    const { ball } = c.s;
    ball.px = ball.x - 5 / 120;
    ball.pz = ball.z + 2 / 120;
    for (const [fx, fz] of [[-1, 0], [1, 0], [0, 1]] as const) {
      c.player(0).fx = fx;
      c.player(0).fz = fz;
      spin(c.s, out);
      expect(forward(out, 5, -2)).toBeLessThan(-4);
    }
    // One that hangs still for a moment does not spin about nothing.
    ball.px = ball.x;
    ball.pz = ball.z;
    spin(c.s, out);
    expect(out.length()).toBe(0);
  });

  it("is the match's own once nobody has it", () => {
    const c = Court.live(FIVE_STILL);
    c.s.ballMode = BallMode.Loose;
    c.s.holder = -1;
    Object.assign(c.s.ball, { wx: 1, wy: -2, wz: 3 });
    expect(spin(c.s, out).toArray()).toEqual([1, -2, 3]);
  });

  it("is backwards in a pass, as it comes off the fingers", () => {
    const c = Court.live(FIVE_STILL);
    c.give(0);
    c.s.ballMode = BallMode.Pass;
    const { ball } = c.s;
    ball.wx = ball.wy = ball.wz = 0;
    for (const [vx, vz] of [[9, 0], [-4, 7], [0, -11]] as const) {
      ball.vx = vx;
      ball.vz = vz;
      spin(c.s, out);
      expect(forward(out, vx, vz)).toBeLessThan(-6);
      expect(Math.abs(out.y)).toBeLessThan(1e-9);
    }
  });
});
