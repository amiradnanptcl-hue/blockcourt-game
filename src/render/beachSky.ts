// The evening sky over the beach: one picture, all the way round (tools/art/beach_paint.py), and the
// sun in it. It is always as far away as anything can be, so it moves with whoever looks.
import { BufferGeometry, CanvasTexture, Float32BufferAttribute, type IUniform, LinearFilter, Mesh, RepeatWrapping, ShaderMaterial, SRGBColorSpace, type Texture, type Vector3 } from "three";
import { makeCanvas } from "./canvas";

/** How the picture is laid out: from this many degrees up to that many, with more of it near the bottom. As in the script. */
const LOW = -1;
const HIGH = 62;
const BEND = 0.6;

const f = (n: number): string => (Number.isInteger(n) ? `${n}.0` : `${n}`);

/** For a shader that needs the sky some way off, for a mirror of it or for haze: `uHaze` is the picture made small and soft. */
export const SKY_CHUNK = /* glsl */ `
uniform sampler2D uHaze;
vec3 skyAt( vec3 way ) {
	float up = degrees( asin( clamp( way.y, -1.0, 1.0 ) ) );
	float v = pow( clamp( ( up - ${f(LOW)} ) / ${f(HIGH - LOW)}, 0.0, 1.0 ), ${f(BEND)} );
	return texture2D( uHaze, vec2( atan( way.x, - way.z ) / 6.2831853 + 0.5, v ) ).rgb;
}
`;

/** A plain evening, until the picture comes. */
export function plainSky(top: string, horizon: string): Texture {
  const [canvas, g] = makeCanvas(4, 128);
  const fade = g.createLinearGradient(0, 0, 0, 128);
  fade.addColorStop(0, top);
  fade.addColorStop(0.85, horizon);
  fade.addColorStop(1, horizon);
  g.fillStyle = fade;
  g.fillRect(0, 0, 4, 128);
  return softly(new CanvasTexture(canvas));
}

/** No smaller copies of it: they would leave a line where its two ends meet. */
export function softly<T extends Texture>(sky: T): T {
  sky.colorSpace = SRGBColorSpace;
  sky.wrapS = RepeatWrapping;
  sky.generateMipmaps = false;
  sky.minFilter = LinearFilter;
  return sky;
}

/** The picture made small, so that what is read from it is soft. */
export function hazeOf(sky: Texture): Texture {
  const [canvas, g] = makeCanvas(256, 64);
  g.imageSmoothingQuality = "high";
  g.drawImage(sky.image as CanvasImageSource, 0, 0, 256, 64);
  const haze = new CanvasTexture(canvas);
  haze.flipY = sky.flipY;
  return softly(haze);
}

export function buildSky(sky: IUniform<Texture | null>, sun: IUniform<Vector3>): Mesh {
  const turns = 60;
  const rings = 24;
  const at: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= rings; i++) {
    // The last ring is the top of the sky, and the first is well under the horizon.
    const v = i === 0 ? 0 : (i - 1) / (rings - 2);
    const up = i === 0 ? -12 : i === rings ? 90 : LOW + (HIGH - LOW) * v ** (1 / BEND);
    const y = Math.sin((up * Math.PI) / 180);
    const out = Math.cos((up * Math.PI) / 180);
    for (let j = 0; j <= turns; j++) {
      const round = (j / turns - 0.5) * 2 * Math.PI;
      at.push(Math.sin(round) * out, y, -Math.cos(round) * out);
      uv.push(j / turns, Math.min(1, v));
      if (i < rings && j < turns) {
        const a = i * (turns + 1) + j;
        const b = a + turns + 1;
        index.push(a, a + 1, b + 1, a, b + 1, b);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(at, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  const material = new ShaderMaterial({
    uniforms: { uSky: sky, uSun: sun },
    vertexShader: /* glsl */ `
varying vec2 vUv;
varying vec3 vWay;
void main() {
	vUv = uv;
	vWay = position;
	gl_Position = ( projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 ) ).xyww;
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D uSky;
uniform vec3 uSun;
varying vec2 vUv;
varying vec3 vWay;
void main() {
	vec3 colour = texture2D( uSky, vUv ).rgb;
	float off = distance( normalize( vWay ), uSun ) * 57.29578;
	colour += vec3( 1.0, 0.72, 0.36 ) * ( 0.42 * exp( - off * 0.62 ) + 0.9 * exp( - off * 2.4 ) );
	colour = mix( colour, vec3( 1.0, 0.95, 0.76 ), 1.0 - smoothstep( 0.70, 0.86, off ) );
	gl_FragColor = vec4( colour, 1.0 );
	#include <colorspace_fragment>
}`,
    depthWrite: false,
    toneMapped: false,
  });
  material.name = "beach sky";
  const mesh = new Mesh(g, material);
  mesh.name = "beach sky";
  mesh.frustumCulled = false;
  // After everything solid, so that no dot is painted twice.
  mesh.renderOrder = 5;
  return mesh;
}
