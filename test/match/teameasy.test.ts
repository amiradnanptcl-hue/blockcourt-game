// Easy, where everybody starts: somebody new to it has to be able to win.
import { describe, expect, it } from "vitest";
import { BEGINNER, CASUAL, EASY_LEVEL, FIRST_STEP, MATCHES, NEWCOMER, RESTING, series } from "./teamSeries";

describe("the first step of easy", () => {
  // On the Easy there was before the steps, this beginner won 2 of 40 and the newcomer 11.
  it("somebody who has never played wins about as often as they lose", () => {
    const { wins, margin } = series(FIRST_STEP, BEGINNER);
    expect(wins).toBeGreaterThanOrEqual(MATCHES * 0.4);
    expect(margin).toBeGreaterThan(-1.5);
  });

  it("somebody who has played a little wins most of the time, and soon moves up", () => {
    expect(series(FIRST_STEP, NEWCOMER).wins).toBeGreaterThanOrEqual(MATCHES * 0.75);
  });
});

describe("five a side on easy, at its hardest", () => {
  it("somebody new to it, half a second late, wins some and loses some", () => {
    const { wins } = series(EASY_LEVEL, NEWCOMER);
    expect(wins).toBeGreaterThanOrEqual(MATCHES * 0.25);
    expect(wins).toBeLessThanOrEqual(MATCHES * 0.75);
  });

  it("a casual player wins more than they lose", () => {
    expect(series(EASY_LEVEL, CASUAL).wins).toBeGreaterThanOrEqual(MATCHES * 0.5);
  });

  it("and is still in it with the thumb off the stick in defence", () => {
    expect(series(EASY_LEVEL, RESTING).wins).toBeGreaterThanOrEqual(MATCHES * 0.35);
  });
});
