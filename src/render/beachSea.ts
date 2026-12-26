// The sea and the wet edge of the sand. One flat piece from the dry sand to the horizon, and all the
// rest is worked out for each dot: how the water throws back the sky, the sun's road across it, the
// lamps of the pier and its wheel, the swell coming in, each wave breaking, running up the sand and
// sliding back, and the shine it leaves.
// Only looks: nothing here can touch the match.
import { BufferGeometry, DataTexture, Float32BufferAttribute, type IUniform, LinearMipmapLinearFilter, LinearFilter, Mesh, RepeatWrapping, RGBAFormat, ShaderMaterial, type Texture, type Vector3 } from "three";
import { DECK, WHEEL } from "./beachFar";
import { BAY, DRY, SAND_Y, SHORE } from "./beachPlan";
import { SAND_CHUNK, SHADE_CHUNK } from "./beachSand";
import { SKY_CHUNK } from "./beachSky";
import { paintRandom } from "./canvas";

const f = (n: number): string => (Number.isInteger(n) ? `${n}.0` : `${n}`);

/** Seconds from one wave to the next, and metres between them. */
const EVERY = 7.4;
const APART = 6.6;
/** How far up the sand a wave runs. */
export const RUN_UP = 2.5;

/**
 * Patterns that repeat without a seam, in one picture: which way ripples lean across and along (red
 * and green), the lace that foam leaves (blue), and soft clouds (how solid it is). It is worked out
 * as the game starts, so there is nothing to download.
 */
