// The cup of a championship as it stands in the hall: a ring with its net, cast in metal, and a ball
// that sits in it and never falls through, on two steps of violet lacquer with the ATOSHI logo let into
// the upper one. The pictures of it on the pages are made from the same numbers (tools/art/cup.py), and
// so is the way its metal takes the light: a picture of a polished ball of each of the three, bronze,
// silver and gold, looked up by which way a place of the cup is turned to the camera. That costs the
// phone next to nothing, and no lamp of the hall has to know about it.
import { BufferAttribute, BufferGeometry, DataTexture, Euler, LinearFilter, Matrix3, Matrix4, Mesh, ShaderMaterial, SRGBColorSpace, type Texture, Vector3 } from "three";
import { BEND, SIDE } from "./ballSkin";

// In metres, y up. As in tools/art/cup.py, where z is up.
const LACQUER = [[[0.108, 0.0], [0.108, 0.04]], [[0.088, 0.05], [0.088, 0.118]]] as const;
const BANDS = [[[0.1, 0.04], [0.1, 0.05]], [[0.08, 0.118], [0.08, 0.128]]] as const;
const FOOT = [[0.072, 0.128], [0.069, 0.133], [0.058, 0.139], [0.044, 0.147], [0.034, 0.158], [0.028, 0.172], [0.0255, 0.186], [0.027, 0.196]] as const;
const KNOB = [0.0265, 0.0075, 0.196] as const;
const NET = { foot: 0.196, top: 0.39, waist: 0.024, wide: 0.092, bend: 1.7, strands: 9, turns: 2.5, thick: [0.0052, 0.0038] } as const;
const RING = [0.116, 0.0088, 0.39] as const;
const BALL = [0.101, 0.427] as const;
const HANDLE = [[0.116, 0.388], [0.15, 0.404], [0.184, 0.386], [0.19, 0.342], [0.162, 0.301], [0.12, 0.275], [0.084, 0.259], [0.058, 0.244]] as const;
const HANDLE_THICK = [0.0086, 0.0058] as const;
const LOGO = [0.0275, 0.084] as const;

/** In the hall it is this much bigger than on the pages: a cup of two feet, and its foot as thick as a ball. */
const SCALE = 1.12;
/** How high it is, and how far up it the hands go round its foot. */
export const CUP_HIGH = (BALL[0] + BALL[1]) * SCALE;
export const CUP_HOLD = 0.036 * SCALE;

const Part = { Metal: 0, Lacquer: 1, Ball: 2 } as const;
type Part = (typeof Part)[keyof typeof Part];

/** How far out the net is, a share of the way up it. */
const netAt = (t: number): number => NET.waist + NET.wide * (1 - (1 - t) ** NET.bend);

/** Puts the parts together: every part is a grid of points, each with the way it faces. */
class Builder {
  private readonly at: number[] = [];
  private readonly turned: number[] = [];
  private readonly part: number[] = [];
  private readonly index: number[] = [];

