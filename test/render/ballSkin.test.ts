// The ball: its seams, its eight panels, and the logo printed on it.
import { type Color, Material, ShaderLib, type Vector4 } from "three";
import { describe, expect, it } from "vitest";
import { LOGO } from "../../src/brand";
import { type BallPaint, LOOKS as BY_STARS } from "../../src/goals/looks";
import { SEASON_BALLS } from "../../src/season/looks";
import { ballMaterial, ballShape, fromSeam, PRINTS, SEAM_HALF } from "../../src/render/ballSkin";
import { paintFor } from "../../src/render/logo";
import { BALL_RADIUS } from "../../src/sim/constants";

const LOOKS = [...BY_STARS, ...SEASON_BALLS];

/** Directions spread evenly over a sphere. */
function* around(count: number): Generator<[number, number, number]> {
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * i + 1) / count;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.399963;
    yield [r * Math.cos(a), y, r * Math.sin(a)];
  }
}

describe("the ball", () => {
  it("has eight panels of about the same size", () => {
    // Two seams run right round it, crossing at the front and the back. The other two each close round one side of it.
    let end = 0;
    let all = 0;
    for (const [x, y, z] of around(20_000)) {
      all++;
      if (fromSeam(x, y, z).end) end++;
    }
    // Four panels lie at the sides, inside those two seams, and four between them.
    expect(end / all).toBeGreaterThan(0.42);
    expect(end / all).toBeLessThan(0.58);
  });

  it("knows how far any point of it is from a seam", () => {
    expect(fromSeam(0, 0, 1).gap).toBe(0);
    expect(fromSeam(0, 1, 0).gap).toBe(0);
    expect(fromSeam(1, 0, 0).gap).toBe(0);
    // Half way between the seam down the middle and the one at the side.
    const near = fromSeam(0.18, 0, Math.sqrt(1 - 0.18 * 0.18));
    expect(near.gap).toBe(0); // on the level seam
    expect(fromSeam(0.25, 0.5, Math.sqrt(1 - 0.0625 - 0.25)).gap).toBeGreaterThan(0.02);
  });

  it("prints the logo clear of every seam", () => {
    for (const print of PRINTS) {
      const [cx, cy, cz] = print.at;
      expect(Math.hypot(cx, cy, cz)).toBeCloseTo(1, 6);
      const reach = print.wide / 2 / BALL_RADIUS;
      // Any two directions at right angles to the middle of the print, and round its edge.
      const ux = [-cz, 0, cx].map((v) => v / Math.hypot(cz, cx)) as [number, number, number];
      const uy: [number, number, number] = [cy * ux[2] - cz * ux[1], cz * ux[0] - cx * ux[2], cx * ux[1] - cy * ux[0]];
      for (let i = 0; i < 72; i++) {
        const a = (i * Math.PI) / 36;
        const p = [0, 1, 2].map((k) => print.at[k]! + reach * (Math.cos(a) * ux[k]! + Math.sin(a) * uy[k]!)) as [number, number, number];
        const l = Math.hypot(...p);
        const { gap, end } = fromSeam(p[0] / l, p[1] / l, p[2] / l);
        expect(gap - SEAM_HALF, `${print.at} at ${i * 5} degrees`).toBeGreaterThan(0.0015);
        expect(end).toBe(print.end);
      }
    }
  });

  it("writes itself into the renderer's own shader, with the logo in its own colours", () => {
    const material = ballMaterial(null);
    expect(material).toBeInstanceOf(Material);
    const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
    material.onBeforeCompile(shader as never);
    expect(shader.vertexShader).toContain("vBall = position");
    expect(shader.fragmentShader.indexOf("diffuseColor.rgb = ")).toBeGreaterThan(shader.fragmentShader.indexOf("#include <map_fragment>"));
    expect(shader.fragmentShader.indexOf("normal = ballRelief")).toBeGreaterThan(shader.fragmentShader.indexOf("#include <normal_fragment_maps>"));
    for (const colour of LOGO.ground) expect(shader.fragmentShader).toContain(paintFor(colour).g.toFixed(4));
    expect(shader.fragmentShader).not.toMatch(/NaN|undefined/);
    expect(ballMaterial(null).customProgramCacheKey()).toBe(material.customProgramCacheKey());
  });

  /** The program a ball has for the look it wears, as the graphics chip would be given it. */
  const compiled = (material: ReturnType<typeof ballMaterial>) => {
    const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
    material.onBeforeCompile(shader as never);
    return shader;
  };
  const within = ({ cracks, stars }: BallPaint): boolean => cracks > 0 || stars > 0;

  it("puts on every look, and each of them is all in what the graphics chip is told", () => {
    const material = ballMaterial(null);
    const seen = new Set<string>();
    for (const { paint, name } of LOOKS) {
      material.wear(paint);
      const { uniforms } = compiled(material);
      const hide = uniforms["uHide"]!.value as Color[];
      expect(hide.map((c) => `#${c.getHexString()}`), name).toEqual([...paint.hide]);
      const ways = uniforms["uWays"]!.value as Vector4;
      expect([ways.x, ways.y, ways.z, ways.w], name).toEqual([paint.blend, paint.seams, paint.cracks, paint.stars]);
      seen.add(JSON.stringify([hide, ways, (uniforms["uLight"]!.value as Color[]).map((c) => c.getHex())]));
    }
    expect(seen.size).toBe(LOOKS.length);
  });

  // Cracks and stars are most of the work in it. The chip took longer over the ball than over anything else in the arena,
  // before the game could open, for looks that nobody begins with.
  it("has the cracks and the stars in its program only for the looks that have a light inside", () => {
    const material = ballMaterial(null);
    const kinds = new Set<string>();
    for (const { paint, name } of LOOKS) {
      material.wear(paint);
      const { fragmentShader } = compiled(material);
      for (const part of ["ballCrack", "ballStar", "ballCloud", "ballDice"]) expect(fragmentShader.includes(part), `${part} for ${name}`).toBe(within(paint));
      kinds.add(`${within(paint)} ${material.customProgramCacheKey()} ${fragmentShader}`);
    }
    // One program for all of either kind, and never one for the other.
    expect(kinds.size).toBe(2);
  });

  it("makes nothing again for another look of the same kind", () => {
    const material = ballMaterial(null);
    for (const kind of [false, true]) {
      const looks = LOOKS.filter(({ paint }) => within(paint) === kind);
      expect(looks.length).toBeGreaterThan(1);
      material.wear(looks[0]!.paint);
      const version = material.version;
      for (const { paint } of looks) material.wear(paint);
      expect(material.version).toBe(version);
    }
  });

  it("can have both its programs made ahead, and wears afterwards what it wore before", () => {
    const material = ballMaterial(null);
    for (const { paint, name } of LOOKS) {
      material.wear(paint);
      const worn = material.customProgramCacheKey();
      const asked: string[] = [];
      material.both(() => asked.push(material.customProgramCacheKey()));
      expect(new Set(asked).size, name).toBe(2);
      // The one it wears is the last the renderer hears of, so that it goes on with that.
      expect(asked.at(-1), name).toBe(worn);
      expect(material.customProgramCacheKey(), name).toBe(worn);
    }
  });

  it("is the ball it always was until another look is put on", () => {
    const material = ballMaterial(null);
    const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
    material.onBeforeCompile(shader as never);
    const [leather] = shader.uniforms["uHide"]!.value as Color[];
    expect(leather!.r).toBeCloseTo(0.62, 2);
    expect(leather!.g).toBeCloseTo(0.092, 2);
    expect(leather!.b).toBeCloseTo(0.0115, 2);
    const ways = shader.uniforms["uWays"]!.value as Vector4;
    expect(ways.lengthSq()).toBe(0);
  });

  it("is as large as the ball the game plays with", () => {
    const shape = ballShape();
    shape.computeBoundingSphere();
    expect(shape.boundingSphere!.radius).toBeCloseTo(BALL_RADIUS, 5);
    expect(shape.index!.count / 3).toBeLessThanOrEqual(1600);
  });
});