export function seaPatterns(size = 256): DataTexture {
  const rand = paintRandom(11);
  const lean = new Float32Array(size * size * 2);
  const cloud = new Float32Array(size * size);
  /** Adds a wave with whole crests both ways, as the product of what it is along each edge: no sine is worked out for a dot. */
  const wave = (kx: number, ky: number, high: number, into: "lean" | "cloud"): void => {
    const phase = rand() * 2 * Math.PI;
    const sx = new Float32Array(size);
    const cx = new Float32Array(size);
    const sy = new Float32Array(size);
    const cy = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      const a = (2 * Math.PI * kx * i) / size + phase;
      const b = (2 * Math.PI * ky * i) / size;
      sx[i] = Math.sin(a);
      cx[i] = Math.cos(a);
      sy[i] = Math.sin(b);
      cy[i] = Math.cos(b);
    }
    for (let y = 0; y < size; y++) {
      const s = sy[y]!;
      const c = cy[y]!;
      for (let x = 0; x < size; x++) {
        const n = y * size + x;
        // cos(a + b), which is how steep a wave of sin(a + b) is.
        const steep = (cx[x]! * c - sx[x]! * s) * high;
        if (into === "cloud") cloud[n] = cloud[n]! + steep;
        else {
          lean[n * 2] = lean[n * 2]! + steep * kx;
          lean[n * 2 + 1] = lean[n * 2 + 1]! + steep * ky;
        }
      }
    }
  };
  for (let i = 0; i < 46; i++) {
    const crests = 2 + rand() ** 1.6 * 24;
    // Mostly along the way the wind blows, which is in from the sea.
    const way = Math.PI / 2 + (rand() + rand() - 1) * 2.1;
    wave(Math.round(crests * Math.cos(way)), Math.max(1, Math.round(crests * Math.sin(way))), 1 / crests ** 1.45, "lean");
  }
  for (let i = 0; i < 26; i++) {
    const crests = 1 + rand() * 6;
    const way = rand() * 2 * Math.PI;
    wave(Math.round(crests * Math.cos(way)), Math.round(crests * Math.sin(way)), 1 / crests ** 0.8, "cloud");
  }
  // The lace: how much nearer a dot is to one of a scatter of holes than to the next.
  const cells = 9;
  const hx = Array.from({ length: cells * cells }, () => rand());
  const hy = Array.from({ length: cells * cells }, () => rand());
  let steepest = 0;
  for (const v of lean) steepest = Math.max(steepest, Math.abs(v));
  let most = 0;
  for (const v of cloud) most = Math.max(most, Math.abs(v));
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = y * size + x;
      const u = (x / size) * cells;
      const v = (y / size) * cells;
      const i0 = Math.floor(u);
      const j0 = Math.floor(v);
      let first = 9;
      let second = 9;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const cell = ((j0 + j + cells) % cells) * cells + ((i0 + i + cells) % cells);
          const d = Math.hypot(i0 + i + hx[cell]! - u, j0 + j + hy[cell]! - v);
          if (d < first) {
            second = first;
            first = d;
          } else if (d < second) second = d;
        }
      }
      out[n * 4] = Math.round(127.5 + (127.5 * lean[n * 2]!) / steepest);
      out[n * 4 + 1] = Math.round(127.5 + (127.5 * lean[n * 2 + 1]!) / steepest);
      out[n * 4 + 2] = Math.round(255 * Math.max(0, 1 - (second - first) * 2.6));
      out[n * 4 + 3] = Math.round(127.5 + (127.5 * cloud[n]!) / most);
    }
  }
  const t = new DataTexture(out, size, size, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export interface SeaUniforms {
  uTime: IUniform<number>;
  uSun: IUniform<Vector3>;
  uHaze: IUniform<Texture | null>;
  uSand: IUniform<Texture | null>;
  uField: IUniform<Texture | null>;
  uShade: IUniform<Texture | null>;
}

/** From the dry sand out: near at hand in small pieces, and then all the way to the horizon. */
function flat(): BufferGeometry {
  // The last row is so far off that it lies on the horizon. It is brought in as it is drawn.
  const rows = [DRY, -40, -90, -190, -6000];
  const wide = [130, 130, 190, 420, 9000];
  const at: number[] = [];
  const index: number[] = [];
  rows.forEach((z, i) => {
    at.push(-wide[i]!, SAND_Y, z, wide[i]!, SAND_Y, z);
    if (i > 0) {
      const a = (i - 1) * 2;
      index.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(at, 3));
  g.setIndex(index);
  return g;
}

export function buildSea(shared: SeaUniforms): Mesh {
  const material = new ShaderMaterial({
    uniforms: { ...shared },
    vertexShader: /* glsl */ `
varying vec3 vAt;
void main() {
	vAt = position;
	gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 );
	// What lies beyond the furthest the camera draws is still drawn, as the furthest thing there is.
	gl_Position.z = min( gl_Position.z, gl_Position.w * 0.99999 );
}`,
    fragmentShader: /* glsl */ `
uniform float uTime;
uniform vec3 uSun;
varying vec3 vAt;
${SKY_CHUNK}
${SAND_CHUNK}
${SHADE_CHUNK}
float shoreAt( float x ) {
	float far = min( abs( x ), 150.0 );
	return ${f(SHORE)} - ${f(BAY)} * far * far + 1.1 * sin( x * 0.055 + 0.6 ) + 0.5 * sin( x * 0.17 + 2.0 );
}
float chance( float n ) {
	return fract( sin( n * 91.345 + 47.853 ) * 4375.85453 );
}
void main() {
	vec3 look = vAt - cameraPosition;
	float far = length( look );
	look /= far;
	vec2 p = vAt.xz;
	float out_ = shoreAt( p.x ) - p.y; // metres out from the water's edge, less than nought up the sand
	float cloud = texture2D( uField, p / 41.0 + vec2( 0.0, uTime * 0.004 ) ).a;

	// Each wave comes in, and at the turn of its beat it reaches the edge and runs up the sand.
	float beat = uTime / ${f(EVERY)} + 0.16 * sin( p.x * 0.071 + 1.0 ) + 0.07 * sin( p.x * 0.23 ) + ( cloud - 0.5 ) * 0.22;
	float c = fract( beat );
	float reach = ${f(RUN_UP)} * ( 0.55 + 0.45 * chance( floor( beat ) ) );
	float up = c < 0.3 ? sin( c / 0.3 * 1.5708 ) : cos( ( c - 0.3 ) / 0.7 * 1.5708 );
	float ragged = ( texture2D( uField, vec2( p.x / 7.0, floor( beat ) * 0.37 ) ).a - 0.5 ) * 0.9;
	float edge = - ( reach + ragged ) * up;

	// ripples
	vec2 a = texture2D( uField, p / 13.0 + uTime * vec2( 0.009, 0.028 ), -0.4 ).rg * 2.0 - 1.0;
	vec2 b = texture2D( uField, p.yx / 5.9 + uTime * vec2( 0.041, -0.021 ), -0.4 ).gr * 2.0 - 1.0;
	vec2 d = texture2D( uField, p / 71.0 + uTime * vec2( -0.0029, 0.0070 ), -0.8 ).rg * 2.0 - 1.0;
	vec2 lean = a * 0.20 + b * 0.14 + d * 0.14;
	// the swell, each line of it steeper as it nears the sand
	float along = out_ / ${f(APART)} + beat;
	float w = fract( along );
	float near = smoothstep( 34.0, 3.0, out_ ) * step( 0.0, out_ );
	float crest = w < 0.5 ? w : w - 1.0;
	lean.y += near * 0.55 * crest / 0.12 * exp( - crest * crest / 0.0144 );

	vec3 n = normalize( vec3( - lean.x, 1.0, - lean.y ) );
	float facing = clamp( - dot( n, look ), 0.0, 1.0 );
	float glance = 1.0 - facing;
	float mirror = 0.02 + 0.98 * glance * glance * glance * glance * glance;
	vec3 back = reflect( look, n );
	back.y = abs( back.y ) + 0.015;
	back = normalize( back );
	vec3 sky = skyAt( back );

	// the water's own colour, from the sand under it to the deep
	float deep = max( out_ - edge, 0.0 );
	vec3 body = mix( vec3( 0.105, 0.300, 0.330 ), vec3( 0.052, 0.050, 0.190 ), 1.0 - exp( - deep * 0.085 ) );
	vec3 sea = mix( body, sky, mirror );
	// the sun's road
	float hit = max( dot( back, uSun ), 0.0 );
	sea += vec3( 1.0, 0.55, 0.20 ) * ( 0.22 * pow( hit, 90.0 ) + 2.4 * pow( hit, 900.0 ) );
	// The wheel's rim and the lamps along the pier: where what is seen in the water meets the plane they stand in.
	float away = ( ${f(WHEEL.z)} - p.y ) / min( back.z, -0.05 );
	vec2 at = vec2( p.x - ${f(WHEEL.x)}, - ${f(WHEEL.y)} ) + back.xy * away;
	float rim = length( at ) - ${f(WHEEL.rim)};
	float row = at.y + ${f(Number((WHEEL.y - DECK.y - 1.5).toFixed(3)))};
	vec3 lamps = mix( vec3( 1.0, 0.36, 0.60 ), vec3( 1.0, 0.80, 0.40 ), clamp( 0.5 + at.y * 0.05, 0.0, 1.0 ) ) * exp( - rim * rim * 0.16 )
		+ vec3( 1.0, 0.74, 0.36 ) * exp( - row * row * 0.30 ) * smoothstep( -14.0, -10.0, at.x );
	sea += lamps * ( 0.06 + mirror ) * step( 0.0, away ) * 0.85;

	// the sand: dark where it is wet, and a mirror for as long as the water has only just left it
	vec3 dry = toneMapping( sandAt( p, openTo( p ) ) );
	float wet = smoothstep( -3.9, -2.4, out_ + ( cloud - 0.5 ) * 1.2 );
	float left = c < 0.3 ? 0.25 : smoothstep( 1.0, 0.3, c );
	float glint = ( 0.05 + 0.80 * pow( 1.0 - clamp( - look.y, 0.0, 1.0 ), 3.0 ) ) * wet * ( 0.35 + 0.65 * left * step( - reach - 0.4, out_ ) );
	vec3 flatBack = normalize( vec3( look.x + a.x * 0.02, - look.y + 0.01, look.z + a.y * 0.03 ) );
	vec3 wetSky = skyAt( flatBack ) + vec3( 1.0, 0.60, 0.26 ) * 0.5 * pow( max( dot( flatBack, uSun ), 0.0 ), 30.0 );
	vec3 sand = mix( dry * mix( 1.0, 0.46, wet ), wetSky, glint );

	// where they meet: a film of water with the sand showing through it
	float water = smoothstep( edge - 0.04, edge + 0.04, out_ );
	vec3 colour = mix( sand, mix( sand * vec3( 0.80, 0.96, 0.98 ), sea, clamp( 0.25 + deep * 0.22, 0.0, 1.0 ) ), water );

	// foam: on the wave as it breaks, behind it as lace, and along the edge as it runs up
	float lace = texture2D( uField, p / 3.7 + vec2( 0.05 * sin( uTime * 0.7 + p.y ), 0.0 ) ).b;
	float fine = texture2D( uField, p.yx / 1.45 ).b;
	float breaking = smoothstep( 15.0, 4.0, out_ + ( cloud - 0.5 ) * 9.0 ) * step( 0.0, out_ );
	float behind = w * ${f(APART)};
	float foam = breaking * ( exp( - behind * behind * 5.0 ) * 1.5 + ( 0.35 + 0.65 * lace ) * exp( - behind * 0.75 ) * 0.85 * ( 0.4 + lace ) );
	float in_ = out_ - edge;
	foam += water * ( smoothstep( 0.30, 0.0, in_ ) * ( 0.55 + 0.45 * fine ) * ( 1.0 - 0.55 * smoothstep( 0.5, 1.0, c ) ) + smoothstep( 3.2, 0.0, in_ ) * lace * fine * 0.9 * smoothstep( 0.0, 0.2, up ) );
	foam *= 0.62 + 0.5 * fine;
	vec3 white = mix( vec3( 0.60, 0.50, 0.62 ), vec3( 1.0, 0.86, 0.74 ), clamp( 0.45 + lean.y * 0.8 + 0.35 * fine, 0.0, 1.0 ) );
	colour = mix( colour, white, clamp( foam, 0.0, 0.96 ) );

	// and far out it goes into the haze
	vec3 level = normalize( vec3( look.x, 0.008, look.z ) );
	colour = mix( colour, skyAt( level ), smoothstep( 260.0, 4200.0, far ) * 0.94 );
	gl_FragColor = vec4( colour, 1.0 );
	#include <colorspace_fragment>
}`,
  });
  material.name = "beach sea";
  const mesh = new Mesh(flat(), material);
  mesh.name = "beach sea";
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}
