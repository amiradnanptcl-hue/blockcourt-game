// The small lights of the street, each a square that faces whoever looks, with a spark in the middle
// and a glow round it: the street lamps, just lit, and the signals at the avenue, which change. And the
// steam that comes up out of the road. One call for the lights and one for the steam.
import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, type IUniform, Mesh, type Texture } from "three";
import { paintRandom } from "./canvas";
import { effectMaterial, ink } from "./ink";
import { LIDS, ROAD_Y, SIGNALS, STACK } from "./streetPlan";
import { lampsAt } from "./streetTraffic";

export type LampAt = readonly [x: number, y: number, z: number, size: number, colour: string];

const SHOWS = ["#ff3a26", "#ffb020", "#37f07a"] as const;
/** From the foot of a signal's box: how high its red, its amber and its green are, how far out in front, and where along the arm each box hangs. As in tools/art/street_parts.py. */
const LENSES = [0.86, 0.525, 0.19] as const;
const BOX_OUT = 0.16;
const HANGS = [0.62, 1.0] as const;

interface Light {
  at: readonly [number, number, number];
  colour: string;
  size: number;
  glow: number;
  /** Which of the six lamps of the signals it is, or -1 for one that is always lit. */
  which: number;
}

/** Every small light: the lamps along the streets, and all the lenses of the signals. */
export function planLights(lamps: readonly LampAt[]): Light[] {
  const all: Light[] = lamps.map(([x, y, z, size, colour]) => ({ at: [x, y, z], colour, size: size * 0.55, glow: 0.5, which: -1 }));
  SIGNALS.forEach(({ x, z, way, reach, up }, s) => {
    const turn = (way * Math.PI) / 180;
    const [ax, az] = [Math.sin(turn), -Math.cos(turn)];
    for (const hang of HANGS) {
      const along = reach * hang - 0.06;
      for (const face of [1, -1]) {
        for (let lamp = 0; lamp < 3; lamp++) {
          // The arm reaches out over the road that has to stop, so its boxes look along that road.
          all.push({
            at: [x + ax * along - az * BOX_OUT * face, up - 0.62 + LENSES[lamp]!, z + az * along + ax * BOX_OUT * face],
            colour: SHOWS[lamp]!,
            size: 0.16,
            glow: 0.7,
            which: (s === 0 ? 1 : 0) * 3 + lamp,
          });
        }
      }
    }
  });
  return all;
}

const SQUARE = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];

export class StreetLights {
  readonly mesh: Mesh;
  private readonly shows = new Float32Array(6);

  constructor(lamps: readonly LampAt[]) {
    const lights = planLights(lamps);
    const at = new Float32Array(lights.length * 3);
    const colour = new Float32Array(lights.length * 3);
    const look = new Float32Array(lights.length * 3);
    lights.forEach((l, i) => {
      at.set(l.at, i * 3);
      ink(l.colour).toArray(colour, i * 3);
      look.set([l.size, l.glow, l.which], i * 3);
    });
    const g = new InstancedBufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(SQUARE), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute("aAt", new InstancedBufferAttribute(at, 3));
    g.setAttribute("aInk", new InstancedBufferAttribute(colour, 3));
    g.setAttribute("aLook", new InstancedBufferAttribute(look, 3));
    g.instanceCount = lights.length;
    this.mesh = new Mesh(
      g,
      effectMaterial({
        vertexShader: /* glsl */ `
attribute vec3 aAt, aInk;
attribute vec3 aLook; // size, glow, which lamp of the signals
uniform float uShows[ 6 ];
varying vec2 vP;
varying vec3 vInk;
varying vec2 vLook;
void main() {
	vP = position.xy;
	vInk = aInk;
	float bright = aLook.z < 0.0 ? 1.0 : uShows[ int( aLook.z + 0.5 ) ];
	vec4 eye = viewMatrix * vec4( aAt, 1.0 );
	// The glow reaches four times as far as the spark. Far away neither gets smaller than can be drawn, only fainter.
	float real = aLook.x * 4.0;
	float least = -eye.z * 0.0085;
	vLook = vec2( bright, aLook.y ) * min( 1.0, 0.25 + real / least );
	eye.xy += position.xy * max( real, least );
	gl_Position = projectionMatrix * eye;
	if ( bright < 0.01 ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );
}`,
        fragmentShader: /* glsl */ `
varying vec2 vP;
varying vec3 vInk;
varying vec2 vLook;
void main() {
	float d = length( vP );
	float core = 1.0 - smoothstep( 0.14, 0.30, d );
	float halo = max( 0.0, 1.0 - d );
	halo *= halo * halo;
	vec3 light = mix( vInk, vec3( 1.0, 0.98, 0.90 ), 0.45 ) * core * vLook.x + vInk * halo * vLook.y * vLook.x;
	if ( max( light.r, light.g ) < 0.01 ) discard;
	gl_FragColor = vec4( light, core * vLook.x * 0.9 );
}`,
        uniforms: { uShows: { value: this.shows } },
      }),
    );
    this.mesh.name = "street lights";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -5;
  }

