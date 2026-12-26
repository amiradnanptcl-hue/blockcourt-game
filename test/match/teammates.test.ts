// That the four who play beside a person are worth having.
import { describe, expect, it } from "vitest";
import { TEAM_MEDIUM } from "../../src/levels/fiveASide";
import type { MatchRules } from "../../src/sim/match/rules";
import { STILL } from "./rules";
import { GOOD, MEDIUM_LEVEL, series } from "./teamSeries";

describe("team-mates", () => {
  it("help: with four statues for a team the same player is beaten far worse", () => {
    const statues: MatchRules = { ...MEDIUM_LEVEL, mates: [STILL, TEAM_MEDIUM] };
    const alone = series(statues, GOOD);
    const helped = series(MEDIUM_LEVEL, GOOD);
    expect(alone.against).toBeGreaterThan(helped.against + 2);
    expect(alone.margin).toBeLessThan(helped.margin - 2);
  });
});
