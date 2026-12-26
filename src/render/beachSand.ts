// The sand, and the painted slab the court is on. The sand's picture holds two things: its colour,
// and how much of the low sun each grain of it gets (tools/art/beach_paint.py). So where the sun is
// kept off it the footprints go flat, as they do. The court's lines come from the simulation's own
// measurements, as the arena's do, and are as sharp from anywhere.
import { BoxGeometry, type IUniform, Mesh, PlaneGeometry, type Texture, type Vector3 } from "three";
import { BASELINE_Z, CIRCLE_RADIUS, FREE_THROW_FROM_BASELINE, KEY_WIDTH, THREE_POINT_CORNER_X, THREE_POINT_RADIUS } from "../sim/constants";
import { HALF_LENGTH, HALF_WIDTH } from "../sim/match/court";
import { ARC_LINE, COURT } from "./arenaFloor";
import { SKYLIGHT, SUNLIGHT } from "./beachLight";
import { DRY, SAND_Y, SLAB_X, SLAB_Z } from "./beachPlan";
import { SKY_CHUNK } from "./beachSky";
import { ground } from "./ground";
import { logoChunk, paintFor, WORD_CHUNK } from "./logo";

const f = (n: number): string => (Number.isInteger(n) ? `${n}.0` : `${n}`);

export const SAND_CHUNK = /* glsl */ `
uniform sampler2D uSand, uField;
// The sand at 'p', where that much of the sun and that much of the sky get to it. Two scales of it take turns, so that the repeat never shows.
vec3 sandAt( vec2 p, vec2 open ) {
	vec2 at = vec2( p.x, - p.y );
	vec4 one = texture2D( uSand, at / 3.0 );
	vec4 two = texture2D( uSand, at / 4.3 + vec2( 0.37, 0.61 ) );
	vec4 soft = texture2D( uField, p / 27.0 );
	vec4 grain = mix( one, two, smoothstep( 0.38, 0.62, soft.a ) );
	float relief = pow( grain.a * 2.0, 1.25 );
	return grain.rgb * ( 0.90 + 0.22 * soft.a ) * ( ${SKYLIGHT} * open.y + ${SUNLIGHT} * relief * open.x );
}
`;

export interface GroundUniforms {
  uTime: IUniform<number>;
  uSun: IUniform<Vector3>;
  uTurn: IUniform<number>;
  uHaze: IUniform<Texture | null>;
  uSand: IUniform<Texture | null>;
  uField: IUniform<Texture | null>;
  uMarks: IUniform<Texture | null>;
  /** How much of the sun and of the sky gets to each place on the ground, with everything that stands there in the way. */
  uShade: IUniform<Texture | null>;
}

/** What the plan of light and shade covers: metres each way from the middle, and how far north and south. As in tools/art/beach_set.py. */
export const SHADE = { x: 34, north: -24, south: 34 };
/** How much of the sun gets to a place on the ground past all that stands there, and how much of the sky. */
export const SHADE_CHUNK = /* glsl */ `
uniform sampler2D uShade;
vec2 openTo( vec2 p ) {
	return texture2D( uShade, vec2( p.x / ${f(2 * SHADE.x)} + 0.5, ( ${f(SHADE.south)} - p.y ) / ${f(SHADE.south - SHADE.north)} ) ).ra;
}
`;

export function buildSand(shared: GroundUniforms): Mesh {
  const deep = 90 - DRY;
  const g = new PlaneGeometry(260, deep).rotateX(-Math.PI / 2);
  const material = ground(
    "beach sand",
    { uSand: shared.uSand, uField: shared.uField, uShade: shared.uShade, uHaze: shared.uHaze },
    `${SAND_CHUNK}\n${SHADE_CHUNK}\n${SKY_CHUNK}`,
    /* glsl */ `
	vec2 open = openTo( vAt.xz );
	open.x = min( open.x, getShadowMask() );
	gl_FragColor = vec4( sandAt( vAt.xz, open ), 1.0 );`,
    // It ends some way inland, so before it does it has gone into the haze.
    /* glsl */ `
	vec3 look = vAt - cameraPosition;
	gl_FragColor.rgb = mix( gl_FragColor.rgb, skyAt( normalize( vec3( look.x, 0.0, look.z ) ) ), smoothstep( 46.0, 92.0, length( look.xz ) ) );`,
  );
  const mesh = new Mesh(g, material);
  mesh.name = "beach sand";
  mesh.position.set(0, SAND_Y, DRY + deep / 2);
  mesh.receiveShadow = true;
  mesh.renderOrder = 3;
  return mesh;
}

const BADGE = CIRCLE_RADIUS - 0.05;