  /** `rows` times `cols` points, joined up into faces, and round again to the first where it closes. */
  grid(rows: number, cols: number, round: readonly [rows: boolean, cols: boolean], part: Part, point: (row: number, col: number, at: Vector3, normal: Vector3) => void): void {
    const first = this.at.length / 3;
    const p = new Vector3();
    const n = new Vector3();
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        point(i, j, p, n);
        n.normalize();
        this.at.push(p.x * SCALE, p.y * SCALE, p.z * SCALE);
        this.turned.push(n.x, n.y, n.z);
        this.part.push(part);
      }
    }
    for (let i = 0; i < (round[0] ? rows : rows - 1); i++) {
      for (let j = 0; j < (round[1] ? cols : cols - 1); j++) {
        const a = first + i * cols + j;
        const b = first + ((i + 1) % rows) * cols + j;
        const c = first + ((i + 1) % rows) * cols + ((j + 1) % cols);
        const d = first + i * cols + ((j + 1) % cols);
        this.face(a, b, c);
        this.face(a, c, d);
      }
    }
  }

  /** One face, the way round that shows the side its corners look out of. */
  private face(a: number, b: number, c: number): void {
    const { at, turned } = this;
    const v = (i: number, k: number): number => at[i * 3 + k] ?? 0;
    const e = [0, 1, 2].map((k) => v(b, k) - v(a, k)) as [number, number, number];
    const f = [0, 1, 2].map((k) => v(c, k) - v(a, k)) as [number, number, number];
    const out = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    if (Math.hypot(out[0] ?? 0, out[1] ?? 0, out[2] ?? 0) < 1e-10) return;
    let same = 0;
    for (let k = 0; k < 3; k++) same += (out[k] ?? 0) * ((turned[a * 3 + k] ?? 0) + (turned[b * 3 + k] ?? 0) + (turned[c * 3 + k] ?? 0));
    if (same >= 0) this.index.push(a, b, c);
    else this.index.push(a, c, b);
  }

  /** Something turned on a lathe: how far out and how high, and which way that looks, out and up. */
  lathe(rows: readonly (readonly [out: number, y: number, outwards: number, upwards: number])[], around: number, part: Part): void {
    this.grid(rows.length, around, [false, true], part, (i, j, p, n) => {
      const [r, y, no, nu] = rows[i] ?? [0, 0, 1, 0];
      const a = (j / around) * 2 * Math.PI;
      p.set(r * Math.sin(a), y, r * Math.cos(a));
      n.set(no * Math.sin(a), nu, no * Math.cos(a));
    });
  }

  /** A flat round step with soft edges, closed over the top. */
  drum(low: readonly [number, number], high: readonly [number, number], bevel: number, part: Part): void {
    const [r, y0] = low;
    const y1 = high[1];
    const s = Math.SQRT1_2;
    this.lathe([[0.0005, y1, 0, 1], [r - bevel, y1, 0, 1], [r - bevel * (1 - s), y1 - bevel * (1 - s), s, s], [r, y1 - bevel, 1, 0], [r, y0, 1, 0]], 36, part);
  }

  /** A rod along a path, thinner or thicker from one end of it to the other. `flat` is the way out of the plane the path lies in, if it lies in one that stands up. */
  tube(path: readonly Vector3[], thick: readonly [number, number], sides: number, closed: boolean, part: Part, flat?: Vector3): void {
    const n = path.length;
    const ahead = new Vector3();
    const side = new Vector3();
    const over = new Vector3();
    this.grid(n, sides, [closed, true], part, (i, j, p, normal) => {
      const before = path[closed ? (i + n - 1) % n : Math.max(0, i - 1)] as Vector3;
      const after = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)] as Vector3;
      const at = path[i] as Vector3;
      ahead.subVectors(after, before).normalize();
      if (flat) side.copy(flat);
      else side.set(ahead.z, 0, -ahead.x).normalize();
      over.crossVectors(side, ahead);
      const r = thick[0] + ((thick[1] - thick[0]) * i) / Math.max(1, n - 1);
      const a = (j / sides) * 2 * Math.PI;
      normal.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(over, Math.sin(a));
      p.copy(at).addScaledVector(normal, r);
    });
  }

  done(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(this.at), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(this.turned), 3));
    g.setAttribute("part", new BufferAttribute(new Float32Array(this.part), 1));
    g.setIndex(this.index);
    return g;
  }
}

/** A smooth line through these corners, in this many steps. */
function through(corners: readonly (readonly [number, number])[], steps: number): [number, number][] {
  const end = (a: readonly [number, number], b: readonly [number, number]): [number, number] => [2 * a[0] - b[0], 2 * a[1] - b[1]];
  const last = corners.length - 1;
  const at = (i: number): readonly [number, number] => {
    if (i < 0) return end(corners[0] ?? [0, 0], corners[1] ?? [0, 0]);
    if (i > last) return end(corners[last] ?? [0, 0], corners[last - 1] ?? [0, 0]);
    return corners[i] ?? [0, 0];
  };
  const out: [number, number][] = [];
  for (let n = 0; n < steps; n++) {
    const t = Math.min((n / (steps - 1)) * last, last - 1e-9);
    const i = Math.floor(t);
    const f = t - i;
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const one = (k: 0 | 1): number => 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f ** 3);
    out.push([one(0), one(1)]);
  }
  return out;
}

const circle = (r: number, y: number, n: number): Vector3[] => Array.from({ length: n }, (_, i) => new Vector3(r * Math.sin((i / n) * 2 * Math.PI), y, r * Math.cos((i / n) * 2 * Math.PI)));

