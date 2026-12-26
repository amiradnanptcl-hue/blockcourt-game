// What the ball looks like: eight panels of pebbled leather, the black seams between them, and the
// ATOSHI logo printed on it. All of it is worked out on the graphics chip for each dot of the screen
// from where that dot is on the ball, so it is as sharp in the shooter's hands as it is across the
// court, and nothing is downloaded or painted at the start but one small mask of the logo's mark.
// The looks that stars open (goals/looks.ts) are the same ball in other numbers: another leather,
// seams that shine, cracks with a fire in them, a sky full of stars, or gold.
import { CanvasTexture, Color, MeshStandardMaterial, NoColorSpace, SphereGeometry, type Texture, Vector4 } from "three";
import { LOGO } from "../brand";
import { type BallPaint, LOOKS } from "../goals/looks";
import { BALL_RADIUS } from "../sim/constants";
import { makeCanvas } from "./canvas";
import { logoChunk, paintFor } from "./logo";

// The ball faces +z with y up. One seam runs round it upright (x = 0) and one level (y = 0). The other
// two each close round one side: they come nearest to the upright one where they cross the level one,
// SIDE from it, and bend away above and below.
export const SIDE = 0.36;
export const BEND = 0.5;
/** Half the width of a seam, in metres. */
export const SEAM_HALF = 0.0028;

/** How far a place on the ball (a direction, one long) is from the nearest seam, in metres, and whether it is on one of the four panels at the sides. */
export function fromSeam(x: number, y: number, z: number): { gap: number; end: boolean } {
  const bow = Math.sqrt(SIDE * SIDE + BEND * y * y);
  const off = bow - Math.abs(x);
  // How fast `off` changes along the ball's own surface.
  const sx = -Math.sign(x);
  const sy = (BEND * y) / bow;
  const out = sx * x + sy * y;
  const slope = Math.hypot(sx - out * x, sy - out * y, out * z);
  return { gap: Math.min(Math.abs(x), Math.abs(y), Math.abs(off) / Math.max(slope, 1e-6)) * BALL_RADIUS, end: off < 0 };
}

export interface Print {
  /** The middle of it, as a direction from the middle of the ball. */
  at: readonly [number, number, number];
  /** Metres across. */
  wide: number;
  /** On one of the panels at the sides. */
  end: boolean;
}
const toward = (x: number, y: number, z: number): [number, number, number] => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};
/** One on a front panel, which turning the ball half round either way puts on all four, and one on the upper panel at each side. */
export const PRINTS: readonly [Print, Print] = [
  { at: toward(0.262, 0.56, 0.786), wide: 0.048, end: false },
  { at: toward(0.9, 0.43, 0), wide: 0.07, end: true },
];

const CLASSIC = (LOOKS[0] as (typeof LOOKS)[number]).paint;

const f = (n: number): string => n.toFixed(5);
const v3 = (v: readonly [number, number, number]): string => `vec3( ${v.map(f).join(", ")} )`;

