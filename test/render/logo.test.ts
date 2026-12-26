import { Color } from "three";
import { describe, expect, it } from "vitest";
import { LOGO } from "../../src/brand";
import { LIT_WHITE, logoChunk, paintFor } from "../../src/render/logo";

/** The renderer's own film curve (three.js, ACESFilmicToneMapping) at an exposure of 1: what the screen shows of a colour. */
function shown(c: Color): Color {
  const v = [c.r / 0.6, c.g / 0.6, c.b / 0.6] as const;
  const by = (m: readonly (readonly [number, number, number])[], x: readonly number[]): number[] => m.map((r) => r[0] * x[0]! + r[1] * x[1]! + r[2] * x[2]!);
  const a = by([[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]], v);
  const fitted = a.map((x) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081));
  const out = by([[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]], fitted);
  return new Color(...(out.map((x) => Math.min(1, Math.max(0, x))) as [number, number, number]));
}

const shades = (a: Color, b: Color): number => {
  const p = a.clone().convertLinearToSRGB();
  const q = b.clone().convertLinearToSRGB();
  return 255 * Math.max(Math.abs(p.r - q.r), Math.abs(p.g - q.g), Math.abs(p.b - q.b));
};

describe("the logo", () => {
  it("runs from the supplied picture's red-orange to its amber, with its own white", () => {
    expect(LOGO.ground[0]).toBe("#fc6812");
    expect(LOGO.ground.at(-1)).toBe("#f6a41e");
    expect(LOGO.white).toBe("#f5fdff");
    expect(LOGO.ground).toHaveLength(5);
  });

  it("is one path of six closed shapes that fit inside a round badge", () => {
    expect(LOGO.mark.match(/M/g)).toHaveLength(6);
    expect(LOGO.mark.match(/z/g)).toHaveLength(6);
    expect(LOGO.reach).toBeGreaterThan(0.8);
    expect(LOGO.reach).toBeLessThan(0.9);
  });

  it("left alone, the film curve turns its orange yellow", () => {
    expect(shades(shown(new Color(LOGO.ground[0])), new Color(LOGO.ground[0]))).toBeGreaterThan(15);
  });

  it("on a lit thing painted for it, comes out in its own colours", () => {
    for (const colour of LOGO.ground) expect(shades(shown(paintFor(colour)), new Color(colour)), colour).toBeLessThan(15);
    // The blue in it is next to nothing, and all that is lost. Red and green are exact.
    for (const colour of LOGO.ground) {
      const got = shown(paintFor(colour)).convertLinearToSRGB();
      const want = new Color(colour).convertLinearToSRGB();
      expect(Math.abs(got.r - want.r) * 255, colour).toBeLessThan(1.5);
      expect(Math.abs(got.g - want.g) * 255, colour).toBeLessThan(1.5);
    }
  });

  it("asks for a white that paint can be, not one that glows", () => {
    const white = paintFor(LOGO.white, LIT_WHITE);
    expect(Math.max(white.r, white.g, white.b)).toBeLessThan(1.6);
    const seen = shown(white).convertLinearToSRGB();
    expect(seen.r * 255).toBeGreaterThan(215);
    expect(seen.b).toBeGreaterThan(seen.r);
  });

  it("gives a shader the same colours, either as they are or as paint", () => {
    const plain = logoChunk();
    const lit = logoChunk(paintFor);
    const first = new Color(LOGO.ground[0]);
    expect(plain).toContain(first.r.toFixed(4));
    expect(lit).toContain(paintFor(LOGO.ground[0]).g.toFixed(4));
    expect(plain).not.toBe(lit);
    for (const text of [plain, lit]) expect(text).not.toMatch(/NaN|undefined/);
  });
});
