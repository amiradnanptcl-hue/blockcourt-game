// The players and the ball once more, upside down under the floor, for the varnish to throw back.
// Each player hangs on the same bones as the player above it, so it costs a draw and no thinking.
// The floor is drawn over them afterwards and lets only a little through (arenaFloor.ts), so they
// are drawn from the lightest mesh, with a player's own colours and none of the finer things.
import { BackSide, type Color, DetachedBindMode, type IUniform, Mesh, ShaderMaterial, SkinnedMesh, SphereGeometry, type Texture, type Vector2, type Vector3 } from "three";
import { BALL_RADIUS } from "../sim/constants";
import { colours, SHOE_GREY, type Shirt } from "./shirt";

const VERTEX = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
attribute vec4 _look;
varying vec2 vPicture;
varying vec4 vMirror; // light, how much of it is left at this height, which part, how far down an arm
varying vec2 vRest;
void main() {
	#include <skinbase_vertex>
	#include <beginnormal_vertex>
	#include <skinnormal_vertex>
	#include <begin_vertex>
	#include <skinning_vertex>
	// The bones have already put the point where it is in the world. It is lit as it stands, and then turned over.
	vec3 way = normalize( objectNormal );
	vPicture = uv;
	vRest = position.xy;
	vMirror = vec4( 0.4 + 0.42 * max( 0.0, way.y ) + 0.25 * abs( way.z ), exp( -0.75 * max( 0.0, transformed.y ) ), floor( _look.x * 255.0 / 16.0 + 0.01 ), _look.y );
	gl_Position = projectionMatrix * viewMatrix * vec4( transformed.x, - transformed.y, transformed.z, 1.0 );
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uKit;
uniform sampler2D uDye;
uniform sampler2D uHead;
uniform vec3 uCloth;
uniform vec3 uTrim;
uniform vec3 uInk;
uniform vec3 uTone;
uniform vec3 uShoe;
uniform vec2 uCovers[ 4 ];
uniform vec3 uCoverInk[ 4 ];
varying vec2 vPicture;
varying vec4 vMirror;
varying vec2 vRest;
void main() {
	float part = floor( vMirror.z + 0.5 );
	vec4 ink = part > 5.5 ? vec4( texture2D( uHead, vPicture ).rgb, 1.0 ) : texture2D( uKit, vPicture );
	if ( ink.a < 0.5 ) discard;
	vec3 c = ink.rgb;
	if ( part < 1.5 ) {
		vec2 dye = texture2D( uDye, vPicture ).rg;
		c *= mix( mix( uCloth, uInk, dye.g ), uTrim, dye.r );
	} else if ( part < 2.5 ) {
		int limb = ( vRest.x > 0.0 ? 0 : 1 ) + ( vMirror.w < 0.012 ? 2 : 0 );
		float along = limb > 1 ? vRest.y : vMirror.w;
		vec2 cover = uCovers[ limb ];
		float on = step( cover.x, along ) * step( along, cover.y ) * ( limb > 1 ? step( vRest.y, 0.95 ) : 1.0 );
		c = mix( uTone * c / ( 1.0 + ( uTone - 1.0 ) * c ), uCoverInk[ limb ], on );
	} else if ( part < 4.5 ) {
		if ( part < 3.5 ) c = mix( c, uShoe * c / ${SHOE_GREY}, smoothstep( 0.8, 0.95, ink.a ) );
		c *= mix( vec3( 1.0 ), uTrim, texture2D( uDye, vPicture ).r );
	}
	gl_FragColor = vec4( c * vMirror.x, vMirror.y );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`;

interface Ink {
  uKit: IUniform<Texture | null>;
  uDye: IUniform<Texture | null>;
  uCloth: IUniform<Color>;
  uTrim: IUniform<Color>;
  uInk: IUniform<Color>;
  uHead: IUniform<Texture | null>;
  uTone: IUniform<Vector3>;
  uShoe: IUniform<Color>;
  uCovers: IUniform<Vector2[]>;
  uCoverInk: IUniform<Color[]>;
}

function dress(ink: Ink, shirt: Shirt): void {
  const own = colours(shirt.look, shirt.head);
  ink.uKit.value = shirt.map;
  ink.uDye.value = shirt.dye;
  ink.uCloth.value = own.cloth;
  ink.uTrim.value = own.trim;
  ink.uInk.value = own.ink;
  ink.uHead.value = shirt.head.map;
  ink.uTone.value = own.tone;
  ink.uShoe.value = own.shoe;
  ink.uCovers.value = own.covers;
  ink.uCoverInk.value = own.coverInk;
}

/** Makes the reflection of one player in this shirt. `body` is the player's own lightest mesh. */
export function mirrorOf(body: SkinnedMesh, shirt: Shirt): SkinnedMesh {
  const uniforms = { uKit: {}, uDye: {}, uCloth: {}, uTrim: {}, uInk: {}, uHead: {}, uTone: {}, uShoe: {}, uCovers: {}, uCoverInk: {} } as Ink;
  dress(uniforms, shirt);
  // Turned over, the outside of everything is its back. The inside is left out: seen through the outside, now over it and
  // now under it as the triangles come, it broke the reflection up like glass.
  const material = new ShaderMaterial({ uniforms: uniforms as unknown as Record<string, IUniform>, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, side: BackSide });
  const mesh = new SkinnedMesh(body.geometry, material);
  // Left to itself, so that the bones place it in the world and nothing moves it again.
  mesh.bindMode = DetachedBindMode;
  mesh.bind(body.skeleton, body.bindMatrix);
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  mesh.boundingSphere = body.boundingSphere;
  mesh.name = "mirrored";
  return mesh;
}

/** The player has changed: another shirt, and perhaps another man in it. */
export function mirrorWear(mesh: SkinnedMesh, body: SkinnedMesh, shirt: Shirt): void {
  mesh.geometry = body.geometry;
  dress((mesh.material as ShaderMaterial).uniforms as unknown as Ink, shirt);
}

/** The ball in the floor: a round orange thing, lit from above, with none of its seams. The floor is no better a mirror than that. */
export interface MirrorBall {
  readonly mesh: Mesh<SphereGeometry, ShaderMaterial>;
  /** The ball itself is here. */
  set(at: Vector3): void;
}

export function mirrorBall(): MirrorBall {
  const material = new ShaderMaterial({
    vertexShader: /* glsl */ `
varying vec2 vLight; // how lit it is, and how much of it is left at this height
void main() {
	vec4 at = modelMatrix * vec4( position, 1.0 );
	float up = position.y / ${BALL_RADIUS.toFixed(3)};
	vLight = vec2( 0.42 + 0.5 * max( 0.0, up ) + 0.14 * up, exp( 0.75 * min( 0.0, at.y ) ) );
	gl_Position = projectionMatrix * viewMatrix * at;
}`,
    fragmentShader: /* glsl */ `
varying vec2 vLight;
void main() {
	gl_FragColor = vec4( vec3( 0.62, 0.17, 0.045 ) * vLight.x, vLight.y );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,
    transparent: true,
  });
  const mesh = new Mesh(new SphereGeometry(BALL_RADIUS, 14, 9), material);
  mesh.scale.y = -1;
  mesh.name = "ball mirrored";
  return {
    mesh,
    set(at: Vector3): void {
      mesh.position.set(at.x, -at.y, at.z);
    },
  };
}