const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vBall;
uniform sampler2D uMark;
uniform vec3 uHide[ 3 ];
uniform vec3 uSeam;
uniform vec3 uLight[ 2 ];
uniform vec4 uWays; // how far one colour runs into the next, and how much the seams, the cracks and the stars shine
uniform float uPolish;
float ballHigh = 0.0;
float ballSheen = 0.6;
float ballBare = 1.0; // where there is neither seam nor print
vec3 ballGlow = vec3( 0.0 );
float ballFar = 0.0; // 1 where the ball is only a few dots wide
${logoChunk(paintFor)}
// The grain of the leather: small round bumps that run every way, from 0 to 1.
float ballGrain( vec3 p ) {
	vec3 w = sin( p + 1.7 * sin( p.yzx * 0.77 + p.zxy ) );
	return 0.5 + 0.5 * clamp( ( w.x * w.y + w.y * w.z + w.z * w.x ) * 0.9, -1.0, 1.0 );
}
// The normal tilted by how the height changes from dot to dot.
vec3 ballRelief( vec3 at, vec3 n, float high ) {
	vec3 dx = dFdx( at );
	vec3 dy = dFdy( at );
	vec3 r1 = cross( dy, n );
	vec3 r2 = cross( n, dx );
	float det = dot( dx, r1 );
	return normalize( abs( det ) * n - sign( det ) * ( dFdx( high ) * r1 + dFdy( high ) * r2 ) );
}
`;

/** What only the looks with a light inside them need: a sky full of stars, and cracks with a fire under them. Most of the work is in here. */
const WITHIN_HEAD = /* glsl */ `
// Clouds, from 0 to 1: large ones with smaller ones along their edges.
float ballCloud( vec3 p ) {
	p += 0.7 * sin( p.zxy * 1.7 + 0.7 ) + 0.22 * sin( p.yzx * 5.3 + 2.1 );
	return 0.42 * ballGrain( p ) + 0.29 * ballGrain( p.yzx * 2.3 + 4.1 ) + 0.18 * ballGrain( p.zxy * 5.1 + 1.9 ) + 0.11 * ballGrain( p * 11.0 );
}
// Three numbers from 0 to 1 that go by which cell it is. Without a sine in it, which some phones round off.
vec3 ballDice( vec3 cell ) {
	vec3 q = fract( cell * vec3( 0.1031, 0.1030, 0.0973 ) );
	q += dot( q, q.yxz + 33.33 );
	return fract( ( q.xxy + q.yxx ) * q.zyx );
}
// How far it is from being as near to one of the points strewn about as to another: nought along a crack.
float ballCrack( vec3 p ) {
	vec3 cell = floor( p );
	vec3 at = p - cell;
	float one = 9.0;
	float two = 9.0;
	for ( int i = 0; i < 27; i ++ ) {
		vec3 o = vec3( float( i % 3 ), float( ( i / 3 ) % 3 ), float( i / 9 ) ) - 1.0;
		vec3 to = o + 0.12 + 0.76 * ballDice( cell + o ) - at;
		float far = dot( to, to );
		two = min( two, max( one, far ) );
		one = min( one, far );
	}
	return sqrt( two ) - sqrt( one );
}
// How bright a star is there, with one star somewhere in each cell. Few of them are large.
float ballStar( vec3 p, float dots ) {
	vec3 cell = floor( p );
	vec3 dice = ballDice( cell );
	float wide = 0.05 + 0.2 * dice.x * dice.x;
	return ( 1.0 - smoothstep( 0.2 * wide, wide + dots, length( p - cell - 0.3 - 0.4 * dice ) ) ) * wide / ( wide + dots );
}
`;

const WITHIN = /* glsl */ `	if ( uWays.w > 0.0 ) {
		// clouds of the three colours with light in the thick of them, and stars in front
		float thick = ballCloud( d * 1.9 + 1.3 );
		float warm = ballCloud( d.zxy * 2.3 + 5.1 );
		vec3 sky = mix( uHide[ 0 ], uHide[ 1 ], smoothstep( 0.3, 0.66, thick ) );
		sky = mix( sky, uHide[ 2 ], smoothstep( 0.42, 0.72, warm ) * smoothstep( 0.32, 0.62, thick ) );
		leather = mix( leather, sky, uWays.w );
		float far = dots / ${f(BALL_RADIUS)};
		float stars = ballStar( d * 9.0, far * 9.0 ) + 0.8 * ballStar( d.yzx * 15.0 + 3.7, far * 15.0 ) + 0.5 * ballStar( d.zxy * 26.0 + 1.1, far * 26.0 );
		ballGlow += uWays.w * ( sky * ( 0.35 + 1.1 * smoothstep( 0.5, 0.75, thick ) ) + stars * 1.9 * mix( uLight[ 0 ], uLight[ 1 ], warm ) );
	}
	if ( uWays.z > 0.0 ) {
		// a crust with a fire under it: hottest in the middle of a crack, and a glow at either side. They bend, and
		// are wide in one place and all but closed in another, as cracks are
		float crack = ballCrack( d * 2.7 + 0.16 * sin( d.yzx * 7.0 + 1.0 ) + 0.05 * sin( d.zxy * 23.0 ) + 0.2 );
		float heat = ballCloud( d * 2.2 + 3.0 );
		float wide_ = ( 0.008 + 0.07 * smoothstep( 0.4, 0.8, heat ) ) * uWays.z;
		float soft = max( 0.03, 9.0 * dots / ${f(BALL_RADIUS)} );
		float open = 1.0 - smoothstep( wide_, wide_ + soft, crack );
		leather *= 1.0 - 0.6 * uWays.z * open;
		vec3 fire = mix( uLight[ 1 ], uLight[ 0 ], open * smoothstep( 0.3, 0.6, heat ) );
		ballGlow += uWays.z * ( open * 1.35 * fire + ( 0.15 + 0.7 * heat ) * exp( -6.5 * crack ) * uLight[ 1 ] );
	}
