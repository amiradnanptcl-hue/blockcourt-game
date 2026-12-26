// What stands round the street court. It was laid out in streetPlan.ts and built by
// tools/art/street_set.py, which also worked out the light on it. Every solid thing takes its picture
// from one sheet and is drawn in one call; the railway is another, because it is not drawn when the
// camera is in among it. Whatever has holes in it, the leaves, the rails and the washing, is a third,
// and the cage's wire a fourth.
import { type BufferGeometry, DoubleSide, type IUniform, LineBasicMaterial, LineSegments, BufferGeometry as Lines, Float32BufferAttribute, Mesh, ShaderMaterial, type Texture, type Vector3 } from "three";
import { LIGHT_CHUNK } from "./beachLight";
import { SKY_CHUNK } from "./beachSky";
import { STREET_AIR, WALL_SKY, WALL_SUN } from "./streetLight";
import { RAILWAY_HIDES } from "./streetPlan";

export interface StreetSetUniforms {
  uTime: IUniform<number>;
  uSun: IUniform<Vector3>;
  uHaze: IUniform<Texture | null>;
  uSheet: IUniform<Texture | null>;
  uCut: IUniform<Texture | null>;
  uWall: IUniform<Texture | null>;
  uWire: IUniform<Texture | null>;
  uLight: IUniform<Texture | null>;
}

/** How much of its light a place on the sheet gives off itself: a lit window, a sign. As tools/art/street_sheet.py keeps it. */
export const OWN = "( 2.0 - 2.0 * dot_.a )";
/** What a thing that shines by itself comes to, next to one in full sun. */
export const SHINES = "vec3( 1.75, 1.50, 1.22 )";
/** Leaves everything out of the picture, for a camera that stands in among the railway. */
const HIDES = `if ( cameraPosition.z > ${RAILWAY_HIDES.toFixed(1)} ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );`;

const solidVertex = (hides: boolean): string => /* glsl */ `
attribute vec2 uv1;
attribute vec4 color;
varying vec2 vPicture, vLight;
varying vec4 vTint;
varying vec3 vLook;
void main() {
	vPicture = uv;
	vLight = uv1;
	vTint = color;
	vLook = position - cameraPosition;
	gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 );
	${hides ? HIDES : ""}
}`;

const solidFragment = (sheet: boolean): string => /* glsl */ `
uniform sampler2D uPicture;
varying vec2 vPicture, vLight;
varying vec4 vTint;
varying vec3 vLook;
${LIGHT_CHUNK}
${SKY_CHUNK}
${STREET_AIR}
void main() {
	vec4 dot_ = texture2D( uPicture, vPicture );
	vec2 got = lightAt( vLight );
	vec3 light = ${WALL_SUN} * got.x + ${WALL_SKY} * got.y;
	float own = max( vTint.a, ${sheet ? OWN : "0.0"} );
	vec3 colour = dot_.rgb * vTint.rgb * mix( light, max( light, ${SHINES} ), own );
	gl_FragColor = vec4( colour, 1.0 );
	#include <tonemapping_fragment>
	gl_FragColor.rgb = throughAir( gl_FragColor.rgb, vLook );
	#include <colorspace_fragment>
}`;

const cutVertex = (hides: boolean): string => /* glsl */ `
attribute vec2 uv1; // how much of the sun gets here, and how much of the sky
attribute vec4 color; // the last is how freely it moves
uniform float uTime;
varying vec2 vPicture, vGot;
varying vec4 vTint;
varying vec3 vLook;
void main() {
	vPicture = uv;
	vGot = uv1;
	vTint = color;
	float beat = dot( position, vec3( 0.61, 0.83, 0.47 ) );
	float gust = 0.55 + 0.45 * sin( uTime * 0.6 + position.x * 0.07 + position.z * 0.05 );
	vec3 p = position + vec3( 0.10, 0.03, -0.05 ) * color.a * gust * ( sin( uTime * 1.9 + beat ) + 0.5 * sin( uTime * 4.3 + beat * 2.3 ) );
	vLook = p - cameraPosition;
	gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
	${hides ? HIDES : ""}
}`;

