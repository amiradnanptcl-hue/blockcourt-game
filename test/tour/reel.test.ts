// What a scene is wound back with. It has to end up exactly where the scene began, however long it went on for.
import { describe, expect, it } from "vitest";
import { packCommand } from "../../src/sim/match/command";
import type { MatchState } from "../../src/sim/match/state";
import { KEPT, Reel } from "../../src/tour/reel";
import { Tour } from "../../src/tour/tour";

/** A match with the ball in play, and somebody who runs up the court with it. */
function played(steps: number): { reel: Reel; from: MatchState; seen: number[]; s: MatchState; match: Tour["match"] } {
  const { match } = new Tour();
  const reel = new Reel(match);
  const from = match.snapshot();
  const seen = [match.state.players[0]?.z ?? 0];
  reel.begin();
  for (let i = 0; i < steps; i++) {
    match.setCommand(0, packCommand(0, -5, false, 0, 0));
    match.step();
    match.events.count = 0;
    reel.keep();
    seen.push(match.state.players[0]?.z ?? 0);
  }
  return { reel, from, seen, s: match.state, match };
}

describe("winding a scene back", () => {
  it("ends exactly where the scene began", () => {
    for (const steps of [0, 1, 50, 333, 5000]) {
      const { reel, from, match } = played(steps);
      reel.show(0);
      expect(match.snapshot(), `${steps} steps`).toEqual(from);
    }
  });

  it("starts from where it has got to, to within a few steps", () => {
    for (const steps of [50, 333, 5000]) {
      const { reel, seen, s } = played(steps);
      reel.show(1);
      const z = s.players[0]?.z ?? 0;
      const last = seen.length - 1;
      // The longer it has gone on for, the further apart the pictures of it.
      const within = seen.slice(Math.max(0, last - Math.max(8, steps / 20)));
      expect(within, `${steps} steps`).toContain(z);
    }
  });

  it("goes through everything between, and never the other way", () => {
    const { reel, s } = played(260);
    let last = Number.POSITIVE_INFINITY;
    let moved = 0;
    for (let share = 1; share >= 0; share -= 0.02) {
      reel.show(share);
      expect(s.tick).toBeLessThanOrEqual(last);
      if (s.tick < last) moved++;
      last = s.tick;
    }
    expect(moved).toBeGreaterThan(40);
  });

  it("takes no more room for a scene that somebody never gets on with", () => {
    const { reel } = played(20000);
    expect(reel.kept).toBeLessThanOrEqual(KEPT);
    expect(reel.kept).toBeGreaterThanOrEqual(KEPT / 2);
  });

  it("knows how long what it holds was, in steps", () => {
    const { reel } = played(400);
    expect(reel.steps).toBe(400);
    reel.begin();
    expect(reel.steps).toBe(0);
    expect(reel.kept).toBe(1);
  });
});
