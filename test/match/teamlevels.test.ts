// That the levels of five a side are in order for a person who shoots well, and that Hard is hard.
import { describe, expect, it } from "vitest";
import { EASY_LEVEL, GOOD, HARD_LEVEL, MATCHES, MEDIUM_LEVEL, series } from "./teamSeries";

describe("the levels of five a side", () => {
  it("each is harder than the one before", () => {
    const easy = series(EASY_LEVEL, GOOD);
    const medium = series(MEDIUM_LEVEL, GOOD);
    const hard = series(HARD_LEVEL, GOOD);
    expect(easy.margin).toBeGreaterThan(medium.margin);
    expect(medium.margin).toBeGreaterThan(hard.margin);
    // On Hard a good player still wins now and then, but not most of the time.
    expect(hard.wins).toBeGreaterThanOrEqual(MATCHES * 0.1);
    expect(hard.wins).toBeLessThanOrEqual(MATCHES * 0.6);
  });
});
