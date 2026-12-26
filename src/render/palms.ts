// The palms: three shapes (tools/art/beach_parts.py), each drawn many times over in one call. A leaf is
// a strip folded along its rib, with the blades cut out of it by its picture, and it goes light when
// the sun is behind it. They sway in the shader, the trunk a little and every leaf to a beat of its own.
import { type BufferGeometry, DoubleSide, type IUniform, InstancedMesh, Matrix4, Quaternion, ShaderMaterial, type Texture, Vector3 } from "three";
import { SKYLIGHT, SUNLIGHT } from "./beachLight";
import { PALMS, WALK } from "./beachPlaces";
import { LAMP, SAND_Y, wayTo } from "./beachPlan";

export interface PalmUniforms {
  uTime: IUniform<number>;
  uSun: IUniform<Vector3>;
  uPalm: IUniform<Texture | null>;
}

/** How high the ground is where a palm stands: on the sand, in a tub on the promenade, or across the road. As in beach_set.py. */
export function footOf(z: number): number {
  if (z > 40) return 0.25;
  return z > WALK.to ? WALK.up + 0.05 : SAND_Y - 0.06;
}

/** Puts a palm where it stands: `way` is degrees round from north, and that is the way it leans. */
export function palmPlace(palm: (typeof PALMS)[number], out: Matrix4): Matrix4 {
  const [, x, z, way, size] = palm;
  // Built leaning north, -z. Turning it clockwise as seen from above is turning it backwards about the way up.
  turned.setFromAxisAngle(UP, (-way * Math.PI) / 180);
  return out.compose(at.set(x, footOf(z), z), turned, scale.setScalar(size));
}
const UP = new Vector3(0, 1, 0);
const at = new Vector3();
const scale = new Vector3();
const turned = new Quaternion();

const v3 = (v: readonly number[]): string => `vec3( ${v.map((n) => n.toFixed(4)).join(", ")} )`;

const VERTEX = /* glsl */ `
attribute vec4 color; // how much light gets in, how far the trunk sways, how far the leaf does, and its beat
uniform float uTime;
varying vec2 vPicture;
varying vec3 vOut, vAt;
varying vec2 vOwn; // the light, and the beat
void main() {
	vPicture = uv;
	vOwn = vec2( color.r, color.a );
	vec3 foot = instanceMatrix[ 3 ].xyz;
	float own = fract( dot( foot.xz, vec2( 0.137, 0.311 ) ) );
	float beat = color.a * 41.0 + own * 6.3;
	vec3 p = position;
	// The leaf lifts and drops, more towards its tip, and is blown inland.
	p.y += color.b * ( 0.13 * sin( uTime * ( 1.1 + 0.5 * fract( beat ) ) + beat ) + 0.06 * sin( uTime * 3.1 + beat * 1.7 ) );
	vec4 world = instanceMatrix * vec4( p, 1.0 );
	float gust = 0.6 * sin( uTime * 0.53 + own * 6.3 + foot.x * 0.05 ) + 0.4 * sin( uTime * 1.31 + own * 17.0 );
	world.xz += vec2( 0.35, 0.94 ) * ( color.g * ( 0.10 + 0.09 * gust ) + color.b * ( 0.16 + 0.11 * gust + 0.05 * sin( uTime * 2.3 + beat ) ) );
	vOut = mat3( instanceMatrix ) * normal;
	vAt = world.xyz;
	gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uPalm;
uniform vec3 uSun;
varying vec2 vPicture;
varying vec3 vOut, vAt;
varying vec2 vOwn;
void main() {
	vec4 dot_ = texture2D( uPalm, vPicture );
	bool leaf = vPicture.y > 0.3334;
	// From far off the blades run together, and the clear between them would win: so the further, the more solid.
	vec2 dots = vPicture * vec2( 1024.0, 384.0 );
	vec2 dx = dFdx( dots ), dy = dFdy( dots );
	float smaller = max( 0.0, 0.5 * log2( max( dot( dx, dx ), dot( dy, dy ) ) ) );
	float a = dot_.a * ( 1.0 + 0.30 * smaller );
	float solid = leaf ? clamp( ( a - 0.45 ) / max( fwidth( a ), 1e-3 ) + 0.5, 0.0, 1.0 ) : 1.0;
	if ( solid < 0.04 ) discard;

	vec3 paint = dot_.rgb;
	// Old leaves are dry.
	if ( leaf && vOwn.y > 0.88 ) paint = mix( vec3( dot( paint, vec3( 0.3, 0.6, 0.1 ) ) ), paint, 0.25 ) * vec3( 1.9, 1.25, 0.66 );
	vec3 out_ = normalize( vOut );
	float lit = clamp( ( dot( out_, ${v3(wayTo(LAMP))} ) + 0.30 ) / 1.30, 0.0, 1.0 );
	float open = vOwn.x;
	vec3 light = ${SUNLIGHT} * 1.25 * lit * open * open + ${SKYLIGHT} * ( 0.72 + 0.42 * out_.y ) * open;
	vec3 colour = paint * light;
	if ( leaf ) {
		// The sun coming through it, which is yellower than what it throws back.
		float to = max( dot( normalize( vAt - cameraPosition ), uSun ), 0.0 );
		float through = 0.10 + 0.90 * to * to * to * to;
		colour += paint * paint * vec3( 5.2, 3.0, 0.5 ) * through * open * open;
	}
	gl_FragColor = vec4( colour, solid );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`;

export function buildPalms(shapes: readonly BufferGeometry[], shared: PalmUniforms): InstancedMesh[] {
  const material = new ShaderMaterial({
    uniforms: { uTime: shared.uTime, uSun: shared.uSun, uPalm: shared.uPalm },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: DoubleSide,
    alphaToCoverage: true,
  });
  material.name = "palms";
  const place = new Matrix4();
  return shapes.map((shape, i) => {
    const mine = PALMS.filter((palm) => palm[0] === i);
    const mesh = new InstancedMesh(shape, material, mine.length);
    mine.forEach((palm, n) => mesh.setMatrixAt(n, palmPlace(palm, place)));
    mesh.name = `palms ${i}`;
    // They stand all round, so some of them are always in the picture.
    mesh.frustumCulled = false;
    return mesh;
  });
}
