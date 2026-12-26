// The stick is read against the picture, not the court: up is always into the screen,
// whichever way the camera has turned.
import { describe, expect, it } from "vitest";
import { steerX, steerZ, swipeSide } from "../../src/input/steer";

describe("steering by the picture", () => {
  it("with the camera looking up the court, up is towards -z and right is +x", () => {
    expect(steerX(0, -1, 0)).toBeCloseTo(0, 6);
    expect(steerZ(0, -1, 0)).toBeCloseTo(-1, 6);
    expect(steerX(1, 0, 0)).toBeCloseTo(1, 6);
    expect(steerZ(1, 0, 0)).toBeCloseTo(0, 6);
  });

  it("with the camera turned half way round, both swap", () => {
    expect(steerX(0, -1, Math.PI)).toBeCloseTo(0, 6);
    expect(steerZ(0, -1, Math.PI)).toBeCloseTo(1, 6);
    expect(steerX(1, 0, Math.PI)).toBeCloseTo(-1, 6);
    expect(steerZ(1, 0, Math.PI)).toBeCloseTo(0, 6);
  });

  it("whichever way the camera looks, up is the way it looks and right is to its right", () => {
    for (let heading = -7; heading <= 7; heading += 0.37) {
      // The camera looks along (sin, -cos) and its right is (cos, sin).
      const lookX = Math.sin(heading);
      const lookZ = -Math.cos(heading);
      expect(steerX(0, -1, heading) * lookX + steerZ(0, -1, heading) * lookZ).toBeCloseTo(1, 6);
      expect(steerX(1, 0, heading) * Math.cos(heading) + steerZ(1, 0, heading) * Math.sin(heading)).toBeCloseTo(1, 6);
    }
  });

  it("keeps the strength of the push", () => {
    const x = steerX(0.3, -0.4, 1.1);
    const z = steerZ(0.3, -0.4, 1.1);
    expect(Math.sqrt(x * x + z * z)).toBeCloseTo(0.5, 6);
  });

  it("a flick to the right goes to the right of the picture", () => {
    expect(swipeSide(1, 0)).toBe(1);
    expect(swipeSide(-1, 0)).toBe(-1);
    expect(swipeSide(1, Math.PI)).toBe(-1);
    expect(swipeSide(-1, Math.PI)).toBe(1);
  });
});
