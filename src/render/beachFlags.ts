// The four tall ATOSHI flags by the corners of the court. tools/art/beach_set.py makes the cloth, as a
// flat sheet blowing straight out from its pole, and the wind in it is worked out here.
import { Box2, type BufferGeometry, DoubleSide, type IUniform, Mesh, ShaderMaterial, type Texture, Vector2, Vector4 } from "three";

export interface FlagUniforms {
  uTime: IUniform<number>;
  uSheet: IUniform<Texture | null>;
}

const VERTEX = /* glsl */ `
attribute vec4 color; // how far out along the cloth, how far up it, and the flag's own number
uniform float uTime;
varying vec2 vShare;
varying float vSlope;
void main() {
	float out_ = color.r;
	float own = color.b * 23.0;
	float t = uTime * 5.4 + own;
	float ph = out_ * 5.2 + color.g * 2.1;
	float gust = 0.75 + 0.25 * sin( uTime * 0.53 + own );
	float wave = ( 0.115 * sin( ph - t ) + 0.045 * sin( ph * 2.1 - t * 1.63 ) ) * gust;
	float slope = ( 0.115 * 5.2 * cos( ph - t ) + 0.045 * 10.9 * cos( ph * 2.1 - t * 1.63 ) ) * gust;
	// Held along the pole, and freer the further out.
	float free = out_ * ( 1.6 - 0.6 * out_ );
	vec3 p = position + normal * wave * free;
	p.y -= out_ * out_ * 0.10;
	vShare = color.rg;
	vSlope = slope * free;
	gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uSheet;
uniform vec4 uPiece;
varying vec2 vShare;
varying float vSlope;
void main() {
	// Printed on both sides, so that it reads the right way from either.
	vec2 share = vec2( gl_FrontFacing ? vShare.x : 1.0 - vShare.x, vShare.y );
	vec3 paint = texture2D( uSheet, mix( uPiece.xy, uPiece.zw, share ) ).rgb;
	vec3 light = vec3( 1.02, 0.80, 0.70 ) * ( 0.92 + 0.75 * vSlope );
	gl_FragColor = vec4( paint * light, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`;

export function buildFlags(cloth: BufferGeometry, shared: FlagUniforms): Mesh {
  // All four show the same piece of the sheet: from its first corner to its last.
  const uv = cloth.getAttribute("uv");
  const piece = new Box2();
  const at = new Vector2();
  for (let i = 0; i < uv.count; i++) piece.expandByPoint(at.set(uv.getX(i), uv.getY(i)));
  const material = new ShaderMaterial({
    uniforms: { uTime: shared.uTime, uSheet: shared.uSheet, uPiece: { value: new Vector4(piece.min.x, piece.min.y, piece.max.x, piece.max.y) } },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: DoubleSide,
  });
  material.name = "beach flags";
  const mesh = new Mesh(cloth, material);
  mesh.name = material.name;
  mesh.frustumCulled = false;
  return mesh;
}
