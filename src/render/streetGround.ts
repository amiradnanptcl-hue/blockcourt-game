// The ground of the street court: the painted court on its asphalt, the pavements round it and the
// roads. All of it is worked out here from the plan (streetPlan.ts) and the simulation's own
// measurements, so every line is as sharp from anywhere. The pictures give only the grain of the
// asphalt and the concrete, and the light that the houses leave (tools/art/street_set.py).
import { type BufferGeometry, type IUniform, Mesh, type Texture, type Vector3 } from "three";
import { BASELINE_Z, CIRCLE_RADIUS, FREE_THROW_FROM_BASELINE, KEY_WIDTH, THREE_POINT_CORNER_X, THREE_POINT_RADIUS } from "../sim/constants";
import { HALF_LENGTH, HALF_WIDTH } from "../sim/match/court";
import { ARC_LINE, COURT } from "./arenaFloor";
import { SKY_CHUNK } from "./beachSky";
import { ground } from "./ground";
import { logoChunk, paintFor, WORD_CHUNK } from "./logo";
import { SKYLIGHT, STREET_AIR, SUNLIGHT } from "./streetLight";
import { AVENUE, CROSS, LANES, ROAD_Y, SHADE, SIDE } from "./streetPlan";

const f = (n: number): string => (Number.isInteger(n) ? `${n}.0` : `${n}`);

export interface StreetUniforms {
  uTime: IUniform<number>;
  uSun: IUniform<Vector3>;
  uTurn: IUniform<number>;
  uHaze: IUniform<Texture | null>;
  /** The grain of the asphalt, the grain of the concrete, and stains. */
  uGrain: IUniform<Texture | null>;
  uMarks: IUniform<Texture | null>;
  /** How much of the sun and of the sky gets to each place on the ground, past everything that stands there. */
  uShade: IUniform<Texture | null>;
}

/** Where a place is across the picture of light and shade, 0 to 1. It is drawn finer near the court. As in tools/art/street_set.py. */
export function squeeze(v: number, s: (typeof SHADE)["x" | "z"]): number {
  const off = Math.abs(v);
  const near = (Math.min(off, s.fine) / s.fine) * (s.share / 2);
  const out = (Math.max(0, off - s.fine) / (s.far - s.fine)) * ((1 - s.share) / 2);
  return Math.min(1, Math.max(0, 0.5 + Math.sign(v) * (near + out)));
}

const pair = (of: (s: (typeof SHADE)["x" | "z"]) => number): string => `vec2( ${of(SHADE.x).toFixed(5)}, ${of(SHADE.z).toFixed(5)} )`;
/** `openTo` gives how much of the sun gets to a place on the ground, and how much of the sky. */
export const SHADE_CHUNK = /* glsl */ `
uniform sampler2D uShade;
vec2 openTo( vec2 p ) {
	vec2 off = abs( p );
	vec2 from = min( off, ${pair((s) => s.fine)} ) * ${pair((s) => s.share / 2 / s.fine)} + max( off - ${pair((s) => s.fine)}, vec2( 0.0 ) ) * ${pair((s) => (1 - s.share) / 2 / (s.far - s.fine))};
	vec2 at = 0.5 + sign( p ) * from;
	// Further up the avenue than the picture goes the houses' shade lies over all of it.
	return mix( texture2D( uShade, vec2( at.x, 1.0 - at.y ) ).ra, vec2( 0.06, 0.50 ), smoothstep( ${f(SHADE.z.far - 14)}, ${f(SHADE.z.far - 2)}, - p.y ) );
}
`;

/** What both kinds of ground are made of. */
const STONE_CHUNK = /* glsl */ `
uniform sampler2D uGrain;
float hash( vec2 p ) {
	p = fract( p * vec2( 0.1031, 0.1130 ) );
	p += dot( p, p.yx + 33.33 );
	return fract( ( p.x + p.y ) * p.x );
}
// Asphalt: 'worn' runs from new and black to old and grey.
vec3 asphalt( vec2 p, float worn ) {
	float grain = texture2D( uGrain, p / 2.4 ).r;
	float stain = texture2D( uGrain, p / 9.7 + 0.21 ).b;
	float wide = texture2D( uGrain, p / 37.0 + 0.63 ).b;
	return mix( vec3( 0.052, 0.054, 0.064 ), vec3( 0.150, 0.146, 0.146 ), worn ) * ( 0.45 + 1.1 * grain ) * ( 0.62 + 0.5 * stain + 0.3 * wide );
}
`;

