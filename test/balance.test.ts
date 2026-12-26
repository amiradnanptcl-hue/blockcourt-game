import { describe, expect, it } from "vitest";
import { level1 } from "../src/levels/level1";
import { Game } from "../src/sim/game";
import { distanceToHoop } from "../src/sim/rules";
import { goodTicks, IDEAL_TICK, perfectTicks, windowScale } from "../src/sim/shot";

const rules = level1.rules;

/** Does a shot from this spot, this many ticks off, go in? */
function goesIn(spot: { x: number; z: number }, error: number): boolean {
  const g = new Game(1, { ...rules, spots: [spot] });
  g.act(1, 0);
  g.act(2, IDEAL_TICK + error);
  while (!g.state.last.settled) g.step();
  return g.state.last.made;
}

const sweep = rules.spots.map((spot) => {
  const scale = windowScale(distanceToHoop(spot.x, spot.z), 0);
  const row: { error: number; in: boolean }[] = [];
  for (let e = -34; e <= 27; e++) row.push({ error: e, in: goesIn(spot, e) });
  return { perfect: perfectTicks(scale), good: goodTicks(scale), row };
});

describe("physics decides, skill leads", () => {
  it("every perfect release goes in, from every spot", () => {
    for (const s of sweep) for (const r of s.row) if (Math.abs(r.error) <= s.perfect) expect(r.in).toBe(true);
  });

  it("a good release usually drops, but not always", () => {
    const good = sweep.flatMap((s) => s.row.filter((r) => Math.abs(r.error) > s.perfect && Math.abs(r.error) <= s.good));
    const share = good.filter((r) => r.in).length / good.length;
    expect(share).toBeGreaterThan(0.6);
    expect(share).toBeLessThan(0.95);
  });

  it("a poor release rarely drops, and a terrible one almost never", () => {
    const poor = sweep.flatMap((s) => s.row.filter((r) => Math.abs(r.error) > s.good * 1.15));
    expect(poor.filter((r) => r.in).length / poor.length).toBeLessThan(0.12);
  });
});
