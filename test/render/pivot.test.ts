import { describe, expect, it } from "vitest";
import { Pivot } from "../../src/render/pivot";

const DEG = Math.PI / 180;

/** Turns towards `want` for `seconds` at so many pictures a second, telling `see` of each. */
function run(p: Pivot, want: number, seconds: number, hz = 60, see: (t: number) => void = () => {}): void {
  for (let n = 1; n <= Math.round(seconds * hz); n++) {
    p.turn(want, 11, 140, 1 / hz);
    see(n / hz);
  }
}

describe("a body's turn", () => {
  it("goes right round in about a third of a second, and stops there", () => {
    const p = new Pivot();
    let there = 0;
    run(p, 175 * DEG, 1, 60, (t) => {
      if (!there && p.angle > 165 * DEG) there = t;
      expect(p.angle).toBeLessThan(176.5 * DEG);
    });
    expect(there).toBeGreaterThan(0.25);
    expect(there).toBeLessThan(0.45);
    expect(p.angle).toBeCloseTo(175 * DEG, 2);
    expect(Math.abs(p.rate)).toBeLessThan(0.02);
  });

  it("gathers speed and loses it again, and never goes faster than it may", () => {
    const p = new Pivot();
    let was = 0;
    let rate = 0;
    run(p, 3, 1, 60, () => {
      const v = (p.angle - was) * 60;
      expect(Math.abs(v)).toBeLessThan(11.01);
      expect(Math.abs(v - rate)).toBeLessThan((140 / 60) * 1.02);
      was = p.angle;
      rate = v;
    });
  });

  it("takes the short way round, and carries on the way it is going past the far side", () => {
    const p = new Pivot();
    p.set(170 * DEG);
    run(p, -170 * DEG, 0.6);
    expect(p.angle).toBeGreaterThan(180 * DEG);
    const q = new Pivot();
    run(q, 175 * DEG, 0.1);
    // The mark moves past the far side while it is on the way: no turning back for it.
    let least = 9;
    run(q, -170 * DEG, 0.5, 60, () => (least = Math.min(least, q.rate)));
    expect(least).toBeGreaterThan(-0.05);
    expect(q.angle).toBeCloseTo(190 * DEG, 1);
  });

  it("follows a mark that keeps moving, a little behind it", () => {
    const p = new Pivot();
    for (let n = 1; n <= 120; n++) p.turn(n * (2 / 60), 11, 140, 1 / 60);
    expect(p.angle).toBeGreaterThan(4 - 0.16);
    expect(p.angle).toBeLessThan(4.01);
  });

  it("comes out the same at 30, 60 and 120 pictures a second", () => {
    const ends = [30, 60, 120].map((hz) => {
      const p = new Pivot();
      run(p, 2.4, 0.2, hz);
      return p.angle;
    });
    expect(Math.max(...ends) - Math.min(...ends)).toBeLessThan(0.02);
  });

  it("starts from nothing again when it is set", () => {
    const p = new Pivot();
    run(p, 2, 0.1);
    p.set(-1);
    expect(p.angle).toBe(-1);
    expect(p.rate).toBe(0);
  });
});
