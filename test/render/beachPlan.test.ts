import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { beachMatch } from "../../src/levels/beachMatch";
import { DRY, LAMP, shoreAt, SLAB_X, SLAB_Z, SUN, wayTo } from "../../src/render/beachPlan";
import { RUN_UP } from "../../src/render/beachSea";

const paint = readFileSync("tools/art/beach_paint.py", "utf8");

describe("the beach's plan", () => {
  test("the sun is drawn where its glow was painted", () => {
    const [round, up] = paint.match(/^SUN = \((-?[\d.]+), (-?[\d.]+)\)/m)!.slice(1).map(Number);
    expect(SUN).toEqual({ round, up });
  });

  test("the lamp that stands in for the sun shines from where the plan says", () => {
    const way = wayTo(LAMP);
    const from = beachMatch.light.sunFrom;
    const long = Math.hypot(...from);
    for (let i = 0; i < 3; i++) expect(from[i]! / long).toBeCloseTo(way[i]!, 3);
  });

  test("nought is north, out to sea, and it grows to the right", () => {
    expect(wayTo({ round: 0, up: 0 })[2]).toBeCloseTo(-1);
    expect(wayTo({ round: 90, up: 0 })[0]).toBeCloseTo(1);
    expect(wayTo({ round: 0, up: 90 })[1]).toBeCloseTo(1);
  });

  test("no wave reaches the court, or the sand that is drawn as always dry", () => {
    // The longest a wave runs, with the ragged edge it has.
    const longest = RUN_UP + 0.5;
    for (let x = -130; x <= 130; x++) expect(shoreAt(x) + longest).toBeLessThan(DRY - 1);
    expect(DRY).toBeLessThan(-SLAB_Z);
    expect(SLAB_X).toBeGreaterThan(7.5);
  });
});
