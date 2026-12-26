// Whether one against one is a fair game for a person: they are to win
// some and lose some. A scripted stand-in plays whole matches, so these take a few seconds.
// Easy has a file of its own, ./balanceEasy.test.ts, so that the two can run side by side.
import { describe, expect, it } from "vitest";
import { EASY_LEVEL, GOOD, HARD_LEVEL, MEDIUM_LEVEL, series } from "./series";

/** Close matches swing a lot: enough of them to tell a level that is off from a bad day. */
const MATCHES = 40;

describe("a person against the computer", () => {
  it("a good player wins some and loses some on medium", () => {
    const { won } = series(MEDIUM_LEVEL, GOOD, MATCHES);
    expect(won).toBeGreaterThanOrEqual(0.3);
    expect(won).toBeLessThanOrEqual(0.85);
  });

  it("and can still beat hard now and then", () => {
    const { won } = series(HARD_LEVEL, GOOD, MATCHES);
    expect(won).toBeGreaterThanOrEqual(0.05);
    expect(won).toBeLessThanOrEqual(0.5);
  });

  it("each level is harder than the one before", () => {
    const easy = series(EASY_LEVEL, GOOD, MATCHES).margin;
    const medium = series(MEDIUM_LEVEL, GOOD, MATCHES).margin;
    const hard = series(HARD_LEVEL, GOOD, MATCHES).margin;
    expect(easy).toBeGreaterThan(medium);
    expect(medium).toBeGreaterThan(hard);
  });
});
