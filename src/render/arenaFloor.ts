// The arena's floor: varnished maple with the court painted on it. The planks are a picture. The
// court's lines are worked out here from the simulation's own measurements, so they are sharp from
// any distance and are exactly where the rules say they are. The logo and the words are drawn as
// sharp, from masks (logo.ts).
//
// The varnish is what makes it look like an arena, and it is done without drawing the scene
// twice. Three things are drawn, in this order:
//   1. what a mirror lying on the floor would show of the screens, the ribbon and the lamps,
//      worked out from the plan of the arena for each point (`mirrorMaterial`),
//   2. the players and the baskets once more, upside down under the floor (mirrorCast.ts),
//   3. the floor itself, which keeps as much of what is already there as varnish throws back at
//      that angle (`floorMaterial`): little looking down, a lot looking along it.
import {
  AddEquation,
  CustomBlending,
  type IUniform,
  type Material,
  OneFactor,
  ShaderMaterial,
  ShadowMaterial,
  SrcAlphaFactor,
  type Texture,
} from "three";
import {
  BASELINE_Z,
  CIRCLE_RADIUS,
  FREE_THROW_FROM_BASELINE,
  KEY_WIDTH,
  RESTRICTED_RADIUS,
  THREE_POINT_CORNER_X,
  THREE_POINT_RADIUS,
} from "../sim/constants";
import { HALF_LENGTH, HALF_WIDTH } from "../sim/match/court";
import { BOARDS, RIBBON, ROOF, UPPER } from "./arenaPlan";
import { logoChunk, paintFor, WORD_CHUNK } from "./logo";

/** A repeat of the plank picture, in metres: tools/art/arena_paint.py prints it. */
const PLANKS = 3.648;
/** The strips of the screens' picture, and how many metres of screen one strip fills. */
export const STRIPS = 5;
export const STRIP_LENGTH = 14.4;
/** The two teams' own strips, which are painted here and are half as long. They are counted on from the picture's. */
export const CLUB_STRIPS = 4;
/** Metres a second the strips move along. */
const DRIFT = 0.864;

/** What the floor, its mirror and the screens all read. One set, so they can never disagree. */
export interface ArenaUniforms {
  uTime: IUniform<number>;
  /** The strip the screens show, the one they are going to, and how far the change has got. */
  uShow: IUniform<number>;
  uNext: IUniform<number>;
  uWipe: IUniform<number>;
  /** The same for the ribbon round the upper deck. */
  uRibbon: IUniform<number>;
  /** How bright the screens are. A basket makes them jump. */
  uGlow: IUniform<number>;
  /** 1, or -1 to turn the logo in the middle round for someone who plays the other way. */
  uTurn: IUniform<number>;
  /** The pictures: the screens' strips, the planks, and the masks of the logo and the words. */
  uLed: IUniform<Texture | null>;
  uClubs: IUniform<Texture | null>;
  uWood: IUniform<Texture | null>;
  uMarks: IUniform<Texture | null>;
}

const f = (n: number): string => (Number.isInteger(n) ? `${n}.0` : `${n}`);

/** What a strip shows at `run` metres along and `up` its height, 0 to 1. The strips move steadily to the left. */
export const LED_CHUNK = /* glsl */ `
uniform sampler2D uLed, uClubs;
uniform float uTime, uShow, uNext, uWipe, uRibbon, uGlow;
vec3 ledStrip( float row, float run, float up, float soft ) {
	float along = run / ${f(STRIP_LENGTH)} + uTime * ${f(DRIFT / STRIP_LENGTH)};
	float down = row + 1.0 - clamp( up, 0.03, 0.97 );
	vec3 light;
	if ( row > ${f(STRIPS - 0.5)} ) light = texture2D( uClubs, vec2( 2.0 * along, 1.0 - ( down - ${f(STRIPS)} ) / ${f(CLUB_STRIPS)} ), soft ).rgb;
	else light = texture2D( uLed, vec2( along, 1.0 - down / ${f(STRIPS)} ), soft ).rgb;
	return light;
}
// The boards change from one strip to the next in blinds that turn over, left to right.
vec3 ledBoard( float run, float up, float soft ) {
	float turn = smoothstep( 0.0, 1.0, uWipe * 1.6 - fract( run / 1.2 ) * 0.6 );
	return mix( ledStrip( uShow, run, up, soft ), ledStrip( uNext, run, up, soft ), turn );
}
`;

