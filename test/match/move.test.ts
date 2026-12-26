import { describe, expect, it } from "vitest";
import { HALF_WIDTH, PLAYER_RADIUS } from "../../src/sim/match/court";
import { DRIBBLE_SPEED, RUN_SPEED, SLIDE_SPEED } from "../../src/sim/match/tuning";
import { Court } from "./harness";

const speed = (c: Court, slot: number): number => Math.hypot(c.player(slot).vx, c.player(slot).vz);

describe("moving", () => {
  it("is slower sliding and backing off in front of the ball than running, so a quick dribble can get past", () => {
    // The ball is up the court from the defender, who faces it.
    const face = (mx: number, mz: number, away = 2): number => {
      const c = Court.live();
      c.place(0, 0, 0);
      c.give(0);
      c.place(1, 0, -away);
      c.step(40);
      c.stick(1, mx, mz);
      c.step(26);
      return speed(c, 1);
    };
    expect(face(0, -7)).toBeCloseTo(SLIDE_SPEED, 1);
    expect(face(7, 0)).toBeCloseTo(SLIDE_SPEED, 1);
    expect(SLIDE_SPEED).toBeLessThan(DRIBBLE_SPEED);
    // At the ball, or once it is well away, there is no stance to keep.
    expect(face(0, 7, 3)).toBeCloseTo(RUN_SPEED, 1);
    expect(face(0, -7, 6)).toBeCloseTo(RUN_SPEED, 1);
  });

  it("runs flat out at top speed and no faster", () => {
    const c = Court.live();
    c.place(1, 0, 0);
    c.stick(1, 0, 7);
    c.step(120);
    expect(speed(c, 1)).toBeCloseTo(RUN_SPEED, 2);
    expect(c.player(1).z).toBeGreaterThan(4);
  });

  it("is slower with the ball", () => {
    const c = Court.live();
    c.place(1, 6, 0);
    c.stick(0, 0, -7);
    c.step(120);
    expect(speed(c, 0)).toBeCloseTo(DRIBBLE_SPEED, 2);
    expect(DRIBBLE_SPEED).toBeLessThan(RUN_SPEED);
  });

  it("goes no faster on a diagonal, and jogs on half stick", () => {
    const c = Court.live();
    c.place(1, -3, -3);
    c.stick(1, 7, 7);
    c.step(120);
    expect(speed(c, 1)).toBeCloseTo(RUN_SPEED, 2);
    c.place(1, 0, 0);
    c.stick(1, 0, 4);
    c.step(120);
    expect(speed(c, 1)).toBeCloseTo((RUN_SPEED * 4) / 7, 2);
  });

  it("takes a moment to get going and a moment to stop", () => {
    const c = Court.live();
    c.place(1, 0, 0);
    c.stick(1, 7, 0);
    c.step(6);
    expect(speed(c, 1)).toBeGreaterThan(0.5);
    expect(speed(c, 1)).toBeLessThan(RUN_SPEED * 0.6);
    c.step(60);
    c.stick(1, 0, 0);
    c.step(4);
    expect(speed(c, 1)).toBeGreaterThan(1);
    c.step(30);
    expect(speed(c, 1)).toBe(0);
  });

  it("cannot leave the court", () => {
    const c = Court.live();
    c.place(1, 5, 0);
    c.stick(1, 7, 0);
    c.step(360);
    expect(c.player(1).x).toBeLessThanOrEqual(HALF_WIDTH - PLAYER_RADIUS + 1e-9);
    expect(c.player(1).x).toBeGreaterThan(HALF_WIDTH - 1);
  });

  it("cannot run through the other player", () => {
    const c = Court.live();
    c.place(0, 0, 3);
    c.place(1, 0, 0);
    c.stick(0, 0, -7);
    for (let i = 0; i < 240; i++) {
      c.step();
      const gap = Math.hypot(c.player(0).x - c.player(1).x, c.player(0).z - c.player(1).z);
      expect(gap).toBeGreaterThan(2 * PLAYER_RADIUS - 1e-6);
    }
    // The defender is shoved back a little, not run over.
    expect(c.player(0).z).toBeGreaterThan(c.player(1).z);
  });

  it("turns to face the way it is dribbling, and a defender faces the ball", () => {
    const c = Court.live();
    c.place(0, 0, 4);
    c.place(1, 0, -2);
    c.stick(0, 7, 0);
    c.step(90);
    expect(c.player(0).fx).toBeGreaterThan(0.9);
    const d = c.player(1);
    const toBallX = c.s.ball.x - d.x;
    const toBallZ = c.s.ball.z - d.z;
    const along = (d.fx * toBallX + d.fz * toBallZ) / Math.hypot(toBallX, toBallZ);
    expect(along).toBeGreaterThan(0.95);
  });
});
