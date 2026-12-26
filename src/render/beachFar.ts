// Out over the water: a big wheel turning at the end of its pier, and three boats at anchor. They are
// flat pictures (tools/art/beach_sheet.py), seen against the light from far enough away that nobody
// could tell. One call for all of them.
import { BufferGeometry, Float32BufferAttribute, type IUniform, Mesh, ShaderMaterial, type Texture } from "three";
import { SKY_CHUNK } from "./beachSky";

/** Dots of the picture, and metres to each of them on the pier and its wheel. */
const DOTS = 1024;
const METRES = 25 / 256;
/** Where the wheel stands and how high its hub is, how far its rim is from that, and how long it takes to go round once. */
export const WHEEL = { x: 36, y: 20.4, z: -170, rim: 222 * METRES * 0.5, round: 96 } as const;
/** The pier goes from under the wheel to the shore, off to the right: its left end, how high its foot is, and its size. */
const PIER = { x: WHEEL.x - 128 * METRES, y: WHEEL.y - (150 + 66) * METRES, wide: DOTS * METRES, tall: 224 * METRES } as const;
/** The deck of it, for the lamps along it. */
export const DECK = { from: PIER.x + 1, to: PIER.x + PIER.wide, y: PIER.y + 66 * METRES, z: WHEEL.z } as const;
/** Boats: where each lies, how tall it is with its mast, and where its picture is, in dots from the top left. */
const BOATS = [
  { x: -27, z: -132, tall: 9.5, at: [528, 0] },
  { x: 9, z: -158, tall: 8.6, at: [720, 0] },
  { x: -66, z: -150, tall: 10.5, at: [528, 256] },
] as const;

/** How far the wheel has turned, in radians. Its picture and the lamps on its rim both go by this. */
export const TURNED = `( uTime * ${((2 * Math.PI) / WHEEL.round).toFixed(6)} )`;

function cards(): BufferGeometry {
  const at: number[] = [];
  const off: number[] = [];
  const uv: number[] = [];
  const move: number[] = [];
  const index: number[] = [];
  /** `dots` is the picture's left, top, width and height. `turns` is 1 for the wheel, and `bob` a boat's own number. */
  const card = (x: number, y: number, z: number, left: number, right: number, low: number, high: number, dots: readonly [number, number, number, number], turns: number, bob: number): void => {
    const first = at.length / 3;
    const [u, v, w, h] = dots.map((d) => d / DOTS) as [number, number, number, number];
    // Half a dot in, so that no neighbour shows at the edge.
    const in_ = 0.5 / DOTS;
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
      at.push(x, y, z);
      off.push(a ? right : left, b ? high : low);
      uv.push(u + (a ? w - in_ : in_), 1 - v - (b ? in_ : h - in_));
      move.push(turns, bob);
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  };
  card(PIER.x, PIER.y, WHEEL.z, 0, PIER.wide, 0, PIER.tall, [0, 512, 1024, 224], 0, 0);
  card(WHEEL.x, WHEEL.y, WHEEL.z, -12.5, 12.5, -12.5, 12.5, [0, 0, 512, 512], 1, 0);
  BOATS.forEach((b, i) => {
    const wide = (b.tall * 176) / 256;
    card(b.x, -0.5, b.z, -wide / 2, wide / 2, 0, b.tall, [b.at[0], b.at[1], 176, 256], 0, i + 1);
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(at, 3));
  g.setAttribute("aOff", new Float32BufferAttribute(off, 2));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setAttribute("aMove", new Float32BufferAttribute(move, 2));
  g.setIndex(index);
  return g;
}

export interface FarUniforms {
  uTime: IUniform<number>;
  uHaze: IUniform<Texture | null>;
  uFar: IUniform<Texture | null>;
}

export function buildFar(shared: FarUniforms): Mesh {
  const material = new ShaderMaterial({
    uniforms: { uTime: shared.uTime, uHaze: shared.uHaze, uFar: shared.uFar },
    vertexShader: /* glsl */ `
attribute vec2 aOff, aMove;
uniform float uTime;
varying vec2 vUv;
varying vec3 vLook;
void main() {
	vUv = uv;
	float a = aMove.x * ${TURNED};
	float lift = 0.0;
	if ( aMove.y > 0.5 ) {
		a = 0.035 * sin( uTime * 0.9 + aMove.y * 2.1 );
		lift = 0.12 * sin( uTime * 0.7 + aMove.y * 1.3 );
	}
	vec3 at = position + vec3( cos( a ) * aOff.x - sin( a ) * aOff.y, sin( a ) * aOff.x + cos( a ) * aOff.y + lift, 0.0 );
	vLook = at - cameraPosition;
	gl_Position = projectionMatrix * viewMatrix * vec4( at, 1.0 );
	// Some of it is further than the camera draws, and is drawn all the same.
	gl_Position.z = min( gl_Position.z, gl_Position.w * 0.9999 );
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D uFar;
varying vec2 vUv;
varying vec3 vLook;
${SKY_CHUNK}
void main() {
	vec4 dot_ = texture2D( uFar, vUv );
	if ( dot_.a < 0.02 ) discard;
	vec3 behind = skyAt( normalize( vec3( vLook.x, max( vLook.y, 0.0 ) + 1.0, vLook.z ) ) );
	gl_FragColor = vec4( mix( dot_.rgb, behind, 0.26 ), dot_.a );
	#include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  material.name = "beach far";
  const mesh = new Mesh(cards(), material);
  mesh.name = "beach far";
  mesh.frustumCulled = false;
  // The furthest of everything that can be seen through.
  mesh.renderOrder = -6;
  return mesh;
}
