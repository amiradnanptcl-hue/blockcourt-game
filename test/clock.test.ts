import { describe, expect, it } from "vitest";
import { advanceClock, createClock } from "../src/sim/clock";

function totalSteps(frames: number[]): number {
  const c = createClock();
  return frames.reduce((n, ms) => n + advanceClock(c, ms), 0);
}

describe("fixed-step clock", () => {
  it("runs 120 steps for one second at any frame rate", () => {
    expect(totalSteps(Array(60).fill(1000 / 60))).toBe(120);
    expect(totalSteps(Array(120).fill(1000 / 120))).toBe(120);
    expect(totalSteps(Array(30).fill(1000 / 30))).toBe(120);
    expect(totalSteps(Array(90).fill(1000 / 90))).toBe(120);
  });

  it("does not drift over ten minutes at 60 frames a second", () => {
    expect(totalSteps(Array(36000).fill(1000 / 60))).toBe(72000);
  });

  it("clamps a long pause instead of running thousands of catch-up steps", () => {
    const c = createClock(250);
    expect(advanceClock(c, 10_000)).toBe(30);
  });

  it("ignores negative or missing frame times", () => {
    const c = createClock();
    expect(advanceClock(c, -5)).toBe(0);
    expect(advanceClock(c, Number.NaN)).toBe(0);
  });

  it("keeps alpha in [0, 1)", () => {
    const c = createClock();
    for (let i = 0; i < 500; i++) {
      advanceClock(c, 7 + (i % 13));
      expect(c.alpha).toBeGreaterThanOrEqual(0);
      expect(c.alpha).toBeLessThan(1);
    }
  });
});
