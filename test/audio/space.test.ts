import { describe, expect, it } from "vitest";
import { echo } from "../../src/audio/space";

const RATE = 24000;
const power = (x: Float32Array, from: number, to: number): number => {
  let sum = 0;
  for (let i = Math.floor(from * RATE); i < Math.floor(to * RATE); i++) sum += x[i]! ** 2;
  return sum / ((to - from) * RATE);
};

describe("the echo of a place", () => {
  it("is the same every time", () => {
    expect(echo("arena", RATE)).toEqual(echo("arena", RATE));
  });

  it("starts a moment after the sound, then dies away steadily", () => {
    const [left] = echo("arena", RATE);
    expect(power(left, 0, 0.01)).toBe(0);
    expect(power(left, 0.1, 0.2)).toBeGreaterThan(4 * power(left, 0.4, 0.5));
    expect(power(left, 0.4, 0.5)).toBeGreaterThan(2 * power(left, 0.8, 0.9));
    expect(Math.abs(left[left.length - 1]!)).toBeLessThan(1e-3);
  });

  it("reaches the two ears differently", () => {
    const [left, right] = echo("arena", RATE);
    let same = 0;
    for (let i = 0; i < left.length; i++) same += left[i]! * right[i]!;
    expect(Math.abs(same) / Math.sqrt(power(left, 0, 1) * power(right, 0, 1)) / RATE).toBeLessThan(0.35);
  });

  it("is far shorter in the street than in the hall", () => {
    expect(echo("street", RATE)[0].length).toBeLessThan(0.5 * echo("arena", RATE)[0].length);
  });

  it("is faintest at the beach, which has no walls", () => {
    const all = (space: "street" | "beach"): number => echo(space, RATE)[0].reduce((sum, v) => sum + v * v, 0);
    expect(all("beach")).toBeLessThan(0.4 * all("street"));
  });
});
