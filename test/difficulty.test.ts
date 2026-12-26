import { describe, expect, it } from "vitest";
import { crowd, RANDOM } from "./players";

// To see the numbers: BALANCE=1 npx vitest run test/difficulty.test.ts --silent=false --reporter=verbose
if (process.env["BALANCE"]) for (const ms of [RANDOM, 30, 60, 100, 150]) console.log(ms, JSON.stringify(crowd(ms)));

describe("Level 1 difficulty", () => {
  it("a player with rough timing clears it", () => {
    expect(crowd(100).cleared).toBeGreaterThan(0.8);
  });

  it("letting go at random almost never clears it", () => {
    expect(crowd(RANDOM).cleared).toBeLessThan(0.2);
  });

  it("aiming beats letting go at random by a wide margin", () => {
    expect(crowd(60).median).toBeGreaterThan(crowd(RANDOM).median * 1.8);
  });
});