  /** `time` is the traffic's own. */
  update(time: number): void {
    const now = lampsAt(time);
    // The lenses are counted as the lamps are: red, amber, green.
    for (let i = 0; i < 6; i++) this.shows[i] = now[i < 3 ? 0 : 1] === i % 3 ? 1 : 0;
  }
}

/** Puffs of steam: many out of the striped pipe, and a few low ones from the lids in the road. The stains in the picture of the ground tear them up. */
export function buildSteam(time: IUniform<number>, grain: IUniform<Texture | null>): Mesh {
  const rand = paintRandom(5);
  const puffs: number[] = [];
  const put = (x: number, y: number, z: number, many: number, tall: number, wide: number, dark: number): void => {
    for (let i = 0; i < many; i++) puffs.push(x, y, z, (i + 0.4 * rand()) / many, tall, wide, dark, rand());
  };
  put(STACK.x, STACK.tall + ROAD_Y - 0.1, STACK.z, 15, 5.2, 1.7, 0.95);
  for (const [x, z] of LIDS) put(x, ROAD_Y, z, 6, 2.0, 1.0, 0.6);
  const g = new InstancedBufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(SQUARE), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const kept = new Float32Array(puffs);
  const from = new Float32Array((kept.length / 8) * 4);
  const how = new Float32Array((kept.length / 8) * 4);
  for (let i = 0; i < kept.length / 8; i++) {
    from.set(kept.subarray(i * 8, i * 8 + 4), i * 4);
    how.set(kept.subarray(i * 8 + 4, i * 8 + 8), i * 4);
  }
  g.setAttribute("aFrom", new InstancedBufferAttribute(from, 4));
  g.setAttribute("aHow", new InstancedBufferAttribute(how, 4));
  g.instanceCount = kept.length / 8;
  const mesh = new Mesh(
    g,
    effectMaterial({
      vertexShader: /* glsl */ `
attribute vec4 aFrom; // where, and when in the round it comes out
attribute vec4 aHow; // how high it goes, how wide it gets, how thick it is, and a number of its own
uniform float uTime;
varying vec2 vP;
varying float vThick;
varying float vOwn;
void main() {
	float t = fract( uTime * 0.21 + aFrom.w );
	float out_ = 1.0 - ( 1.0 - t ) * ( 1.0 - t );
	vec3 at = aFrom.xyz + vec3( 0.55, 0.0, -0.18 ) * aHow.x * t * t + vec3( sin( aHow.w * 40.0 + t * 5.0 ) * 0.16 * t, aHow.x * out_, 0.0 );
	float wide = aHow.y * ( 0.22 + 0.78 * out_ );
	float turn = aHow.w * 6.3 + t * ( aHow.w - 0.5 ) * 2.0;
	vP = position.xy;
	vOwn = aHow.w;
	vThick = aHow.z * smoothstep( 0.0, 0.07, t ) * ( 1.0 - t ) * ( 1.0 - t * 0.4 );
	vec4 eye = viewMatrix * vec4( at, 1.0 );
	eye.xy += mat2( cos( turn ), sin( turn ), - sin( turn ), cos( turn ) ) * position.xy * wide;
	gl_Position = projectionMatrix * eye;
}`,
      fragmentShader: /* glsl */ `
uniform sampler2D uGrain;
varying vec2 vP;
varying float vThick;
varying float vOwn;
void main() {
	float torn = texture2D( uGrain, vP * 0.16 + vOwn * vec2( 3.7, 9.1 ) ).b;
	float d = length( vP ) + ( torn - 0.5 ) * 0.9;
	float thick = vThick * smoothstep( 0.95, 0.1, d ) * smoothstep( 1.0, 0.75, length( vP ) ) * ( 0.35 + torn );
	if ( thick < 0.004 ) discard;
	gl_FragColor = vec4( vec3( 1.0, 0.94, 0.86 ) * thick, thick );
}`,
      uniforms: { uTime: time, uGrain: grain },
    }),
  );
  mesh.name = "steam";
  mesh.frustumCulled = false;
  mesh.renderOrder = -4;
  return mesh;
}
