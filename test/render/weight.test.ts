// The spring in a player's legs: what stopping, turning and landing do to the hips, on its own.
import { describe, expect, it } from "vitest";
import { Weight } from "../../src/render/weight";

const FRAME = 1 / 60;
/** How far down the hips are, picture by picture. */
const run = (w: Weight, pictures: number, short: (t: number) => number, feet: (t: number) => number = () => 0, dt = FRAME): number[] =>
  Array.from({ length: pictures }, (_, i) => w.update(short(i * dt), feet(i * dt), 0, dt));
const most = (all: number[]): number => Math.max(...all);
/** A body behind its change of speed catches up with it like this: see `cast.ts`. */
const stop = (speed: number) => (t: number): number => speed * Math.exp(-6 * t);
/** The height of the feet in a jump of `top` metres, and nothing once it is over. */
const jump = (top: number) => (t: number): number => {
  const half = Math.sqrt((2 * top) / 9.81);
  return t < 2 * half ? Math.max(0, top - (9.81 / 2) * (t - half) ** 2) : 0;
};

describe("the weight in a player's legs", () => {
  it("is not felt standing still, nor at a steady run", () => {
    const w = new Weight();
    expect(most(run(w, 60, () => 0))).toBe(0);
  });

  it("goes down as somebody stops, more the faster they were, and comes up again", () => {
    const slow = run(new Weight(), 60, stop(1.5));
    const fast = run(new Weight(), 60, stop(4));
    expect(most(fast)).toBeGreaterThan(0.05);
    expect(most(fast)).toBeLessThan(0.14);
    expect(most(slow)).toBeLessThan(most(fast) * 0.6);
    // Within a tenth of a second or two, and gone again within one.
    expect(fast.indexOf(most(fast)) * FRAME).toBeLessThan(0.25);
    expect(fast.at(-1)).toBeLessThan(0.012);
  });

  it("goes down harder the higher the jump somebody comes down from, and not before they are down", () => {
    const low = run(new Weight(), 150, () => 0, jump(0.2));
    const high = run(new Weight(), 150, () => 0, jump(0.75));
    const landed = Math.ceil((2 * Math.sqrt((2 * 0.75) / 9.81)) / FRAME);
    expect(most(high.slice(0, landed - 1))).toBeLessThan(0.001);
    expect(most(high)).toBeGreaterThan(0.06);
    expect(most(high)).toBeLessThan(0.16);
    expect(most(low)).toBeLessThan(most(high) * 0.7);
    expect(high.at(-1)).toBeLessThan(0.01);
  });

  it("never lifts anybody off their feet, and is the same on a phone that draws a third as often", () => {
    for (const dt of [1 / 120, 1 / 60, 1 / 20, 1 / 8]) {
      const all = run(new Weight(), Math.round(1.5 / dt), stop(4), () => 0, dt);
      expect(Math.min(...all), `${dt}`).toBeGreaterThanOrEqual(0);
      expect(most(all), `${dt}`).toBeLessThan(0.16);
      if (dt < 0.06) expect(most(all), `${dt}`).toBeGreaterThan(0.045);
    }
  });

  it("tips over in its own time: not in one picture, but well within a fifth of a second, and hardly past where it is going", () => {
    for (const dt of [1 / 120, 1 / 60, 1 / 20]) {
      const w = new Weight();
      let was = 0;
      let quickest = 0;
      const all: number[] = [];
      for (let i = 0; i < 0.6 / dt; i++) {
        w.lean(0.17, 0, dt);
        quickest = Math.max(quickest, (w.x - was) / dt);
        was = w.x;
        all.push(w.x);
      }
      expect(quickest, `${dt}`).toBeLessThan(2.6);
      expect(all[Math.round(0.19 / dt)], `${dt}`).toBeGreaterThan(0.13);
      expect(most(all), `${dt}`).toBeLessThan(0.18);
      expect(all.at(-1), `${dt}`).toBeCloseTo(0.17, 2);
      expect(w.z).toBe(0);
    }
  });

  it("starts afresh when the picture cuts to another moment", () => {
    const w = new Weight();
    run(w, 6, stop(4));
    w.lean(0.1, 0.1, FRAME);
    expect(w.down).toBeGreaterThan(0.01);
    w.reset();
    expect([w.down, w.x, w.z]).toEqual([0, 0, 0]);
    expect(w.update(0, 0, 0, FRAME)).toBe(0);
  });
});
