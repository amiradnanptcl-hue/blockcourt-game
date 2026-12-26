// What stands round the beach court: the seats, the bar, the huts, the hotels, the tower. It was laid
// out in beachPlaces.ts and built by tools/art/beach_set.py, which also worked out the light on it.
// Every piece takes its picture from one sheet, so all of it is drawn in one call, and the boardwalk,
// whose planks repeat, in a second.
import { type BufferGeometry, type IUniform, Mesh, ShaderMaterial, type Texture } from "three";
import { AIR_CHUNK, LIGHT_CHUNK, WALL_SKY, WALL_SUN } from "./beachLight";
import { SKY_CHUNK } from "./beachSky";

export interface SetUniforms {
  uSheet: IUniform<Texture | null>;
  uPlanks: IUniform<Texture | null>;
  uLight: IUniform<Texture | null>;
  uHaze: IUniform<Texture | null>;
}

const VERTEX = /* glsl */ `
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
}`;

// The last number of a tint is how much of its light a thing gives off itself: a sign, a lamp, the inside of the bar.
const FRAGMENT = /* glsl */ `
uniform sampler2D uPicture;
varying vec2 vPicture, vLight;
varying vec4 vTint;
varying vec3 vLook;
${LIGHT_CHUNK}
${SKY_CHUNK}
${AIR_CHUNK}
void main() {
	vec2 got = lightAt( vLight );
	vec3 light = ${WALL_SUN} * got.x + ${WALL_SKY} * got.y;
	vec3 colour = texture2D( uPicture, vPicture ).rgb * vTint.rgb;
	colour *= mix( light, vec3( 1.25, 1.16, 1.04 ), vTint.a );
	gl_FragColor = vec4( colour, 1.0 );
	#include <tonemapping_fragment>
	gl_FragColor.rgb = throughAir( gl_FragColor.rgb, vLook );
	#include <colorspace_fragment>
}`;

export function buildSet(shapes: ReadonlyMap<string, BufferGeometry>, shared: SetUniforms): Mesh[] {
  return (["set", "planks"] as const).map((name) => {
    const material = new ShaderMaterial({
      uniforms: { uPicture: name === "set" ? shared.uSheet : shared.uPlanks, uLight: shared.uLight, uHaze: shared.uHaze },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
    });
    material.name = `beach ${name}`;
    const mesh = new Mesh(shapes.get(name)!, material);
    mesh.name = material.name;
    mesh.matrixAutoUpdate = false;
    return mesh;
  });
}
