// Gulls over the shore, and pigeons over the street. Each goes round a wide circle of its own,
// flapping for a while and then gliding, all of it worked out in the shader: a few triangles a bird
// and one call for the flock.
import { BufferGeometry, DoubleSide, Float32BufferAttribute, type IUniform, Mesh, ShaderMaterial } from "three";
import { paintRandom } from "./canvas";

/** A flock: how many, where the middles of their circles are, how wide those are and how high, how large a bird is, and its colours, light side, dark side and tips. */
export interface Flock {
  readonly many: number;
  readonly x: readonly [number, number];
  readonly z: readonly [number, number];
  readonly wide: readonly [number, number];
  readonly high: readonly [number, number];
  readonly size: number;
  readonly light: string;
  readonly dark: string;
  readonly tips: string;
  /** Beats a second, as an angle. */
  readonly beat: number;
}
/** Against the evening they are dark underneath and warm along the back, with black tips. */
export const GULLS: Flock = {
  many: 9, x: [-26, 26], z: [-34, -68], wide: [9, 22], high: [8, 17], size: 1, beat: 11,
  light: "vec3( 0.93, 0.80, 0.74 )", dark: "vec3( 0.55, 0.42, 0.52 )", tips: "vec3( 0.16, 0.10, 0.17 )",
};
/** They keep together, over the roofs behind the north basket. */
export const PIGEONS: Flock = {
  many: 14, x: [-3, 9], z: [-34, -44], wide: [13, 19], high: [17, 23], size: 0.62, beat: 24,
  light: "vec3( 0.80, 0.78, 0.80 )", dark: "vec3( 0.34, 0.35, 0.43 )", tips: "vec3( 0.16, 0.16, 0.22 )",
};

/** One bird as it is built: its nose towards -z, and how far out along a wing each corner is. */
const SHAPE: readonly (readonly [x: number, y: number, z: number, wing: number])[] = [
  // the body, a narrow diamond
  [0, 0, -0.27, 0], [-0.06, 0.02, 0.0, 0], [0.06, 0.02, 0.0, 0], [0, 0, 0.30, 0],
  // the right wing: its root, its elbow and its tip
  [0.04, 0.02, -0.12, 0], [0.04, 0.02, 0.08, 0], [0.34, 0.02, -0.17, 0.5], [0.34, 0.02, 0.04, 0.5], [0.78, 0.02, 0.05, 1.0],
  // and the left
  [-0.04, 0.02, -0.12, 0], [-0.04, 0.02, 0.08, 0], [-0.34, 0.02, -0.17, 0.5], [-0.34, 0.02, 0.04, 0.5], [-0.78, 0.02, 0.05, 1.0],
];
const FACES = [0, 1, 2, 1, 3, 2, 4, 5, 7, 4, 7, 6, 6, 7, 8, 9, 12, 10, 9, 11, 12, 11, 13, 12];

export function buildBirds(time: IUniform<number>, flock: Flock): Mesh {
  const rand = paintRandom(29);
  const { many: BIRDS, size } = flock;
  const some = ([lo, hi]: readonly [number, number], t: number): number => lo + (hi - lo) * t;
  // Gulls go their own ways. Pigeons all go the same way round, one close behind another.
  const together = flock === PIGEONS;
  const at: number[] = [];
  const wing: number[] = [];
  const path: number[] = [];
  const pace: number[] = [];
  const index: number[] = [];
  for (let b = 0; b < BIRDS; b++) {
    const first = at.length / 3;
    // The middle of its circle, how wide it is and how high, how fast it goes round and which way, and where it starts.
    const x = some(flock.x, (b + rand()) / BIRDS);
    const z = some(flock.z, rand());
    const wide = some(flock.wide, rand());
    const high = some(flock.high, rand());
    const speed = together ? 0.62 : ((rand() < 0.5 ? -1 : 1) * (5.5 + rand() * 2)) / wide;
    const start = together ? rand() * 0.9 : rand() * 2 * Math.PI;
    for (const [px, py, pz, w] of SHAPE) {
      at.push(px * size, py * size, pz * size);
      wing.push(w);
      path.push(x, high, z, wide);
      pace.push(speed, start);
    }
    for (const i of FACES) index.push(first + i);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(at, 3));
  g.setAttribute("aWing", new Float32BufferAttribute(wing, 1));
  g.setAttribute("aPath", new Float32BufferAttribute(path, 4));
  g.setAttribute("aPace", new Float32BufferAttribute(pace, 2));
  g.setIndex(index);
  const material = new ShaderMaterial({
    uniforms: { uTime: time },
    vertexShader: /* glsl */ `
attribute float aWing;
attribute vec4 aPath;
attribute vec2 aPace;
uniform float uTime;
varying vec3 vInk;
void main() {
	float a = aPace.y + uTime * aPace.x;
	float t = uTime + aPace.y * 7.0;
	// Six beats and a glide.
	float works = smoothstep( -0.1, 0.35, sin( t * 0.62 ) );
	float beat = sin( t * ${flock.beat.toFixed(1)} );
	vec3 p = position;
	p.y += ( aWing * mix( 0.10, 0.42 * beat - 0.02, works ) - aWing * aWing * mix( 0.05, 0.16 * beat, works ) ) * ${size.toFixed(2)};
	// It leans into its turn.
	float lean = - sign( aPace.x ) * 0.34;
	p.xy = vec2( cos( lean ) * p.x - sin( lean ) * p.y, sin( lean ) * p.x + cos( lean ) * p.y );
	vec2 ahead = vec2( - sin( a ), cos( a ) ) * sign( aPace.x );
	vec2 right = vec2( - ahead.y, ahead.x );
	vec3 at = vec3( aPath.x + aPath.w * cos( a ), aPath.y + 0.7 * sin( t * 0.4 ), aPath.z + 0.6 * aPath.w * sin( a ) );
	at.xz += right * p.x - ahead * p.z;
	at.y += p.y;
	vInk = mix( ${flock.light}, ${flock.dark}, 0.5 - 0.5 * works * beat );
	vInk = mix( vInk, ${flock.tips}, smoothstep( 0.62, 1.0, aWing ) );
	gl_Position = projectionMatrix * viewMatrix * vec4( at, 1.0 );
}`,
    fragmentShader: /* glsl */ `
varying vec3 vInk;
void main() {
	gl_FragColor = vec4( vInk, 1.0 );
}`,
    side: DoubleSide,
    toneMapped: false,
  });
  material.name = "birds";
  const mesh = new Mesh(g, material);
  mesh.name = "birds";
  mesh.frustumCulled = false;
  return mesh;
}