export function buildLot(shape: BufferGeometry, shared: StreetUniforms): Mesh {
  const badge = CIRCLE_RADIUS - 0.05;
  const material = ground(
    "street court",
    { ...shared },
    /* glsl */ `
uniform sampler2D uMarks;
uniform float uTurn;
uniform vec3 uSun;
${STONE_CHUNK}
${SHADE_CHUNK}
${SKY_CHUNK}
${COURT}
${logoChunk(paintFor)}
${WORD_CHUNK}
// How far outside a rectangle with round corners a place is.
float boxed( vec2 p, vec2 size, float r ) {
	vec2 q = p - size + r;
	return length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - r;
}
`,
    /* glsl */ `
	vec2 at = vAt.xz;
	vec2 off = abs( at );
	float deep = ${f(HALF_LENGTH)} - off.y;
	float hoop = length( vec2( off.x, deep - ${f(-BASELINE_Z)} ) );
	float arc = deep < ${f(ARC_LINE)} ? off.x - ${f(THREE_POINT_CORNER_X)} : hoop - ${f(THREE_POINT_RADIUS)};
	float inside = within( arc ) * step( 0.0, deep );
	vec4 grit = texture2D( uGrain, at / 2.4 );
	float stain = texture2D( uGrain, at / 8.3 + 0.37 ).b;
	vec3 bare = asphalt( at, 0.55 );

	// two blues in rays from the middle, and a deep one inside the arc
	float round_ = atan( at.x, at.y ) * ${(24 / (2 * Math.PI)).toFixed(5)};
	float wide = max( length( vec2( dFdx( at.x ), dFdy( at.x ) ) ), length( vec2( dFdx( at.y ), dFdy( at.y ) ) ) ) * ${(24 / (2 * Math.PI)).toFixed(5)} / max( length( at ), 0.5 );
	float tooth = abs( fract( round_ ) - 0.5 );
	float ray = smoothstep( 0.25 - wide, 0.25 + wide, tooth );
	vec3 paint = mix( vec3( 0.022, 0.098, 0.420 ), vec3( 0.038, 0.170, 0.640 ), ray );
	paint = mix( paint, vec3( 0.011, 0.030, 0.150 ), inside );
	// the key, in the yellow of the cabs
	float key = max( off.x - ${f(KEY_WIDTH / 2)}, deep - ${f(FREE_THROW_FROM_BASELINE)} );
	paint = mix( paint, vec3( 0.960, 0.480, 0.012 ), within( key ) * step( 0.0, deep ) );
	float half_ = within( length( vec2( off.x, deep - ${f(FREE_THROW_FROM_BASELINE)} ) ) - ${f(CIRCLE_RADIUS)} ) * step( ${f(FREE_THROW_FROM_BASELINE)}, deep );
	paint = mix( paint, vec3( 0.620, 0.075, 0.020 ), half_ );
	// round it a band of checks, as on the cabs, and a border the colour of the ball
	float over = max( off.x - ${f(HALF_WIDTH + 0.14)}, off.y - ${f(HALF_LENGTH + 0.14)} );
	float border = within( - over );
	vec2 cell = at / 0.34;
	vec2 soft = clamp( vec2( length( vec2( dFdx( cell.x ), dFdy( cell.x ) ) ), length( vec2( dFdx( cell.y ), dFdy( cell.y ) ) ) ), 1e-3, 1.0 );
	vec2 wave = clamp( ( abs( fract( cell * 0.5 ) - 0.5 ) - 0.25 ) * 2.0 / soft, -0.5, 0.5 );
	float checks = mix( 0.5 - 2.0 * wave.x * wave.y, 0.5, smoothstep( 0.4, 1.0, max( soft.x, soft.y ) ) );
	vec3 band = mix( vec3( 0.700, 0.640, 0.520 ), vec3( 0.020, 0.022, 0.034 ), checks );
	vec3 rust = vec3( 0.780, 0.135, 0.018 );
	paint = mix( paint, mix( rust, band, within( over - 0.68 ) ), border );
	paint = mix( paint, vec3( 0.860, 0.800, 0.680 ), courtLines( at ) );
	// the logo in its circle, and the name behind each basket
	vec2 mark = at * uTurn / ${f(badge)};
	if ( length( mark ) < 1.05 ) {
		vec2 square = mark * 0.5 + 0.5;
		paint = mix( paint, mix( logoGround( square ), logoWhite, markInk( square ) ), within( ( length( mark ) - 1.0 ) * ${f(badge)} ) );
	}
	vec2 name = vec2( at.x * ( at.y < 0.0 ? 1.0 : -1.0 ), - deep - 1.55 );
	if ( abs( name.y ) < 0.8 ) paint = mix( paint, vec3( 0.900, 0.840, 0.720 ), wordInk( name, 1.02, 0.0 ) );

	// Years of feet: the paint is thin on the high grains, and gone in places.
	float worn = smoothstep( 0.68, 1.04, grit.r * 0.72 + stain * 0.62 );
	paint = mix( paint * ( 0.80 + 0.42 * grit.r ) * ( 0.86 + 0.26 * stain ), bare, worn * 0.55 );
	float edge = boxed( off, vec2( ${f(HALF_WIDTH + 1.62)}, ${f(HALF_LENGTH + 2.42)} ), 0.5 ) + ( grit.r - 0.5 ) * 0.16;
	vec3 colour = mix( bare, paint, within( edge ) );

	vec2 open = openTo( at );
	open.x = min( open.x, getShadowMask() );
	colour *= ${SKYLIGHT} * 1.05 * open.y + ${SUNLIGHT} * open.x;
	// the shine of the paint, where it looks towards the sun, and of the sky low down along it
	vec3 look = normalize( vAt - cameraPosition );
	vec3 back = normalize( vec3( look.x + ( grit.r - 0.5 ) * 0.16, - look.y + ( grit.g - 0.5 ) * 0.2, look.z ) );
	float glance = 1.0 - clamp( - look.y, 0.0, 1.0 );
	colour += vec3( 1.0, 0.72, 0.40 ) * 0.16 * pow( max( dot( back, uSun ), 0.0 ), 9.0 ) * open.x;
	colour += skyAt( back ) * 0.14 * glance * glance * glance * glance * glance * open.y;
	gl_FragColor = vec4( colour, 1.0 );`,
  );
  const mesh = new Mesh(shape, material);
  mesh.name = "street court";
  mesh.matrixAutoUpdate = false;
  mesh.receiveShadow = true;
  mesh.renderOrder = -1;
  return mesh;
}