const VARY = /* glsl */ `
varying vec3 vAt;
void main() {
	vAt = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
	gl_Position = projectionMatrix * viewMatrix * vec4( vAt, 1.0 );
}`;

const endBoard = BOARDS[0];
const sideBoard = BOARDS[4];
const tableBoard = BOARDS[5];
if (!endBoard || !sideBoard || !tableBoard) throw new Error("The arena's plan has lost its screens");
const END_Z = Math.abs(endBoard.from[1]);
const END_NEAR = Math.min(Math.abs(endBoard.from[0]), Math.abs(endBoard.to[0]));
const END_FAR = Math.max(Math.abs(endBoard.from[0]), Math.abs(endBoard.to[0]));
const SIDE_X = Math.abs(sideBoard.from[0]);

/** What lies ahead of a ray that has left the floor: the near screens, the stands, the ribbon and the lamps. */
const AROUND = /* glsl */ `
float slot( float v, float lo, float hi, float soft ) {
	return smoothstep( lo - soft, lo + soft, v ) * ( 1.0 - smoothstep( hi - soft, hi + soft, v ) );
}
vec3 around( vec3 p, vec3 r ) {
	vec3 light = vec3( 0.0 );
	vec2 way = sign( r.xz );
	vec2 far = abs( r.xz ) + 1e-4;
	// the stands: dark, a little lighter low down where the court lights them
	vec2 bowl = ( vec2( ${f(13.2 + 7)}, ${f(18 + 7)} ) - way * p.xz ) / far;
	float t = min( bowl.x, bowl.y );
	float high = r.y * t;
	float row = 0.5 + 0.5 * sin( high * 13.0 );
	light += vec3( 0.062, 0.055, 0.058 ) * slot( high, 1.0, 8.6, 0.6 ) * ( 0.75 + 0.25 * row );
	// the ribbon on the front of the upper deck
	vec2 deck = ( vec2( ${f(13.2 + RIBBON.out)}, ${f(18 + RIBBON.out)} ) - way * p.xz ) / far;
	t = min( deck.x, deck.y );
	high = r.y * t;
	float run = deck.x < deck.y ? way.x * ( p.z + r.z * t ) : -way.y * ( p.x + r.x * t );
	light += ledStrip( uRibbon, run, 0.5, 3.5 ) * uGlow * slot( high, ${f(RIBBON.low)}, ${f(RIBBON.high)}, 0.5 ) * 0.9;
	light += vec3( 0.03, 0.028, 0.034 ) * slot( high, ${f(UPPER.base)}, ${f(UPPER.base + 9)}, 1.0 );
	// the lamps in the roof: rows of long bright panels over the court
	float up = max( r.y, 0.02 );
	vec2 lamp = p.xz + r.xz * ( ${f(ROOF - 2)} / up );
	vec2 cell = abs( vec2( abs( lamp.x ) - 5.4, mod( lamp.y + 1.5, 3.0 ) - 1.5 ) );
	float on = ( 1.0 - smoothstep( 0.5, 1.3, cell.x ) ) * ( 1.0 - smoothstep( 0.7, 1.45, cell.y ) ) * ( 1.0 - smoothstep( 15.0, 17.0, abs( lamp.y ) ) );
	light += vec3( 2.6, 2.5, 2.3 ) * on;
	// the screens round the floor
	float ends = ( ${f(END_Z)} - way.y * p.z ) / far.y;
	if ( ends > 0.0 ) {
		float x = p.x + r.x * ends;
		float y = r.y * ends;
		float soft = 0.05 + 0.03 * ends;
		float seen = slot( y, 0.04, 0.92, soft ) * slot( abs( x ), ${f(END_NEAR)}, ${f(END_FAR)}, 0.1 );
		light = mix( light, ledBoard( -way.y * x, y / 0.92, 1.0 + ends * 0.12 ) * uGlow, seen );
	}
	float sides = ( ${f(SIDE_X)} - way.x * p.x ) / far.x;
	if ( sides > 0.0 ) {
		float z = p.z + r.z * sides;
		float y = r.y * sides;
		float soft = 0.05 + 0.03 * sides;
		float half_ = way.x > 0.0 ? ${f(Math.abs(sideBoard.from[1]))} : ${f(Math.abs(tableBoard.from[1]))};
		float seen = slot( y, 0.04, 0.92, soft ) * ( 1.0 - smoothstep( half_ - 0.1, half_ + 0.1, abs( z ) ) );
		light = mix( light, ledBoard( way.x * z, y / 0.92, 1.0 + sides * 0.12 ) * uGlow, seen );
	}
	return light;
}
`;