/** The whole of it, standing at the origin with its logo to +z. */
export function cupShape(): BufferGeometry {
  const b = new Builder();
  for (const [low, high] of LACQUER) b.drum(low, high, 0.006, Part.Lacquer);
  for (const [low, high] of BANDS) b.drum(low, high, 0.0032, Part.Metal);
  const foot = through(FOOT, 12);
  b.lathe(
    foot.map(([r, y], i) => {
      const [r0, y0] = foot[Math.max(0, i - 1)] ?? [r, y];
      const [r1, y1] = foot[Math.min(foot.length - 1, i + 1)] ?? [r, y];
      return [r, y, y1 - y0, r0 - r1] as const;
    }),
    28,
    Part.Metal,
  );
  b.tube(circle(KNOB[0], KNOB[2], 24), [KNOB[1], KNOB[1]], 6, true, Part.Metal);
  b.tube(circle(RING[0], RING[2], 44), [RING[1], RING[1]], 8, true, Part.Metal);
  const each = (2 * Math.PI) / NET.strands;
  const steps = 14;
  for (let k = 0; k < NET.strands; k++) {
    for (const way of [1, -1]) {
      const path = Array.from({ length: steps + 1 }, (_, i) => {
        const t = i / steps;
        const a = k * each + way * each * NET.turns * t;
        // One goes over and the other under where they cross.
        const r = netAt(t) + way * 0.0016 * Math.sin((Math.PI * Math.min(1, 4 * t)) / 2);
        return new Vector3(r * Math.sin(a), NET.foot + (NET.top - NET.foot) * t, r * Math.cos(a));
      });
      b.tube(path, NET.thick, 4, false, Part.Metal);
    }
  }
  for (const way of [1, -1]) {
    b.tube(
      through(HANDLE, 26).map(([x, y]) => new Vector3(way * x, y, 0)),
      HANDLE_THICK,
      7,
      false,
      Part.Metal,
      new Vector3(0, 0, 1),
    );
  }
  const [r, high] = BALL;
  b.grid(13, 26, [false, true], Part.Ball, (i, j, p, n) => {
    const up = (i / 12) * Math.PI;
    const a = (j / 26) * 2 * Math.PI;
    n.set(Math.sin(up) * Math.sin(a), Math.cos(up), Math.sin(up) * Math.cos(a));
    p.copy(n).multiplyScalar(r);
    p.y += high;
  });
  return b.done();
}

const f = (n: number): string => n.toFixed(5);

const VERTEX = /* glsl */ `
attribute float part;
varying vec3 vTurned;
varying vec3 vFrom;
varying vec3 vAt;
varying float vPart;
void main() {
	vec4 seen = modelViewMatrix * vec4( position, 1.0 );
	vTurned = normalMatrix * normal;
	vFrom = -seen.xyz;
	vAt = position / ${f(SCALE)};
	vPart = part;
	gl_Position = projectionMatrix * seen;
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uMetals;
uniform float uRank;
uniform float uGlint;
uniform mat3 uBall;
varying vec3 vTurned;
varying vec3 vFrom;
varying vec3 vAt;
varying float vPart;
// One of the four pictures side by side in the file.
vec3 tile( float n, vec2 at ) { return texture2D( uMetals, vec2( ( n + clamp( at.x, 0.02, 0.98 ) ) * 0.25, clamp( at.y, 0.02, 0.98 ) ) ).rgb; }
void main() {
	vec3 n = normalize( vTurned );
	vec3 from = normalize( vFrom );
	vec3 x = normalize( vec3( from.z, 0.0, -from.x ) );
	vec2 at = vec2( dot( x, n ), dot( cross( from, x ), n ) ) * 0.48 + 0.5;
	float edge = 1.0 - clamp( dot( n, from ), 0.0, 1.0 );
	vec3 metal = tile( uRank, at );
	vec3 c = metal;
	if ( vPart > 1.5 ) {
		// The seams of the ball, as they run on the one that is played with.
		vec3 d = uBall * normalize( vAt - vec3( 0.0, ${f(BALL[1])}, 0.0 ) );
		float gap = min( min( abs( d.x ), abs( d.y ) ), abs( sqrt( ${f(SIDE * SIDE)} + ${f(BEND)} * d.y * d.y ) - abs( d.x ) ) * 0.85 );
		float soft = fwidth( gap ) + 0.004;
		c = mix( metal * 0.22, metal * 0.94 + 0.02, smoothstep( 0.022 - soft, 0.022 + soft, gap ) );
	} else if ( vPart > 0.5 ) {
		// Dark violet, and over it a coat that mirrors the lamps, most of all at the edges.
		c = vec3( 0.030, 0.006, 0.235 ) * ( 0.45 + 0.75 * at.y ) + tile( 1.0, at ) * ( 0.05 + 0.5 * edge * edge * edge );
		vec2 mark = vec2( atan( vAt.x, vAt.z ) * ${f(LACQUER[1][0][0])}, vAt.y - ${f(LOGO[1])} ) / ${f(LOGO[0])};
		float off = length( mark );
		float soft = fwidth( off );
		// Its colours are its own, whatever the lamps are doing.
		if ( vAt.y > ${f(LACQUER[1][0][1])} && vAt.z > 0.0 ) {
			c = mix( metal * 1.5, c, smoothstep( 1.09 - soft, 1.09 + soft, off ) );
			c = mix( tile( 3.0, mark * 0.5 + 0.5 ), c, smoothstep( 1.0 - soft, 1.0 + soft, off ) );
		}
	}
	// A glint runs over it from the foot to the top.
	float line = ( vAt.y + 0.4 * vAt.x - uGlint ) * 15.0;
	c += ( metal * 1.6 + 0.12 ) * exp( -line * line ) * step( 0.0, uGlint );
	gl_FragColor = vec4( c, 1.0 );
	#include <colorspace_fragment>
}`;

