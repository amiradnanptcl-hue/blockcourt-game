// Draws the people who go about their day (passers.ts): all of them in one call, and the soft dark
// under them in a second. Each has three small photographs, from the side, from in front and from
// behind, and shows the one that is right for where the camera is (tools/art/walkers_sheet.py).
//
// They were photographed in the middle of a stride, so a photograph is hung up in three pieces: the
// body, the leg in front and the leg behind, both from the hip. The leg that stands goes back as fast
// as its owner goes on, and the other comes past it a little off the ground. Halfway through a step the
// two are in the same place, and change parts.
import {
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  FloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type IUniform,
  Float32BufferAttribute,
  Mesh,
  RGBAFormat,
  ShaderMaterial,
  type Texture,
} from "three";
import { effectMaterial } from "./ink";
import { HEEL_TO_TOE, Kind, type Life, OPEN, Passers } from "./passers";
import { SCALE, SHEETS, WALKERS } from "./walkersTable";

const f = (n: number): string => (Number.isInteger(n) ? `${n}.0` : `${n}`);
/** Seen from within this much of the way they go, people show their face or their back, and not their side. */
const FACING = 0.72;
/** In dots: how high the foot that comes past is lifted, seen from the side and from in front, and how far they come up as their legs meet. */
const LIFT = 6;
const LIFT_AHEAD = 7;
const RISE = 2.4;

export interface Place {
  /** What the two pieces of shader need. */
  readonly uniforms: Readonly<Record<string, IUniform>>;
  /** `vec3 lightOn( vec2 at, vec2 way )`: the light on somebody who stands there, on the side that looks that way. */
  readonly light: string;
  /** `vec3 throughAir( vec3 colour, vec3 look )`: what the air makes of something so far off. */
  readonly air: string;
}

const VERTEX = (place: Life["place"], light: string): string => /* glsl */ `
attribute vec4 aAt;    // where they are, and how far through two steps, one with each foot
attribute vec4 aWay;   // the way they go or look, how far they stride, and whether their picture is turned over
attribute vec4 aWho;   // their pictures: from the side, from in front and from behind. And their size
attribute vec3 aShirt;
uniform highp sampler2D uFigures;
varying vec2 vSheet;
varying vec3 vShirt, vLight, vLook;
${light}
void main() {
	vec2 way = cameraPosition.xz - aAt.xz;
	way /= max( length( way ), 1e-3 );
	vec2 right = vec2( way.y, - way.x );
	float ahead = dot( aWay.xy, way );
	float across = dot( aWay.xy, right );
	bool side = abs( ahead ) < ${f(FACING)};
	int one = int( ( side ? aWho.x : ahead > 0.0 ? aWho.y : aWho.z ) + 0.5 );
	vec4 box = texelFetch( uFigures, ivec2( 0, one ), 0 );
	vec4 legs = texelFetch( uFigures, ivec2( 1, one ), 0 ); // where one ends and the other begins, how high the hips are, the middle between the feet, and how far each is from there

	float u = fract( aAt.w );
	float swing = sin( ${f(Math.PI)} * u );
	bool front = position.z < 1.5;
	vec2 at = vec2( position.x * box.z, mix( legs.y, box.w, position.y ) );
	float low = 0.0;
	float shift = 0.0;
	float lift = 0.0;
	if ( position.z > 0.5 ) {
		at = vec2( front ? mix( legs.x, box.z, position.x ) : position.x * legs.x, position.y * legs.y );
		low = 1.0 - position.y;
		if ( side ) {
			float reach = ${f(OPEN)} * legs.w;
			bool stands = front == ( u < 0.5 );
			// From where the heel comes down to where the toe leaves while it stands, and back again through the air.
			float down = front ? reach : ${f(HEEL_TO_TOE)};
			float off = front ? ${f(-HEEL_TO_TOE)} : - reach;
			float part = fract( 2.0 * u );
			float foot = mix( down, off, stands ? part : 0.5 + 0.5 * cos( ${f(Math.PI)} * part ) );
			foot = mix( front ? ${f(-HEEL_TO_TOE)} : ${f(HEEL_TO_TOE)}, foot, aWay.z ) * abs( across );
			shift = foot - ( front ? legs.w : - legs.w );
			lift = stands ? 0.0 : swing * ${f(LIFT)};
		} else lift = front == ( aAt.w < 1.0 ) ? swing * ${f(LIFT_AHEAD)} : 0.0;
	}
	float size = aWho.w / ${f(SCALE)};
	float along = ( at.x - legs.z + shift * low ) * size;
	// The picture walks to the right. Whoever goes to the left has it turned over, and from in front half of them have.
	if ( side && aWay.z > 0.0 ? across < 0.0 : aWay.w > 0.5 ) along = - along;
	float up = ( at.y + ( lift * low + ${f(RISE)} * swing * ( 1.0 - low ) ) * aWay.z ) * size;
	vec2 stand = aAt.xz - way * 0.012 * position.z;
	vec3 p = vec3( stand.x + right.x * along, aAt.y + up, stand.y + right.y * along );
	vSheet = vec2( ( box.x + at.x ) / ${f(SHEETS[place][0])}, 1.0 - ( box.y + box.w - at.y ) / ${f(SHEETS[place][1])} );
	vShirt = aShirt * aShirt * ( 0.68 + 0.32 * aShirt );
	vLight = lightOn( aAt.xz, way ) * mix( 0.82, 1.0, smoothstep( 0.0, 0.7, up ) );
	vLook = p - cameraPosition;
	gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
}`;