const CUT_FRAGMENT = /* glsl */ `
uniform sampler2D uCut;
uniform vec3 uSun;
varying vec2 vPicture, vGot;
varying vec4 vTint;
varying vec3 vLook;
${SKY_CHUNK}
${STREET_AIR}
void main() {
	vec4 dot_ = texture2D( uCut, vPicture );
	// From far off what is cut out runs together with its holes, and the holes would win: so the further, the more solid.
	vec2 dots = vPicture * vec2( 1024.0, 384.0 );
	vec2 dx = dFdx( dots ), dy = dFdy( dots );
	float smaller = max( 0.0, 0.5 * log2( max( dot( dx, dx ), dot( dy, dy ) ) ) );
	float a = dot_.a * ( 1.0 + 0.26 * smaller );
	float solid = clamp( ( a - 0.45 ) / max( fwidth( a ), 1e-3 ) + 0.5, 0.0, 1.0 );
	if ( solid < 0.04 ) discard;
	vec3 paint = dot_.rgb * vTint.rgb;
	vec3 colour = paint * ( ${WALL_SUN} * 0.72 * vGot.x + ${WALL_SKY} * vGot.y );
	// The sun coming through a leaf is yellower than what it throws back.
	float to = max( dot( normalize( vLook ), uSun ), 0.0 );
	colour += step( 0.99, vTint.a ) * paint * vec3( 1.30, 1.10, 0.40 ) * ( 0.25 + 0.75 * to * to * to ) * vGot.x;
	gl_FragColor = vec4( colour, solid );
	#include <tonemapping_fragment>
	gl_FragColor.rgb = throughAir( gl_FragColor.rgb, vLook );
	#include <colorspace_fragment>
}`;

const WIRE_VERTEX = /* glsl */ `
varying vec2 vPicture;
varying float vFar;
void main() {
	vPicture = uv;
	vFar = distance( position, cameraPosition );
	gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 );
}`;
const WIRE_FRAGMENT = /* glsl */ `
uniform sampler2D uWire;
varying vec2 vPicture;
varying float vFar;
void main() {
	vec4 dot_ = texture2D( uWire, vPicture );
	gl_FragColor = vec4( dot_.rgb * vec3( 0.86, 0.84, 0.82 ), dot_.a * mix( 0.90, 0.46, smoothstep( 10.0, 40.0, vFar ) ) );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`;

function still(name: string, shape: BufferGeometry, material: ShaderMaterial): Mesh {
  material.name = `street ${name}`;
  const mesh = new Mesh(shape, material);
  mesh.name = material.name;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

/** `wires` are the ends of the short pieces the lines over the street are made of. */
export function buildStreetSet(shapes: ReadonlyMap<string, BufferGeometry>, wires: readonly (readonly (readonly number[])[])[], shared: StreetSetUniforms): (Mesh | LineSegments)[] {
  const solid = (name: string, picture: IUniform<Texture | null>, hides = false): Mesh =>
    still(name, shapes.get(name)!, new ShaderMaterial({ uniforms: { uPicture: picture, uLight: shared.uLight, uHaze: shared.uHaze }, vertexShader: solidVertex(hides), fragmentShader: solidFragment(picture === shared.uSheet) }));
  const holed = (name: string, hides = false): Mesh =>
    still(name, shapes.get(name)!, new ShaderMaterial({ uniforms: { uTime: shared.uTime, uSun: shared.uSun, uCut: shared.uCut, uHaze: shared.uHaze }, vertexShader: cutVertex(hides), fragmentShader: CUT_FRAGMENT, side: DoubleSide, alphaToCoverage: true }));
  const wire = still("wire", shapes.get("wire")!, new ShaderMaterial({ uniforms: { uWire: shared.uWire }, vertexShader: WIRE_VERTEX, fragmentShader: WIRE_FRAGMENT, transparent: true, depthWrite: false }));
  // Behind everything else that is seen through.
  wire.renderOrder = -6;
  const line = new Lines();
  line.setAttribute("position", new Float32BufferAttribute(wires.flat(2), 3));
  const lines = new LineSegments(line, new LineBasicMaterial({ color: "#2a2730", fog: false, toneMapped: false }));
  lines.name = "street wires";
  return [solid("set", shared.uSheet), solid("railway", shared.uSheet, true), solid("wall", shared.uWall), holed("cut"), holed("track", true), wire, lines];
}