/** The line between the two lanes behind each basket, and from there to the middle of a lane. */
const MIDDLE = -(LANES.north.east + LANES.north.west) / 2;
const LANE = Math.abs(LANES.north.east - LANES.north.west) / 2;

export function buildPavement(shape: BufferGeometry, shared: StreetUniforms): Mesh {
  const material = ground(
    "street ground",
    { uGrain: shared.uGrain, uShade: shared.uShade, uHaze: shared.uHaze },
    /* glsl */ `
${STONE_CHUNK}
${SHADE_CHUNK}
${SKY_CHUNK}
${STREET_AIR}
float dotWide;
// 1 where 'd' is less than nought, with an edge as wide as a dot.
float on( float d ) { return clamp( 0.5 - d / dotWide, 0.0, 1.0 ); }
float within2( float v, float lo, float hi ) { return on( max( lo - v, v - hi ) ); }
// Bars one after another along 'v', each 'thick' wide with 'apart' from one to the next.
float bars( float v, float apart, float thick ) { return on( abs( fract( v / apart ) - 0.5 ) * apart - thick * 0.5 ); }
vec3 flags( vec2 p ) {
	vec2 cell = p / 1.52;
	vec2 id = floor( cell );
	vec2 edge = ( 0.5 - abs( fract( cell ) - 0.5 ) ) * 1.52;
	float own = hash( id );
	float grain = texture2D( uGrain, p / 2.4 ).g;
	float stain = texture2D( uGrain, p / 6.1 + 0.4 ).b;
	vec3 stone = mix( vec3( 0.300, 0.280, 0.255 ), vec3( 0.390, 0.360, 0.315 ), own ) * ( 0.62 + 0.76 * grain ) * ( 0.70 + 0.55 * stain );
	// what people have dropped and trodden on
	vec2 spot = p * 1.9;
	vec2 at = fract( spot ) - 0.5;
	float gum = hash( floor( spot ) + 7.0 );
	stone *= 1.0 - 0.45 * step( 0.86, gum ) * ( 1.0 - smoothstep( 0.05, 0.05 + dotWide * 2.0, length( at - ( gum - 0.93 ) * 4.0 ) ) );
	float joint = 1.0 - smoothstep( 0.012, 0.016 + dotWide, min( edge.x, edge.y ) );
	return stone * ( 1.0 - 0.55 * joint * smoothstep( 0.12, 0.01, dotWide ) );
}
`,
    /* glsl */ `
	vec2 p = vAt.xz;
	vec2 off = abs( p );
	dotWide = max( length( vec2( dFdx( p.x ), dFdy( p.x ) ) ), length( vec2( dFdx( p.y ), dFdy( p.y ) ) ) ) + 1e-4;
	vec3 colour;
	if ( vAt.y > -0.004 ) {
		colour = flags( p );
		// the edge along the road is of stone, and long pieces of it
		float kerb = min( min( abs( off.y - ${f(CROSS.kerb)} ), abs( off.y - ${f(CROSS.far)} ) ), 9.0 );
		if ( p.y < - ${f(CROSS.kerb)} ) kerb = min( kerb, abs( off.x - ${f(AVENUE.road)} ) );
		if ( off.y < ${f(CROSS.kerb)} ) kerb = min( kerb, min( abs( p.x - ${f(SIDE.kerb)} ), abs( p.x - ${f(SIDE.far)} ) ) );
		colour = mix( colour, vec3( 0.40, 0.385, 0.365 ) * ( 0.7 + 0.6 * texture2D( uGrain, p / 2.4 ).g ), on( kerb - 0.17 ) );
	} else if ( vAt.y > ${f(ROAD_Y + 0.004)} ) {
		colour = vec3( 0.34, 0.325, 0.31 ) * ( 0.55 + 0.7 * texture2D( uGrain, vec2( p.x + p.y, vAt.y * 2.0 ) / 2.4 ).g );
	} else {
		float north = step( p.y, 0.0 );
		float cross_ = step( ${f(CROSS.kerb)}, off.y ) * step( off.y, ${f(CROSS.far)} );
		float avenue = step( p.y, - ${f(CROSS.far)} );
		float side = step( p.x, ${f(SIDE.kerb)} ) * step( ${f(SIDE.far)}, p.x );
		float junction = max( north * step( off.x, ${f(AVENUE.fronts + 0.6)} ), step( p.x, ${f(SIDE.kerb + 0.6)} ) * step( ${f(SIDE.far - 0.6)}, p.x ) );
		// worn pale where the wheels go
		float lane = cross_ > 0.5 ? abs( abs( off.y - ${f(MIDDLE)} ) - ${f(LANE)} ) : avenue > 0.5 ? abs( off.x - ${f(LANES.avenue.north)} ) : abs( p.x - ${f((SIDE.kerb + SIDE.far) / 2)} );
		float wheels = 1.0 - smoothstep( 0.0, 0.55, abs( lane - 0.78 ) );
		colour = asphalt( p, 0.34 + 0.26 * wheels );
		// squares that were dug up and filled
		vec2 cell = p / vec2( 5.3, 3.7 );
		vec2 id = floor( cell );
		float dug = hash( id + 3.0 );
		vec2 in_ = abs( fract( cell ) - 0.5 );
		float patch_ = step( 0.70, dug ) * on( max( in_.x - 0.20 - 0.24 * hash( id ), in_.y - 0.16 - 0.2 * hash( id + 9.0 ) ) * 4.0 );
		colour *= mix( 1.0, 0.50 + 0.9 * hash( id + 5.0 ), patch_ * 0.75 );

		float grit = texture2D( uGrain, p / 2.4 ).r;
		float stain = texture2D( uGrain, p / 5.0 ).b;
		float left = 1.0 - 0.75 * smoothstep( 0.62, 0.95, grit * 0.7 + stain * 0.62 );
		// two yellow lines down the middle, except where the streets meet
		float gold = cross_ * ( 1.0 - junction ) * on( abs( abs( off.y - ${f(MIDDLE)} ) - 0.13 ) - 0.055 );
		gold = max( gold, avenue * step( p.y, - ${f(CROSS.fronts + 1.6)} ) * on( abs( off.x - 0.13 ) - 0.055 ) );
		colour = mix( colour, vec3( 0.66, 0.36, 0.030 ), gold * left );
		// crossings where people walk over, and a line for whoever has to stop before them
		float white = north * cross_ * within2( off.x, ${f(AVENUE.road + 0.35)}, ${f(AVENUE.fronts - 0.25)} ) * bars( off.y - ${f(CROSS.kerb)}, 1.143, 0.56 );
		white = max( white, avenue * within2( - p.y, ${f(CROSS.far + 0.15)}, ${f(CROSS.fronts - 0.35)} ) * bars( p.x + ${f(AVENUE.road)}, 1.225, 0.6 ) );
		white = max( white, side * ( 1.0 - cross_ ) * within2( off.y, ${f(CROSS.kerb - 2.9)}, ${f(CROSS.kerb - 0.3)} ) * bars( p.x - ${f(SIDE.kerb)}, 1.143, 0.56 ) );
		white = max( white, north * cross_ * on( abs( off.x - 8.6 ) - 0.16 ) * step( 0.0, p.x * ( ${f(-MIDDLE)} - p.y ) ) );
		white = max( white, avenue * on( abs( p.y + ${f(CROSS.fronts + 0.75)} ) - 0.16 ) * step( p.x, -0.3 ) );
		colour = mix( colour, vec3( 0.62, 0.60, 0.56 ), white * left );
	}
	vec2 open = openTo( p );
	open.x = min( open.x, getShadowMask() );
	colour *= ${SKYLIGHT} * 1.05 * open.y + ${SUNLIGHT} * open.x;
	gl_FragColor = vec4( colour, 1.0 );`,
    /* glsl */ `
	gl_FragColor.rgb = throughAir( gl_FragColor.rgb, vAt - cameraPosition );`,
  );
  const mesh = new Mesh(shape, material);
  mesh.name = "street ground";
  mesh.matrixAutoUpdate = false;
  mesh.receiveShadow = true;
  mesh.renderOrder = 3;
  return mesh;
}
