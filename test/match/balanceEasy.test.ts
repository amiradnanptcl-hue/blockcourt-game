// Whether Easy is a fair game for a casual player, one against one. See ./balance.test.ts.
import { describe, expect, it } from "vitest";
import { BEGINNER, CASUAL, EASY_LEVEL, FIRST_STEP, series } from "./series";

/** Twice as many as the other levels get. Over 240 of them the casual player won 68%, but 34 of the first 40. */
const MATCHES = 80;

describe("somebody's first match ever", () => {
  it("is one they win more often than not", () => {
    expect(series(FIRST_STEP, BEGINNER, MATCHES / 2).won).toBeGreaterThanOrEqual(0.55);
  });
});

describe("a casual player on easy, at its hardest", () => {
  it("wins some and loses some", () => {
    const { won } = series(EASY_LEVEL, CASUAL, MATCHES);
    expect(won).toBeGreaterThanOrEqual(0.35);
    expect(won).toBeLessThanOrEqual(0.88);
  });

  it("does not gain by tapping for steals without timing them", () => {
    const patient = series(EASY_LEVEL, CASUAL, MATCHES);
    const grabby = series(EASY_LEVEL, { ...CASUAL, blindTaps: true }, MATCHES / 2);
    // A blind reach rarely finds the ball, and each miss leaves the way to the basket open.
    expect(grabby.reaches).toBeGreaterThan(100);
    expect(grabby.steals).toBeLessThan(grabby.reaches * 0.2);
    expect(grabby.margin).toBeLessThan(patient.margin);
  });
});
