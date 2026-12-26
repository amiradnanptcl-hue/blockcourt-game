// Whether five a side is a fair game for a person: the gate is that they win some and lose some.
// This is Medium. Easy is in ./teameasy.test.ts, and Hard in ./teamlevels.test.ts.
import { describe, expect, it } from "vitest";
import { fiveASide } from "../../src/levels/fiveASide";
import { CASUAL, DRIVER, GOOD, MATCHES, MEDIUM_LEVEL, series } from "./teamSeries";

describe("a person and four team-mates against the computer", () => {
  it("the levels on the menu are five a side, with the computer labelled as the computer", () => {
    expect(fiveASide.map((l) => l.rules.teamSize)).toEqual([5, 5, 5]);
    for (const l of fiveASide) {
      expect(l.label.startsWith("Computer")).toBe(true);
      expect(l.rules.skills[0]).toBeNull();
    }
  });

  it("a good player wins some and loses some on medium", () => {
    const { wins, passes } = series(MEDIUM_LEVEL, GOOD);
    expect(wins).toBeGreaterThanOrEqual(MATCHES * 0.35);
    expect(wins).toBeLessThanOrEqual(MATCHES * 0.85);
    expect(passes).toBeGreaterThan(2);
  });

  it("a casual player is in it on medium", () => {
    const { wins } = series(MEDIUM_LEVEL, CASUAL);
    expect(wins).toBeGreaterThanOrEqual(MATCHES * 0.15);
    expect(wins).toBeLessThanOrEqual(MATCHES * 0.7);
  });

  it("running at the basket every time is no certain win", () => {
    const { wins } = series(MEDIUM_LEVEL, DRIVER);
    expect(wins).toBeGreaterThanOrEqual(MATCHES * 0.2);
    expect(wins).toBeLessThanOrEqual(MATCHES * 0.8);
  });
});
