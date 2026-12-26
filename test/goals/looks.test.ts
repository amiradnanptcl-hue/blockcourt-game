// What the stars open: looks for the ball, and how many stars each takes.
import { describe, expect, it } from "vitest";
import { SEASON_BALLS } from "../../src/season/looks";
import { isLook, lookOf, LOOKS, nextLook, opened, wornLook } from "../../src/goals/looks";
import { asTheRuleSays } from "../ui/rule";

describe("the looks of the ball", () => {
  it("begin with the one everybody has, and each after it takes more stars", () => {
    expect(LOOKS[0]!.stars).toBe(0);
    for (let i = 1; i < LOOKS.length; i++) expect(LOOKS[i]!.stars).toBeGreaterThan(LOOKS[i - 1]!.stars);
    // The first is there after two or three matches, and the next is never more than some fifteen matches off.
    expect(LOOKS[1]!.stars).toBeLessThanOrEqual(5);
    for (let i = 1; i < LOOKS.length; i++) expect(LOOKS[i]!.stars - LOOKS[i - 1]!.stars).toBeLessThanOrEqual(30);
  });

  it("have names and ids of their own", () => {
    expect(new Set(LOOKS.map((l) => l.id)).size).toBe(LOOKS.length);
    expect(new Set(LOOKS.map((l) => l.name)).size).toBe(LOOKS.length);
    for (const { name } of LOOKS) {
      expect(name).toBe(asTheRuleSays(name));
      expect(name.length).toBeLessThanOrEqual(9);
    }
  });

  it("tell which is next and how far off it is", () => {
    expect(nextLook(0)).toEqual({ look: LOOKS[1], left: LOOKS[1]!.stars });
    expect(nextLook(LOOKS[1]!.stars)?.look).toBe(LOOKS[2]);
    expect(nextLook(LOOKS[1]!.stars - 1)).toEqual({ look: LOOKS[1], left: 1 });
    expect(nextLook(LOOKS.at(-1)!.stars)).toBeNull();
  });

  it("say which have opened between one count of stars and the next", () => {
    expect(opened(0, 0)).toBeNull();
    expect(opened(LOOKS[1]!.stars - 1, LOOKS[1]!.stars)).toBe(LOOKS[1]);
    expect(opened(LOOKS[1]!.stars, LOOKS[1]!.stars + 1)).toBeNull();
    // If ever two should, the better of them.
    expect(opened(0, LOOKS[2]!.stars)).toBe(LOOKS[2]);
  });

  it("put on what was kept, and the plain one when that is not theirs or not known", () => {
    expect(wornLook("", 500)).toBe(LOOKS[0]);
    expect(wornLook("nonsense", 500)).toBe(LOOKS[0]);
    expect(wornLook(LOOKS[2]!.id, LOOKS[2]!.stars)).toBe(LOOKS[2]);
    expect(wornLook(LOOKS[2]!.id, LOOKS[2]!.stars - 1)).toBe(LOOKS[0]);
    expect(isLook(LOOKS[3]!.id)).toBe(true);
    expect(isLook("nonsense")).toBe(false);
    expect(lookOf(LOOKS[3]!.id)).toBe(LOOKS[3]);
  });

  it("shine by themselves wherever the leather is dark, so that the ball can be followed across a court", () => {
    const light = (hex: string): number => {
      const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
      return 0.21 * r + 0.72 * g + 0.07 * b;
    };
    const dark = [...LOOKS, ...SEASON_BALLS].filter((l) => l.paint.hide.every((c) => light(c) < 0.14));
    expect(dark.map((l) => l.id)).toEqual(expect.arrayContaining(["midnight", "lava", "neon"]));
    for (const { name, paint } of dark) expect(paint.seams + paint.cracks + paint.stars, name).toBeGreaterThanOrEqual(0.4);
  });

  it("are written in colours that can be read, and in shares from none to all", () => {
    for (const { id, paint, trail } of [...LOOKS, ...SEASON_BALLS]) {
      for (const colour of [...paint.hide, paint.seam, ...paint.light, ...Object.values(trail ?? {})]) expect(colour, id).toMatch(/^#[0-9a-f]{6}$/);
      for (const share of [paint.blend, paint.seams, paint.cracks, paint.stars, paint.polish]) {
        expect(share, id).toBeGreaterThanOrEqual(0);
        expect(share, id).toBeLessThanOrEqual(1);
      }
    }
  });
});
