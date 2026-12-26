// The sky and the light of a place.
import { Color, Scene } from "three";
import { describe, expect, it } from "vitest";
import { arenaMatch } from "../../src/levels/arenaMatch";
import { buildEnvironment } from "../../src/render/environment";

describe("the dark over the arena's lamps", () => {
  // A picture would be laid over the whole screen for every frame of a match, by a program that a phone has to make first.
  it("is one plain colour, all but black, and no picture", () => {
    const scene = new Scene();
    buildEnvironment(scene, arenaMatch);
    const dark = scene.background;
    expect(dark).toBeInstanceOf(Color);
    const { r, g, b } = (dark as Color).clone().convertLinearToSRGB();
    expect(Math.max(r, g, b)).toBeLessThan(0.08);
    expect(b).toBeGreaterThan(r);
  });
});