const FRAGMENT = (air: string): string => /* glsl */ `
uniform sampler2D uPeople;
varying vec2 vSheet;
varying vec3 vShirt, vLight, vLook;
${air}
void main() {
	vec4 dot_ = texture2D( uPeople, vSheet, -0.6 );
	float solid = clamp( ( dot_.a - 0.42 ) / max( fwidth( dot_.a ), 1e-3 ) + 0.5, 0.0, 1.0 );
	if ( solid < 0.04 ) discard;
	// As in the crowd (arenaCrowd.ts): how much magenta there is, is how much light falls on the cloth.
	float key = max( min( dot_.r, dot_.b ) - dot_.g, 0.0 );
	vec3 rest = vec3( dot_.r - key, dot_.g, dot_.b - key ) * ( 1.0 - smoothstep( 0.5, 0.8, key / max( max( dot_.r, dot_.b ), 1e-3 ) ) );
	gl_FragColor = vec4( ( rest + vShirt * key * 1.16 ) * vLight, solid );
	#include <tonemapping_fragment>
	gl_FragColor.rgb = throughAir( gl_FragColor.rgb, vLook );
	#include <colorspace_fragment>
}`;

const SHADOW_VERTEX = /* glsl */ `
attribute vec4 aAt;
attribute float aWide;
varying vec2 vP;
void main() {
	vP = position.xy;
	vec3 p = vec3( aAt.x + position.x * aWide, aAt.y + 0.015, aAt.z + position.y * aWide * 0.8 );
	gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
}`;
const SHADOW_FRAGMENT = /* glsl */ `
varying vec2 vP;
void main() {
	float a = 1.0 - smoothstep( 0.1, 1.0, length( vP ) );
	a *= 0.5 * a;
	gl_FragColor = vec4( vec3( 0.03, 0.03, 0.05 ) * a, a );
}`;

/** Three pieces for each: the body, the leg in front and the leg behind. The third number says which. */
const CORNERS = [0, 1, 2].flatMap((piece) => [0, 0, piece, 1, 0, piece, 1, 1, piece, 0, 1, piece]);
const INDEX = [0, 1, 2].flatMap((piece) => [0, 1, 2, 0, 2, 3].map((i) => 4 * piece + i));

export class Walkers {
  readonly meshes: readonly [people: Mesh, shade: Mesh];
  private readonly passers: Passers;
  private readonly moves: readonly InstancedBufferAttribute[];
  private readonly people: IUniform<Texture | null> = { value: null };
  private readonly figures: DataTexture;

  constructor(life: Life, where: Place) {
    this.passers = new Passers(life);
    const { count, at, way, who, shirt } = this.passers;
    const table = WALKERS[life.place];
    const numbers = new Float32Array(table.length * 8);
    table.forEach((line, i) => numbers.set([line[1]!, line[2]!, line[3]!, line[4]!, line[5]!, line[6]!, line[7]!, line[8]!], 8 * i));
    this.figures = new DataTexture(numbers, 2, table.length, RGBAFormat, FloatType);
    this.figures.needsUpdate = true;

    const place = new InstancedBufferAttribute(at, 4).setUsage(DynamicDrawUsage);
    const goes = new InstancedBufferAttribute(way, 4).setUsage(DynamicDrawUsage);
    this.moves = [place, goes];
    const are = new InstancedBufferAttribute(who, 4);
    const g = new InstancedBufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(CORNERS, 3));
    g.setIndex(INDEX);
    g.setAttribute("aAt", place);
    g.setAttribute("aWay", goes);
    g.setAttribute("aWho", are);
    g.setAttribute("aShirt", new InstancedBufferAttribute(shirt, 3));
    g.instanceCount = count;
    const material = new ShaderMaterial({
      uniforms: { ...where.uniforms, uFigures: { value: this.figures }, uPeople: this.people },
      vertexShader: VERTEX(life.place, where.light),
      fragmentShader: FRAGMENT(where.air),
      side: DoubleSide,
      alphaToCoverage: true,
    });
    material.name = "walkers";
    const people = new Mesh(g, material);
    people.name = "walkers";

    const under = new InstancedBufferGeometry();
    under.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, -1, 1, 0, 1, 1, 0, 1, -1, 0], 3));
    under.setIndex([0, 1, 2, 0, 2, 3]);
    under.setAttribute("aAt", place);
    under.setAttribute("aWide", new InstancedBufferAttribute(Float32Array.from({ length: count }, (_, i) => (table[who[4 * i]!]![0] === Kind.Sits ? 0.7 : 0.46)), 1));
    under.instanceCount = count;
    const shade = new Mesh(under, effectMaterial({ vertexShader: SHADOW_VERTEX, fragmentShader: SHADOW_FRAGMENT, uniforms: {} }));
    shade.name = "walkers' shade";
    shade.renderOrder = -7;
    for (const mesh of [people, shade]) {
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
    }
    this.meshes = [people, shade];
  }

  use(sheet: Texture): void {
    this.people.value = sheet;
  }

  get textures(): readonly (Texture | null)[] {
    return [this.people.value, this.figures];
  }

  update(dt: number): void {
    this.passers.update(dt);
    for (let i = 0; i < this.moves.length; i++) this.moves[i]!.needsUpdate = true;
  }
}
