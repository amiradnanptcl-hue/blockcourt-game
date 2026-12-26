// The small lights of the evening: strings of them over the boardwalk, the globes on its posts, the
// big wheel's rim and the lamps along the pier. Each is a square that faces whoever looks, with a
// spark in the middle and a glow round it. One call for all of them, and one for the wires they hang on.
import { BufferAttribute, BufferGeometry, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, type IUniform, LineBasicMaterial, LineSegments, Mesh } from "three";
import { DECK, TURNED, WHEEL } from "./beachFar";
import { ARCH, LAMPS, STRINGS, WALK } from "./beachPlaces";
import { effectMaterial, ink } from "./ink";

type Spot = readonly [x: number, y: number, z: number];

/** Where a string hangs, `t` of the way along it. */
export function hang(from: Spot, to: Spot, sag: number, t: number): Spot {
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - 4 * sag * t * (1 - t), from[2] + (to[2] - from[2]) * t];
}

interface Bulb {
  at: Spot;
  /** Out from the wheel's hub, for one that goes round with it. */
  rim: readonly [number, number];
  colour: string;
  /** How wide the spark is, in metres, and how much of a glow it has. */
  size: number;
  glow: number;
  /** Where it is in the pattern the wheel's lamps run through. Below nought it only glows steadily. */
  turn: number;
}

const FIXED = [0, 0] as const;
const STRING = ["#ffd98a", "#ffc46a", "#ffe6b0", "#ff9fb4"] as const;
const WHEEL_COLOURS = ["#ff4fa0", "#ffd23a", "#7af6e6", "#fff0c4"] as const;
const RIM_LAMPS = 48;

export function planBulbs(): Bulb[] {
  const all: Bulb[] = [];
  STRINGS.forEach(([from, to, lights, sag], s) => {
    for (let i = 0; i < lights; i++) {
      const [x, y, z] = hang(from, to, sag, (i + 0.5) / lights);
      all.push({ at: [x, y - 0.07, z], rim: FIXED, colour: STRING[(i + s) % STRING.length]!, size: 0.085, glow: 0.42, turn: -1 });
    }
  });
  for (const x of LAMPS.x) all.push({ at: [x, WALK.up + LAMPS.tall + 0.26, LAMPS.z], rim: FIXED, colour: "#ffdf9c", size: 0.2, glow: 0.5, turn: -1 });
  for (const x of [-ARCH.x, ARCH.x]) all.push({ at: [x, ARCH.top + 0.34, ARCH.z], rim: FIXED, colour: "#ffd98a", size: 0.24, glow: 0.5, turn: -1 });
  const hub: Spot = [WHEEL.x, WHEEL.y, WHEEL.z + 0.5];
  for (let i = 0; i < RIM_LAMPS; i++) {
    const a = (i / RIM_LAMPS) * 2 * Math.PI;
    const rim = [Math.cos(a) * WHEEL.rim, Math.sin(a) * WHEEL.rim] as const;
    all.push({ at: hub, rim, colour: WHEEL_COLOURS[Math.floor(i / 6) % 4]!, size: 0.62, glow: 0.8, turn: (i % 6) / 6 });
    // And in along every other spoke.
    if (i % 6 === 0) for (const k of [0.3, 0.55, 0.78]) all.push({ at: hub, rim: [rim[0] * k, rim[1] * k], colour: "#ffe6b0", size: 0.5, glow: 0.6, turn: k });
  }
  for (let x = DECK.from; x < DECK.to; x += 3.4) all.push({ at: [x, DECK.y + 1.5, DECK.z + 0.5], rim: FIXED, colour: "#ffd98a", size: 0.5, glow: 0.55, turn: -1 });
  return all;
}

const VERTEX = /* glsl */ `
attribute vec3 aAt, aInk;
attribute vec2 aRim;
attribute vec3 aLook; // size, glow, turn
uniform float uTime;
varying vec2 vP;
varying vec3 vInk;
varying vec2 vLook;
void main() {
	vP = position.xy;
	vInk = aInk;
	float a = ${TURNED};
	vec3 at = aAt + vec3( cos( a ) * aRim.x - sin( a ) * aRim.y, sin( a ) * aRim.x + cos( a ) * aRim.y, 0.0 );
	vec4 eye = viewMatrix * vec4( at, 1.0 );
	float bright = aLook.z < 0.0 ? 1.0 : 0.45 + 0.55 * smoothstep( 0.35, 0.0, abs( fract( uTime * 0.55 - aLook.z ) - 0.5 ) );
	// The glow reaches four times as far as the spark. Far away neither gets smaller than can be drawn, only fainter.
	float real = aLook.x * 4.0;
	float least = -eye.z * 0.0085;
	vLook = vec2( bright, aLook.y ) * min( 1.0, 0.25 + real / least );
	eye.xy += position.xy * max( real, least );
	gl_Position = projectionMatrix * eye;
	gl_Position.z = min( gl_Position.z, gl_Position.w * 0.9998 );
}`;

const FRAGMENT = /* glsl */ `
varying vec2 vP;
varying vec3 vInk;
varying vec2 vLook;
void main() {
	float d = length( vP );
	float core = 1.0 - smoothstep( 0.14, 0.30, d );
	float halo = max( 0.0, 1.0 - d );
	halo *= halo * halo;
	vec3 light = mix( vInk, vec3( 1.0, 0.97, 0.88 ), 0.75 ) * core * vLook.x + vInk * halo * vLook.y * vLook.x;
	if ( max( light.r, light.g ) < 0.01 ) discard;
	gl_FragColor = vec4( light, core * vLook.x * 0.85 );
}`;

export function buildBulbs(time: IUniform<number>): Group {
  const bulbs = planBulbs();
  const at = new Float32Array(bulbs.length * 3);
  const colour = new Float32Array(bulbs.length * 3);
  const rim = new Float32Array(bulbs.length * 2);
  const look = new Float32Array(bulbs.length * 3);
  bulbs.forEach((b, i) => {
    at.set(b.at, i * 3);
    ink(b.colour).toArray(colour, i * 3);
    rim.set(b.rim, i * 2);
    look.set([b.size, b.glow, b.turn], i * 3);
  });
  const g = new InstancedBufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute("aAt", new InstancedBufferAttribute(at, 3));
  g.setAttribute("aInk", new InstancedBufferAttribute(colour, 3));
  g.setAttribute("aRim", new InstancedBufferAttribute(rim, 2));
  g.setAttribute("aLook", new InstancedBufferAttribute(look, 3));
  g.instanceCount = bulbs.length;
  const lights = new Mesh(g, effectMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { uTime: time } }));
  lights.name = "beach lights";
  lights.frustumCulled = false;
  lights.renderOrder = -5;

  const wire: number[] = [];
  for (const [from, to, , sag] of STRINGS) {
    const parts = 14;
    for (let i = 0; i < parts; i++) wire.push(...hang(from, to, sag, i / parts), ...hang(from, to, sag, (i + 1) / parts));
  }
  const line = new BufferGeometry();
  line.setAttribute("position", new Float32BufferAttribute(wire, 3));
  const wires = new LineSegments(line, new LineBasicMaterial({ color: "#3a2440", fog: false, toneMapped: false }));
  wires.name = "beach wires";
  const group = new Group();
  group.add(wires, lights);
  return group;
}
