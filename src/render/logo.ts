// The ATOSHI logo wherever the 3D scene shows it. Its shapes and colours are in src/brand.ts. This
// says how to paint them: in a shader, from the masks tools/art/brand.py makes, so an edge is as
// sharp as the screen can show however near it is; and on a canvas, from the path itself.
import { Color, Matrix3, Vector3 } from "three";
import { LOGO } from "../brand";
import { makeCanvas } from "./canvas";

// The renderer's film curve bends strong colours: the logo's orange, left alone, comes out yellow.
// These undo it, so that a lit surface shows the logo in its own colours. The numbers are the
// curve's own (three.js, ACESFilmicToneMapping), at the exposure of 1 every venue has.
const before = new Matrix3().set(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777).invert();
const after = new Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602).invert();

/** What goes into the curve for `y` to come out of it. */
function undo(y: number): number {
  const v = Math.min(0.98, Math.max(0, y));
  const a = 1 - 0.983729 * v;
  const b = 0.0245786 - 0.432951 * v;
  const c = -0.000090537 - 0.238081 * v;
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
}

/** The whitest a lit white may come out: any more and paint would seem to glow. */
export const LIT_WHITE = 0.78;

/** The paint that shows `colour` on the screen when the light on it is full. `most` holds back its brightest part. */
export function paintFor(colour: string, most = 1): Color {
  const c = new Color(colour);
  c.multiplyScalar(Math.min(1, most / Math.max(c.r, c.g, c.b, 1e-6)));
  const v = new Vector3(c.r, c.g, c.b).applyMatrix3(after);
  v.set(undo(v.x), undo(v.y), undo(v.z)).applyMatrix3(before).multiplyScalar(0.6);
  return new Color(Math.max(0, v.x), Math.max(0, v.y), Math.max(0, v.z));
}

const vec3 = (c: Color): string => `vec3( ${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)} )`;

/**
 * The logo for a shader. `paint` turns each of its colours into what the shader should use: left
 * out, they are used as they are, for a screen that glows. `paintFor` is for whatever is lit.
 */
export function logoChunk(paint?: (colour: string, most?: number) => Color): string {
  const ink = LOGO.ground.map((c) => vec3(paint ? paint(c) : new Color(c)));
  const turn = (LOGO.angle * Math.PI) / 180;
  const run = Math.cos(turn) + Math.sin(turn);
  const steps = ink.slice(1).map((c, i) => `\tc = mix( c, ${c}, clamp( t - ${i}.0, 0.0, 1.0 ) );`);
  return /* glsl */ `
// The logo's ground, 'at' running 0 to 1 each way from the top left corner of its square.
vec3 logoGround( vec2 at ) {
	float t = ${LOGO.ground.length - 1}.0 * dot( at, vec2( ${(Math.cos(turn) / run).toFixed(5)}, ${(Math.sin(turn) / run).toFixed(5)} ) );
	vec3 c = ${ink[0]};
${steps.join("\n")}
	return c;
}
const vec3 logoWhite = ${vec3(paint ? paint(LOGO.white, LIT_WHITE) : new Color(LOGO.white))};
// An edge one dot of the screen wide, whatever size it is drawn, out of a mask made for it.
float logoEdge( float v ) {
	return clamp( 0.5 + ( v - 0.5 ) / clamp( length( vec2( dFdx( v ), dFdy( v ) ) ), 0.02, 1.0 ), 0.0, 1.0 );
}
`;
}

/** The letters of each word in the mask sheet, as a share of the row they stand in: tools/art/arena_paint.py, WORD_HIGH. */
const WORD_HIGH = 0.58;

/** Words from the mask sheet, for a shader that has `uMarks` and the chunk above. */
export const WORD_CHUNK = /* glsl */ `
// How much ink there is 'p' metres from the middle of a word with letters 'high' metres tall. Row 0 is ATOSHI, row 1 is ARENA.
float wordInk( vec2 p, float high, float row ) {
	float tall = high / ${WORD_HIGH};
	vec2 c = vec2( p.x / ( 2.0 * tall ) + 0.5, 0.5 - p.y / tall );
	float on = step( 0.0, c.x ) * step( c.x, 1.0 ) * step( 0.0, c.y ) * step( c.y, 1.0 );
	return on * logoEdge( texture2D( uMarks, vec2( clamp( c.x, 0.0, 1.0 ), 1.0 - 0.5 * ( row + clamp( c.y, 0.01, 0.99 ) ) ) ).g );
}
// The mark, 'at' running 0 to 1 each way from the top left corner of its square.
float markInk( vec2 at ) {
	return logoEdge( texture2D( uMarks, vec2( at.x, 1.0 - at.y ) ).r );
}
`;

/** The whole logo on a canvas of its own, `size` pixels each way, with this share of its corners taken off. */
export function logoTile(size: number, corner = 0.2): HTMLCanvasElement {
  const [canvas, g] = makeCanvas(size, size);
  const turn = (LOGO.angle * Math.PI) / 180;
  const run = LOGO.size * (Math.cos(turn) + Math.sin(turn));
  const s = LOGO.size;
  const r = corner * s;
  g.scale(size / s, size / s);
  g.beginPath();
  g.moveTo(r, 0);
  g.arcTo(s, 0, s, s, r);
  g.arcTo(s, s, 0, s, r);
  g.arcTo(0, s, 0, 0, r);
  g.arcTo(0, 0, s, 0, r);
  const ground = g.createLinearGradient(0, 0, run * Math.cos(turn), run * Math.sin(turn));
  LOGO.ground.forEach((colour, i) => ground.addColorStop(i / (LOGO.ground.length - 1), colour));
  g.fillStyle = ground;
  g.fill();
  g.fillStyle = LOGO.white;
  g.fill(new Path2D(LOGO.mark));
  return canvas;
}