`;

/** The colour of a dot of the ball, for a look that has a light inside it or for one that has none. */
const fragmentColour = (light: boolean): string => /* glsl */ `
{
	vec3 d = normalize( vBall );
	float dots = max( 0.6 * length( fwidth( vBall ) ), 1e-5 ); // metres of the ball to a dot of the screen
	// how far the nearest seam is: fromSeam above, line for line
	float bow = sqrt( ${f(SIDE * SIDE)} + ${f(BEND)} * d.y * d.y );
	float off = bow - abs( d.x );
	vec3 slope = vec3( - sign( d.x ), ${f(BEND)} * d.y / bow, 0.0 );
	slope -= d * dot( slope, d );
	float gap = min( min( abs( d.x ), abs( d.y ) ), abs( off ) / max( length( slope ), 1e-4 ) ) * ${f(BALL_RADIUS)};
	float seam = clamp( ( ${f(SEAM_HALF)} - gap ) / dots + 0.5, 0.0, 1.0 ) - clamp( ( ${f(-SEAM_HALF)} - gap ) / dots + 0.5, 0.0, 1.0 );
	// the print: every panel but the lower ones at the sides, by turning the ball until it is the one the print is given for
	bool side_ = off < 0.0;
	vec3 q = d;
	if ( side_ ? q.x < 0.0 : q.z < 0.0 ) q.xz = - q.xz;
	if ( ! side_ && q.y < 0.0 ) q.xy = - q.xy;
	vec3 middle = side_ ? ${v3(PRINTS[1].at)} : ${v3(PRINTS[0].at)};
	float wide = side_ ? ${f(PRINTS[1].wide)} : ${f(PRINTS[0].wide)};
	vec3 up = normalize( vec3( 0.0, 1.0, 0.0 ) - middle * middle.y );
	vec2 at = vec2( dot( q, cross( up, middle ) ), dot( q, up ) ) * ${f(BALL_RADIUS)} / max( dot( q, middle ), 0.2 );
	float print = clamp( ( 0.5 * wide - length( at ) ) / dots + 0.5, 0.0, 1.0 );
	vec2 square = clamp( vec2( at.x, - at.y ) / wide + 0.5, 0.0, 1.0 );
	float mark = texture2D( uMark, vec2( square.x, 1.0 - square.y ) ).r;
	// near to, the bumps of the leather show; further off, only what they come to on average
	float near = 1.0 - smoothstep( 0.0005, 0.0016, dots );
	ballFar = smoothstep( 0.03, 0.13, dots / ${f(BALL_RADIUS)} );
	float grain = mix( 0.5, ballGrain( vBall * 2300.0 ), near );
	float worn = 0.95 + 0.1 * ballGrain( vBall * 34.0 + 2.0 );
	// every other panel is in the second colour, or else the three run into each other from the top of the ball to its foot
	vec3 leather = mix( uHide[ 0 ], uHide[ 1 ], step( 0.0, d.x * d.y * off ) );
	vec3 run = mix( mix( uHide[ 1 ], uHide[ 0 ], smoothstep( 0.0, 0.8, d.y ) ), uHide[ 2 ], smoothstep( 0.0, 0.8, - d.y ) );
	leather = mix( leather, run, uWays.x );
	vec3 light = mix( uLight[ 1 ], uLight[ 0 ], smoothstep( -0.7, 0.7, d.y ) );
${light ? WITHIN : ""}	leather *= worn;
	vec3 inks = mix( logoGround( square ), logoWhite, mark );
	vec3 c = mix( leather, inks, print * 0.97 ) * ( 0.76 + 0.48 * grain );
	c *= 1.0 - 0.35 * ( 1.0 - smoothstep( ${f(SEAM_HALF)}, ${f(SEAM_HALF + 0.0028)}, gap ) ); // the panels roll down into the seams
	diffuseColor.rgb = mix( c, uSeam * ( 1.0 - 0.7 * uWays.y ), seam );
	ballBare = ( 1.0 - print ) * ( 1.0 - seam );
	// the print keeps its own colours whatever is round it
	ballGlow *= ( 1.0 - 0.97 * print ) * ( 1.0 - seam );
	ballGlow += uWays.y * light * ( 1.9 * seam + 0.5 * exp( - gap / 0.0042 ) * ( 1.0 - seam ) * ( 1.0 - 0.8 * print ) );
	ballHigh = ( 0.00022 * grain - 0.0012 * ( 1.0 - smoothstep( 0.3 * ${f(SEAM_HALF)}, 1.8 * ${f(SEAM_HALF)}, gap ) ) ) * near;
	ballSheen = mix( mix( mix( 0.62, 0.3, uPolish ), 0.5, print ), 0.8, seam );
}
`;

/**
 * Polished metal shows what is round it: a bright sky over a dark ground. And whatever shines is brighter at the
 * rim, where the eye looks along it. The smaller the ball is on the screen, the more of it is rim: a dark one has
 * to be as easy to follow across the court as the orange one. One that is full of cracks or stars has light enough.
 */
const FRAGMENT_LIGHT = /* glsl */ `
{
	vec3 eye = normalize( vViewPosition );
	float edge = 1.0 - clamp( dot( normal, eye ), 0.0, 1.0 );
	float rim = edge * edge * edge;
	float shines = clamp( uWays.y + uWays.z + uWays.w, 0.0, 1.0 );
	float full = max( uWays.z, uWays.w );
	float beacon = 1.6 * sqrt( uWays.y ) * ( 1.0 - 0.75 * full ) + 0.3 * full;
	ballGlow += mix( 0.5 * shines * rim, beacon * edge, ballFar ) * mix( uLight[ 1 ], uLight[ 0 ], 0.5 + 0.5 * ballFar * normal.y );
	if ( uPolish > 0.0 ) {
		vec3 to = reflect( - eye, normal );
		float sky = smoothstep( -0.1, 0.85, to.y );
		float ground = smoothstep( -0.05, -0.9, to.y );
		float lamp = pow( clamp( dot( to, vec3( 0.36, 0.76, 0.54 ) ), 0.0, 1.0 ), 60.0 );
		vec3 shine = uLight[ 0 ] * ( 0.95 * sky + 2.4 * lamp ) + uLight[ 1 ] * ( 0.5 * ground + 0.7 * rim );
		ballGlow += uPolish * ballBare * shine;
		diffuseColor.rgb *= 1.0 - 0.45 * uPolish * ballBare;
	}
	totalEmissiveRadiance += ballGlow;
}
`;

interface Shader {
  uniforms: Record<string, { value: unknown }>;
  vertexShader: string;
  fragmentShader: string;
}

function after(source: string, mark: string, added: string): string {
  if (!source.includes(mark)) throw new Error(`The renderer's shader has no ${mark} for the ball to follow`);
  return source.replace(mark, `${mark}\n${added}`);
}

