// The colours the effects are drawn in: each side's own lights (src/levels/teams.ts), so what flies
// off the ball says whose it is, as the scoreboard does. An effect is laid over the finished picture
// and not lit by it, so its shader writes the page's own numbers, and what is mixed is already what
// the eye will see.
import { AddEquation, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, type ShaderMaterialParameters, Vector3 } from "three";
import type { TrailColours } from "../goals/looks";
import type { Glow } from "../levels/teams";

export function ink(hex: string): Vector3 {
  const n = Number.parseInt(hex.slice(1), 16);
  return new Vector3((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/** From the heart of a flame outwards. */
export interface Fire {
  readonly core: Vector3;
  readonly hot: Vector3;
  readonly edge: Vector3;
  readonly tail: Vector3;
}

/** Off the iron, whoever plays. */
export const IRON: Fire = { core: ink("#fffbe6"), hot: ink("#ffd23a"), edge: ink("#ff4a5c"), tail: ink("#c21cc4") };
/** The person's own side's, and the other's. `kindle` puts a team's lights into one, where whatever is burning already takes them up. */
export const OURS: Fire = { core: ink("#fffbe6"), hot: ink("#ffd23a"), edge: ink("#ff4a5c"), tail: ink("#c21cc4") };
export const THEIRS: Fire = { core: ink("#f2fffd"), hot: ink("#7af6e6"), edge: ink("#23a4ea"), tail: ink("#4a2cf0") };
/** What follows a ball the person's own side has thrown: the lights of their team, or the colours of the ball they have chosen. `trail` puts them in. */
export const TRAIL: Fire = { core: OURS.core.clone(), hot: OURS.hot.clone(), edge: OURS.edge.clone(), tail: OURS.tail.clone() };
/** Every flame goes out through the violet of the pages. */
const LAST = ink("#6a1cf0");
const WHITE = ink("#ffffff");

export function kindle(fire: Fire, glow: Glow): void {
  fire.core.copy(ink(glow.rim)).lerp(WHITE, 0.4);
  fire.hot.copy(ink(glow.top));
  fire.edge.copy(ink(glow.foot));
  fire.tail.copy(fire.edge).lerp(LAST, 0.55);
}

/** `colours` are the chosen ball's own, or null for one that has none. */
export function trail(colours: TrailColours | null): void {
  TRAIL.core.copy(colours ? ink(colours.core) : OURS.core);
  TRAIL.hot.copy(colours ? ink(colours.hot) : OURS.hot);
  TRAIL.edge.copy(colours ? ink(colours.edge) : OURS.edge);
  TRAIL.tail.copy(colours ? ink(colours.tail) : OURS.tail);
}

/** Under every effect lies a little of the dark that edges the letters and the marks on the floor. */
export const DARK = "vec3(0.07, 0.024, 0.227)";

/**
 * The basket is a few finger widths across from the back of the court, and fills the picture in a
 * replay. An effect keeps its true size close by and is drawn larger the further off it is.
 */
export const GROW_FROM = 6;
export const GROW = 0.125;
export const GROW_MOST = 2.6;
export const growth = (far: number): number => Math.min(Math.max(1 + (far - GROW_FROM) * GROW, 1), GROW_MOST);
export const GROWTH = /* glsl */ `
float growth(float far) { return clamp(1.0 + (far - ${GROW_FROM.toFixed(1)}) * ${GROW}, 1.0, ${GROW_MOST}); }`;

/**
 * A material for an effect. What its shader writes is already multiplied by how much of it there
 * is, and the fourth number says how much of the picture behind it is covered: none is light added
 * to the picture, all of it is paint. Between the two it shows on pale wood and in a dark hall alike.
 */
export function effectMaterial(from: Pick<ShaderMaterialParameters, "vertexShader" | "fragmentShader" | "uniforms" | "side">): ShaderMaterial {
  return new ShaderMaterial({
    ...from,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });
}
