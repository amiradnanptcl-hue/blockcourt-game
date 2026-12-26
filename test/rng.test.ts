import { describe, expect, it } from "vitest";
import { createRng, nextFloat, nextU32 } from "../src/sim/rng";

describe("seeded generator", () => {
  it("gives the same sequence for the same seed", () => {
    const a = createRng(12345);
    const b = createRng(12345);
    for (let i = 0; i < 1000; i++) expect(nextU32(a)).toBe(nextU32(b));
  });

  it("gives different sequences for different seeds", () => {
    const a = createRng(1);
    const b = createRng(2);
    const same = Array.from({ length: 32 }, () => nextU32(a) === nextU32(b)).filter(Boolean).length;
    expect(same).toBeLessThan(2);
  });

  it("matches known values, so a change to the generator is caught", () => {
    const r = createRng(42);
    expect([nextU32(r), nextU32(r), nextU32(r)]).toEqual([2581720956, 1925393290, 3661312704]);
  });

  it("stays in [0, 1)", () => {
    const r = createRng(7);
    for (let i = 0; i < 10000; i++) {
      const f = nextFloat(r);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
    }
  });
});