/** Until the picture of them is here each metal is one plain colour. */
function plain(): Texture {
  const made = new DataTexture(new Uint8Array([150, 78, 38, 255, 188, 192, 204, 255, 226, 168, 60, 255, 255, 140, 30, 255]), 4, 1);
  made.colorSpace = SRGBColorSpace;
  made.needsUpdate = true;
  return made;
}

/** Seconds from one glint to the next, and how long one takes. */
const GLINT = { every: 2.7, takes: 0.62 };
const place = new Matrix4();

export class Trophy {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private since = 0;

  constructor(private readonly calm: boolean) {
    const material = new ShaderMaterial({
      uniforms: {
        uMetals: { value: plain() },
        uRank: { value: 0 },
        uGlint: { value: -1 },
        uBall: { value: new Matrix3().setFromMatrix4(place.makeRotationFromEuler(new Euler(0.35, 1, -0.3))) },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      toneMapped: false,
      fog: false,
    });
    this.mesh = new Mesh(cupShape(), material);
    this.mesh.castShadow = true;
    this.mesh.matrixAutoUpdate = false;
    // Whoever holds it is in the picture, or it is not drawn at all.
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** How its metals take the light: public/models/cup_metal.webp. */
  use(metals: Texture): void {
    metals.colorSpace = SRGBColorSpace;
    metals.generateMipmaps = false;
    metals.minFilter = LinearFilter;
    const { uMetals } = this.mesh.material.uniforms;
    if (!uMetals) return;
    (uMetals.value as Texture).dispose();
    uMetals.value = metals;
  }

  /** Bronze, silver or gold, by the rank of the cup. */
  set rank(rank: number) {
    const { uRank } = this.mesh.material.uniforms;
    if (uRank) uRank.value = rank;
  }

  /** Puts it where it is held, or takes it out of the picture. */
  show(at: Matrix4 | null, dt: number): void {
    const { mesh } = this;
    mesh.visible = at !== null;
    if (!at) {
      this.since = 0;
      return;
    }
    mesh.matrix.copy(at);
    mesh.matrixWorldNeedsUpdate = true;
    this.since += dt;
    const t = (this.since % GLINT.every) / GLINT.takes;
    const { uGlint } = mesh.material.uniforms;
    if (uGlint) uGlint.value = this.calm || t > 1 ? -1 : t * 0.85;
  }

  dispose(): void {
    (this.mesh.material.uniforms["uMetals"]?.value as Texture | undefined)?.dispose();
    this.mesh.material.dispose();
    this.mesh.geometry.dispose();
  }
}