/** The first of the three: the arena as a mirror lying on the floor would show it. */
export function mirrorMaterial(shared: ArenaUniforms): Material {
  const material = new ShaderMaterial({
    uniforms: { ...shared },
    vertexShader: VARY,
    fragmentShader: /* glsl */ `
uniform sampler2D uWood;
varying vec3 vAt;
${LED_CHUNK}
${AROUND}
void main() {
	vec3 look = normalize( vAt - cameraPosition );
	// No two boards lie quite level, so each throws the light a hair to one side.
	float plank = texture2D( uWood, vAt.xz / ${f(PLANKS)} ).g - 0.42;
	vec3 back = normalize( vec3( look.x + plank * 0.035, -look.y + plank * 0.05, look.z ) );
	gl_FragColor = vec4( around( vAt, back ), 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,
    depthWrite: false,
    transparent: true,
  });
  material.name = "arena mirror";
  return material;
}

/** Where the three point line turns from straight to round, in metres from the end line. */
export const ARC_LINE = Math.sqrt(THREE_POINT_RADIUS ** 2 - THREE_POINT_CORNER_X ** 2) - BASELINE_Z;

/** How much of a pixel is white paint, and what the wood under it is stained. */
export const COURT = /* glsl */ `
// The share of a pixel 'w' wide that a line covers, 'd' from its middle and 'h' to each side of it.
// Far away, where a line is thinner than a pixel, it is kept a little stronger than it should be.
float line( float d, float h ) {
	float w = max( fwidth( d ), 1e-4 );
	return min( clamp( ( h - abs( d ) ) / w + 0.5, 0.0, 1.0 ), min( 1.0, 3.0 * h / w ) );
}
float within( float d ) {
	return clamp( 0.5 - d / max( fwidth( d ), 1e-4 ), 0.0, 1.0 );
}
float courtLines( vec2 at ) {
	float x = abs( at.x );
	float deep = ${f(HALF_LENGTH)} - abs( at.y ); // from the end line, into the court
	float ring = length( at );
	float hoop = length( vec2( x, deep - ${f(-BASELINE_Z)} ) );
	float ink = 0.0;
	// the edge of the court, outside the playing area
	float edge = max( x - ${f(HALF_WIDTH)}, -deep );
	ink = max( ink, line( edge - 0.03, 0.03 ) );
	// the middle line and circle
	ink = max( ink, line( at.y, 0.025 ) * within( x - ${f(HALF_WIDTH)} ) );
	ink = max( ink, line( ring - ${f(CIRCLE_RADIUS - 0.025)}, 0.025 ) );
	// the key, the free throw line and its half circle
	float box = max( x - ${f(KEY_WIDTH / 2 - 0.025)}, deep - ${f(FREE_THROW_FROM_BASELINE - 0.025)} );
	ink = max( ink, line( box, 0.025 ) * step( 0.0, deep ) );
	float top = length( vec2( x, deep - ${f(FREE_THROW_FROM_BASELINE - 0.025)} ) );
	ink = max( ink, line( top - ${f(CIRCLE_RADIUS - 0.025)}, 0.025 ) * step( ${f(FREE_THROW_FROM_BASELINE)}, deep ) );
	// the places along the key
	float mark = max( abs( x - ${f(KEY_WIDTH / 2 + 0.05)} ) - 0.05, 0.0 );
	float place = min( min( abs( deep - 1.75 ), abs( deep - 2.6 ) ), min( abs( deep - 3.85 ), abs( deep - 4.7 ) ) );
	ink = max( ink, line( place, 0.03 ) * within( mark - 0.01 ) );
	// the three point line: an arc, and straight along the corners
	float three = deep < ${f(ARC_LINE)} ? x - ${f(THREE_POINT_CORNER_X)} : hoop - ${f(THREE_POINT_RADIUS)};
	ink = max( ink, line( three + 0.025, 0.025 ) * step( 0.0, deep ) );
	// under the basket
	float under = deep < ${f(-BASELINE_Z)} ? x - ${f(RESTRICTED_RADIUS)} : hoop - ${f(RESTRICTED_RADIUS)};
	ink = max( ink, line( under - 0.025, 0.025 ) * step( ${f(-BASELINE_Z - 0.375)}, deep ) );
	return ink;
}
`;

/** The logo in the middle fills its circle, up to the white line round it. */
const BADGE = CIRCLE_RADIUS - 0.05;
/** The lamps are this much brighter over the play than full light, so the logo's paint is held back by as much. */
const BRIGHT = 1.12;

/** The last of the three: wood, paint, light and shadow, laid over what is mirrored. */
export function floorMaterial(shared: ArenaUniforms): Material {
  const material = new ShadowMaterial({ transparent: true });
  const uniforms = { uWood: shared.uWood, uMarks: shared.uMarks, uTurn: shared.uTurn };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace("void main() {", "varying vec3 vAt;\nvoid main() {\n\tvAt = ( modelMatrix * vec4( position, 1.0 ) ).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `uniform sampler2D uWood, uMarks;\nuniform float uTurn;\nvarying vec3 vAt;\n${COURT}\n${logoChunk(paintFor)}\n${WORD_CHUNK}\nvoid main() {`)
      .replace(
        "gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );",
        /* glsl */ `
	vec2 at = vAt.xz;
	float x = abs( at.x );
	float deep = ${f(HALF_LENGTH)} - abs( at.y );
	vec3 wood = texture2D( uWood, at / ${f(PLANKS)} ).rgb;
	// The same boards again, very large and faint, so that the repeat never shows from high up.
	wood *= 0.9 + 0.24 * texture2D( uWood, at.yx / ${f(PLANKS * 6.7)} + 0.31, 3.0 ).g;
	float grain = clamp( dot( wood, vec3( 0.3, 0.55, 0.15 ) ) / 0.42, 0.35, 1.5 );
	// Inside the three point line the maple is stained a shade darker.
	float hoop = length( vec2( x, deep - ${f(-BASELINE_Z)} ) );
	float arc = deep < ${f(ARC_LINE)} ? x - ${f(THREE_POINT_CORNER_X)} : hoop - ${f(THREE_POINT_RADIUS)};
	float inside = within( arc ) * step( 0.0, deep );
	wood *= mix( vec3( 1.0 ), vec3( 0.80, 0.70, 0.60 ), inside );
	// The key and its half circle in the brand's orange, the border in its navy, grain and all.
	float key = max( x - ${f(KEY_WIDTH / 2)}, deep - ${f(FREE_THROW_FROM_BASELINE)} );
	float cap = length( vec2( x, deep - ${f(FREE_THROW_FROM_BASELINE)} ) ) - ${f(CIRCLE_RADIUS)};
	wood = mix( wood, vec3( 0.80, 0.105, 0.012 ) * ( 0.42 + 0.58 * grain ), within( key ) * step( 0.0, deep ) * 0.94 );
	float border = within( -max( x - ${f(HALF_WIDTH + 0.06)}, -deep - 0.06 ) );
	wood = mix( wood, vec3( 0.0085, 0.024, 0.062 ) * ( 0.35 + 0.65 * grain ), border * 0.97 );
	wood = mix( wood, vec3( 0.86, 0.83, 0.76 ) * ( 0.86 + 0.14 * grain ), courtLines( at ) );
	// The logo fills the circle in the middle, and the name stands under it for whoever looks from either
	// end. Behind each basket the arena's name is read from inside the court, with the logo at both ends of it.
	float side = at.y < 0.0 ? 1.0 : -1.0;
	vec2 behind = vec2( at.x * side, -deep - 1.24 );
	vec2 badge = deep > 0.0 ? at * uTurn / ${f(BADGE)} : vec2( abs( behind.x ) - 6.69, - behind.y ) / 0.5;
	if ( behind.x < 0.0 && deep < 0.0 ) badge.x = - badge.x;
	float round_ = length( badge ) * ( deep > 0.0 ? ${f(BADGE)} : 0.5 );
	float disc = within( round_ - ( deep > 0.0 ? ${f(BADGE)} : 0.5 ) );
	if ( round_ < 2.0 ) {
		vec2 square = badge * 0.5 + 0.5;
		vec3 logo = mix( logoGround( square ), logoWhite, markInk( square ) );
		wood = mix( wood, logo * ( 0.8 + 0.2 * grain ) / ${f(BRIGHT)}, disc * 0.97 );
	}
	vec2 name = deep > 0.0 ? vec2( - at.x * side, at.y * side + 2.5 ) : vec2( abs( behind.x ) - 4.52, behind.y );
	if ( behind.x < 0.0 && deep < 0.0 ) name.x = - name.x;
	if ( abs( name.y ) < 0.6 ) {
		float letters = wordInk( name, deep > 0.0 ? 0.72 : 0.86, deep < 0.0 && behind.x > 0.0 ? 1.0 : 0.0 );
		vec3 dye = deep > 0.0 ? vec3( 0.0085, 0.024, 0.062 ) * ( 0.35 + 0.65 * grain ) : vec3( 0.86, 0.85, 0.82 ) * ( 0.86 + 0.14 * grain );
		wood = mix( wood, dye, letters * 0.96 );
	}
	// The lamps: brightest over the play, falling away to the edge of the wood.
	vec2 off = max( abs( at ) - vec2( 5.0, 9.5 ), 0.0 );
	float lamp = ${f(BRIGHT)} - 0.075 * dot( off, vec2( 1.0 ) ) * ( 1.0 + 0.08 * dot( off, vec2( 1.0 ) ) );
	vec3 kept = mix( vec3( 0.40, 0.375, 0.37 ), vec3( 1.0 ), getShadowMask() );
	vec3 look = normalize( vAt - cameraPosition );
	float grazing = 1.0 + look.y;
	// What varnish throws back at this angle, and a little more, as a floor polished that day does.
	float shine = 0.06 + 0.94 * grazing * grazing * grazing * grazing * grazing;
	shine = min( shine * 1.12, 0.62 ) * ( 0.92 + 0.12 * grain );
	gl_FragColor = vec4( wood * lamp * kept * ( 1.0 - 0.55 * shine ), shine );`,
      );
  };
  material.blending = CustomBlending;
  material.blendEquation = AddEquation;
  material.blendSrc = OneFactor;
  material.blendDst = SrcAlphaFactor;
  material.name = "arena floor";
  return material;
}