export function buildSlab(shared: GroundUniforms): Mesh {
  const tall = 0.3;
  const material = ground(
    "beach court",
    { ...shared },
    /* glsl */ `
uniform sampler2D uMarks;
uniform float uTurn, uTime;
uniform vec3 uSun;
${SAND_CHUNK}
${SHADE_CHUNK}
${SKY_CHUNK}
${COURT}
${logoChunk(paintFor)}
${WORD_CHUNK}
// Waves as they are drawn in old Japanese cloth: rings behind rings, row before row. 1 on a line of it.
float waves( vec2 p, float r ) {
	float row = floor( ( p.y - r ) / ( r * 0.5 ) ) + 1.0;
	float d = 9.0;
	for ( int i = 0; i < 4; i ++ ) {
		float y = row + float( i );
		float shift = mod( y, 2.0 ) * r;
		vec2 c = vec2( floor( ( p.x - shift ) / ( 2.0 * r ) + 0.5 ) * 2.0 * r + shift, y * r * 0.5 );
		float here = length( p - c ) / r;
		if ( d > 1.0 && here < 1.0 ) d = here;
	}
	float ring = d * 4.0;
	float soft = clamp( fwidth( ring ), 1e-3, 1.0 );
	float on = smoothstep( 0.62 - soft, 0.62 + soft, fract( ring ) ) - smoothstep( 0.98 - soft, 0.98, fract( ring ) );
	return mix( on, 0.34, smoothstep( 0.35, 0.8, soft ) );
}
`,
    /* glsl */ `
	vec2 at = vAt.xz;
	float x = abs( at.x );
	float deep = ${f(HALF_LENGTH)} - abs( at.y );
	float hoop = length( vec2( x, deep - ${f(-BASELINE_Z)} ) );
	float arc = deep < ${f(ARC_LINE)} ? x - ${f(THREE_POINT_CORNER_X)} : hoop - ${f(THREE_POINT_RADIUS)};
	float inside = within( arc ) * step( 0.0, deep );
	vec4 grit = texture2D( uSand, at.yx / 1.13 );
	float grain = 0.86 + 0.28 * grit.g;
	// violet, deeper inside the three point line
	vec3 paint = mix( vec3( 0.118, 0.078, 0.370 ), vec3( 0.062, 0.044, 0.235 ), inside );
	// bands of it lighter and darker run across the middle, like the tide
	float flow = at.y + 1.1 * sin( at.x * 0.42 + 0.6 ) + 0.5 * sin( at.x * 0.93 + 2.0 );
	float bands = within( abs( abs( flow ) - 3.4 ) - 0.42 ) + within( abs( abs( flow ) - 4.65 ) - 0.20 );
	paint = mix( paint, vec3( 0.205, 0.130, 0.560 ), bands * ( 1.0 - inside ) * 0.75 );
	// the key, from gold at the basket to pink at the line
	float key = max( x - ${f(KEY_WIDTH / 2)}, deep - ${f(FREE_THROW_FROM_BASELINE)} );
	float warm = clamp( deep / ${f(FREE_THROW_FROM_BASELINE)}, 0.0, 1.0 );
	paint = mix( paint, mix( vec3( 1.0, 0.440, 0.050 ), vec3( 0.930, 0.070, 0.250 ), warm ), within( key ) * step( 0.0, deep ) );
	// the border, in the sea's own colour
	float border = within( - max( x - ${f(HALF_WIDTH + 0.06)}, - deep - 0.06 ) );
	paint = mix( paint, mix( vec3( 0.010, 0.235, 0.270 ), vec3( 0.075, 0.460, 0.450 ), waves( at, 0.62 ) ), border );
	paint = mix( paint, vec3( 0.90, 0.80, 0.66 ), courtLines( at ) );
	// the logo in its circle, and the name behind each basket
	float side = at.y < 0.0 ? 1.0 : -1.0;
	vec2 badge = at * uTurn / ${f(BADGE)};
	if ( length( badge ) < 1.05 ) {
		vec2 square = badge * 0.5 + 0.5;
		paint = mix( paint, mix( logoGround( square ), logoWhite, markInk( square ) ), within( ( length( badge ) - 1.0 ) * ${f(BADGE)} ) );
	}
	vec2 name = vec2( at.x * side, - deep - 1.24 );
	if ( abs( name.y ) < 0.7 ) paint = mix( paint, vec3( 0.90, 0.80, 0.66 ), wordInk( vec2( name.x, name.y ), 0.92, 0.0 ) );
	paint *= grain;

	vec2 open = openTo( at );
	open.x = min( open.x, getShadowMask() );
	vec3 light = ${SKYLIGHT} * 1.1 * open.y + ${SUNLIGHT} * 0.92 * open.x;
	vec3 colour = paint * light;
	// the shine of the paint: the sun's own road down the court, and the sky low down along it
	vec3 look = normalize( vAt - cameraPosition );
	vec3 back = normalize( vec3( look.x + ( grit.r - 0.5 ) * 0.10, - look.y + ( grit.g - 0.5 ) * 0.16, look.z ) );
	float glance = 1.0 - clamp( - look.y, 0.0, 1.0 );
	float hit = max( dot( back, uSun ), 0.0 );
	colour += vec3( 1.0, 0.50, 0.17 ) * ( 0.26 * pow( hit, 14.0 ) + 0.55 * pow( hit, 90.0 ) ) * ( 0.25 + 0.75 * open.x ) * ( 0.35 + 0.65 * glance );
	colour += skyAt( back ) * 0.16 * glance * glance * glance * glance * glance;

	// sand blown over the edges of it, thin further in
	float cloud = texture2D( uField, at / 13.0 ).a;
	float wisp = texture2D( uField, at / 3.1 + 0.4 ).a;
	float off = min( ${f(SLAB_X)} - x, ${f(SLAB_Z)} - abs( at.y ) );
	float blown = ( cloud - 0.42 ) * 2.6 + ( wisp - 0.5 ) * 0.9 - off * 0.95;
	blown = smoothstep( -0.35, 0.75, blown + ( grit.g - 0.5 ) * 0.9 );
	colour = mix( colour, sandAt( at, open ), blown * 0.97 );
	gl_FragColor = vec4( colour, 1.0 );`,
  );
  const mesh = new Mesh(new BoxGeometry(2 * SLAB_X, tall, 2 * SLAB_Z), material);
  mesh.name = "beach court";
  mesh.position.y = -tall / 2;
  mesh.receiveShadow = true;
  mesh.renderOrder = -1;
  return mesh;
}