/** The logo's mark, white on black, for the ball's own shader to colour. */
export function markMask(size = 256): Texture {
  const [canvas, g] = makeCanvas(size, size);
  g.fillStyle = "#000000";
  g.fillRect(0, 0, size, size);
  g.scale(size / LOGO.size, size / LOGO.size);
  g.fillStyle = "#ffffff";
  g.fill(new Path2D(LOGO.mark));
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = NoColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * The ball's surface, and whichever look it wears. It has two programs: a short one, and a long one for the looks with
 * a light inside them. A laptop on its battery took 1.7 seconds to make the long one, and nobody begins with such a ball.
 */
export class BallMaterial extends MeshStandardMaterial {
  /** What the shader is told, here from the beginning so that a look can be put on before the shader is made or long after. */
  private readonly told;
  /** Whether the look has a light inside it. */
  private light = false;

  /** `mark` is the mask above. */
  constructor(mark: Texture | null, paint: BallPaint) {
    super({ roughness: 1, metalness: 0 });
    this.told = {
      uMark: { value: mark },
      uHide: { value: [new Color(), new Color(), new Color()] },
      uSeam: { value: new Color() },
      uLight: { value: [new Color(), new Color()] },
      uWays: { value: new Vector4() },
      uPolish: { value: 0 },
    };
    this.wear(paint);
  }

  override onBeforeCompile = (shader: Shader): void => {
    Object.assign(shader.uniforms, this.told);
    let v = after(shader.vertexShader, "#include <common>", "varying vec3 vBall;");
    v = after(v, "#include <begin_vertex>", "vBall = position;");
    shader.vertexShader = v;
    let s = after(shader.fragmentShader, "#include <common>", this.light ? FRAGMENT_HEAD + WITHIN_HEAD : FRAGMENT_HEAD);
    s = after(s, "#include <map_fragment>", fragmentColour(this.light));
    s = after(s, "#include <roughnessmap_fragment>", "roughnessFactor = ballSheen;");
    s = after(s, "#include <normal_fragment_maps>", "normal = ballRelief( - vViewPosition, normal, ballHigh );");
    shader.fragmentShader = after(s, "#include <emissivemap_fragment>", FRAGMENT_LIGHT);
  };

  override customProgramCacheKey(): string {
    return this.light ? "ball with a light inside" : "ball";
  }

  /** Puts on a look. It is there with the next picture. */
  wear(paint: BallPaint): void {
    const { uHide, uSeam, uLight, uWays, uPolish } = this.told;
    paint.hide.forEach((colour, i) => uHide.value[i]?.set(colour));
    uSeam.value.set(paint.seam);
    paint.light.forEach((colour, i) => uLight.value[i]?.set(colour));
    uWays.value.set(paint.blend, paint.seams, paint.cracks, paint.stars);
    uPolish.value = paint.polish;
    this.lit(paint.cracks > 0 || paint.stars > 0);
  }

  /** Has `ask` called for each of its two programs, the one it goes on with last: so that both can be made before anybody looks for another ball. */
  both(ask: () => void): void {
    const now = this.light;
    for (const light of [!now, now]) {
      this.lit(light);
      ask();
    }
  }

  private lit(light: boolean): void {
    if (this.light === light) return;
    this.light = light;
    this.needsUpdate = true;
  }
}

/** A ball as it is before anybody has chosen another. `mark` is the mask above. */
export function ballMaterial(mark: Texture | null, paint: BallPaint = CLASSIC): BallMaterial {
  return new BallMaterial(mark, paint);
}

/** Round enough to look round in the hands of someone near by. */
export function ballShape(): SphereGeometry {
  return new SphereGeometry(BALL_RADIUS, 32, 22);
}
