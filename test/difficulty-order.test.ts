import { expect, it } from "vitest";
import { crowd } from "./players";

it("better timing always scores more", () => {
  const medians = [30, 60, 100, 150].map((ms) => crowd(ms).median);
  expect([...medians].sort((a, b) => b - a)).toEqual(medians);
  expect(new Set(medians).size).toBe(4);
});
