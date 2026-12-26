// What the bar of a shot says by its colour.
import { type Color, type Mesh, type ShaderMaterial, Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Meter, wordAt } from "../../src/render/meter";
import { Grade } from "../../src/sim/shot";

const IDEAL = 0.72;
const PERFECT = 0.04;
const GOOD = 0.1;

/** The colour of what is filled, with the needle there. */
function filled(fill: number, grade: number = Grade.None): Color {
  const meter = new Meter();
  meter.show(fill, IDEAL, PERFECT, GOOD, true, grade, 1 / 60, new Vector3(), new Vector3(1, 0, 0), new Quaternion(), 1);
  const mesh = meter.mesh as Mesh<never, ShaderMaterial>;
  return (mesh.material.uniforms["uFillColour"]?.value as Color).clone();
}
const redness = (c: Color): number => c.r - (c.g + c.b) / 2;

describe("the bar of a shot", () => {
  it("is pale on its way up, for there is nothing to say yet", () => {
    expect(redness(filled(0.1))).toBeLessThan(0.3);
    expect(filled(0.1).equals(filled(IDEAL - PERFECT))).toBe(true);
  });

  it("goes red once the gold is behind it: that is what too late looks like", () => {
    const past = [0.25, 0.5, 1].map((share) => redness(filled(IDEAL + PERFECT + share * (GOOD - PERFECT))));
    expect(redness(filled(IDEAL + PERFECT))).toBeLessThan(0.3);
    for (let i = 1; i < past.length; i++) expect(past[i]).toBeGreaterThan(past[i - 1] ?? 0);
    expect(past.at(-1)).toBeGreaterThan(0.6);
    // And red it stays.
    expect(redness(filled(1))).toBeCloseTo(past.at(-1) ?? 0, 5);
  });

  it("says how it was once the ball has gone, and nothing else", () => {
    // A good one, a little late, is not told off.
    expect(redness(filled(IDEAL + GOOD * 0.9, Grade.Good))).toBeLessThan(0.3);
    expect(filled(IDEAL + GOOD * 0.9, Grade.Good).equals(filled(IDEAL, Grade.Good))).toBe(true);
  });
});

describe("the word beside whoever let go", () => {
  const ACROSS = 390;
  const WIDE = 133;
  const at = (left: number, right: number): { x: number; side: number; from: number; to: number } => {
    const out = { x: 0, side: 0 };
    wordAt(left, right, WIDE, ACROSS, out);
    return { ...out, from: out.side < 0 ? out.x - WIDE : out.x, to: out.side < 0 ? out.x : out.x + WIDE };
  };

  it("is on their left, away from the thumb buttons, wherever there is room", () => {
    expect(at(150, 260)).toMatchObject({ x: 150, side: -1 });
    expect(at(WIDE, 240)).toMatchObject({ x: WIDE, side: -1 });
  });

  it("lies over their arm a little sooner than change sides", () => {
    expect(at(WIDE - 25, 200)).toMatchObject({ x: WIDE, side: -1 });
  });

  it("goes to their right where there is no room on the left", () => {
    expect(at(60, 180)).toMatchObject({ x: 180, side: 1 });
  });

  it("is all on the screen, however close the camera and wherever they are", () => {
    // Somebody at a lay-up, from close by, has too little on either side. It goes where it hides less of them.
    expect(at(98, 271)).toMatchObject({ x: ACROSS - WIDE, side: 1 });
    expect(at(98, 330)).toMatchObject({ x: WIDE, side: -1 });
    for (let left = -80; left <= 460; left += 7) {
      for (const wideAcross of [40, 110, 200, 300]) {
        const word = at(left, left + wideAcross);
        expect(word.from, `${left}, ${wideAcross}`).toBeGreaterThanOrEqual(0);
        expect(word.to, `${left}, ${wideAcross}`).toBeLessThanOrEqual(ACROSS);
      }
    }
  });
});
