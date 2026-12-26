// What makes one athlete ten different people, in the colours of any of eight teams. Everyone is
// drawn from the same mesh and wears the same drawing of a kit: white cloth with its folds, and a map
// of where its panels and piping are. This works the rest over it on the graphics chip: the team's
// colours, the pattern in its cloth, its name and crest, and each player's own number, skin, build,
// sleeves and shoes, and the ATOSHI logo that everyone wears. A head is a player's own and brings two
// small pictures of its own, and a face that moves: a shout, a smile, a let-down and a blink
// (feelings.ts). It also says how light falls on each of them: skin lets some through and
// shines with sweat, hair and cloth are dull, a shoe is not. All of it is one program, and a shirt can
// be changed for any other between two pictures.
import { Color, MeshLambertMaterial, type Texture, Vector2, Vector3, Vector4 } from "three";
import type { Kit, Shade } from "../levels/teams";
import { TEAM_IDS, type TeamId } from "../sim/match/teams";
import { logoChunk, paintFor } from "./logo";
import { Part } from "./look";
import type { Cover, Person } from "./people";

/** Where a number goes on the vest and how the digits are laid out, and how far a face moves. It comes with the athlete file. */
export interface Placing {
  /** Metres up the standing athlete to the middle of the digits, and how tall their picture stands. */
  front: { centre: number; tall: number };
  back: { centre: number; tall: number };
  /** One digit's cell on the sheet: its width over its height. */
  cell: number;
  /** How wide the ink of each digit is, 0 to 9, and the space set between two of them, in cell heights. */
  widths: readonly number[];
  gap: number;
  /** How far, in metres, the whole of a shout, a smile, a let-down and a blink can take a point of the face (tools/art/heads/express.py). */
  feels: readonly number[];
}

/** Who is wearing what: whose name, crest and pattern, in which of that team's two kits. */
export interface Look {
  club: TeamId;
  kit: Kit;
  who: Person;
}

/** What comes with one of the ten heads. */
export interface Head {
  /** Its colours, and which way its surface leans (red and green) with how dull it is (blue: 0 skin, 1 hair or a headband). */
  map: Texture | null;
  lie: Texture | null;
  /** How hard the body's painted red, green and blue are pushed up or down to be the skin of this face. All ones is the skin as painted. */
  tone: readonly [number, number, number];
}

/** What every shirt is printed from, or nothing where there are no pictures. */
export interface Prints {
  /** The kit's own map of where the trim is (red) and where the piping is (green): tools/art/pictures.py. */
  dye: Texture | null;
  /** The sheet of digits, names, crests and patterns, and the mark of the logo: tools/art/team_marks.py. */
  marks: Texture | null;
}

const ALWAYS = { black: "#17191e", white: "#f0efec" } as const;

/** Something sewn on to the kit: on which part, on its front or its back, where its middle is on the standing athlete (metres to their left and up), and how wide. */
export interface Badge {
  part: number;
  front: boolean;
  x: number;
  y: number;
  wide: number;
}

/** The logo is over the heart, between the shoulder blades above the number, and on the left leg of the shorts. The team's crest is on the right leg. */
export const BADGES = {
  chest: { part: Part.Vest, front: true, x: 0.1095, y: 1.6215, wide: 0.046 },
  back: { part: Part.Vest, front: false, x: 0, y: 1.632, wide: 0.076 },
  leg: { part: Part.Shorts, front: true, x: 0.107, y: 0.765, wide: 0.085 },
  crest: { part: Part.Shorts, front: true, x: -0.107, y: 0.765, wide: 0.104 },
} as const satisfies Record<string, Badge>;
const badge = (b: Badge): string => `vec3( ${b.x.toFixed(4)}, ${b.y.toFixed(4)}, ${b.wide.toFixed(4)} )`;

/** The sheet in its own dots: how big it is, and where on it each kind of thing begins (tools/art/team_marks.py). The mark of the logo is in its top left corner, in the blue, and the patterns are in the blue under it. */
const SHEET = { wide: 1024, high: 448 };
const DIGIT = { wide: 96, high: 128 };
const NAME = { wide: 256, high: 96, top: 128, across: 4 };
const CREST = { wide: 128, top: 320 };
const WEAVE = { wide: 128, high: 256, top: 128 };
/** The kit's map is this wide. On both, from all ink to none takes this many dots to either side of an edge. */
const DYE_WIDE = 1024;
const REACH = 3;
/** The name across the chest: how wide its cell is, in metres, how far its middle is above the number's, and how far below that middle the number may begin. */
const NAME_WIDE = 0.269;
const NAME_ABOVE = 0.119;
const NAME_FOOT = 0.0462;
/** The pattern covers this much of the kit, in metres: across, and up from the hem of the shorts. */
const WOVEN = { wide: 0.525, high: 1.05, from: 0.655 };

/** What a shade comes out as in this kit. One that is written out is itself in any of them. */
export function hue(shade: Shade | `#${string}`, kit: Kit): string {
  if (shade[0] === "#") return shade;
  return shade === "black" || shade === "white" ? ALWAYS[shade] : kit[shade as "cloth" | "trim" | "ink"];
}

/** The loose things on a player that swing by themselves, by place in the list a shirt is given: the vest, the two legs of the shorts, and hair that hangs. */
export const Loose = { Vest: 0, LegL: 1, LegR: 2, Hair: 3 } as const;
export const SWAYS = 4;

/** Two digits are set this much smaller than one, so they fit between the armholes. */
const TWO_DIGITS = 0.84;
/** Where the tens end when there are none: further left than anything on a shirt. */
const NO_TENS = -9;
/** How light every shoe is painted, on average and in linear light: tools/art/kit.py. */
export const SHOE_GREY = 0.775;

// Part numbers, as src/render/look.ts has them: 0 vest, 1 shorts, 2 skin, 3 shoes, 4 socks, 6 head, 7 inside the mouth.

// A mesh with no moving face has none of the four: what it reads for them is no movement and no fold.
const VERTEX_HEAD = /* glsl */ `
attribute vec4 _look;
attribute vec4 _feel_0;
attribute vec4 _feel_1;
attribute vec4 _feel_2;
attribute vec4 _feel_3;
uniform float uBulk;
uniform vec4 uFeel;
uniform vec3 uSway[ 4 ];
varying vec4 vShirt;
varying float vLimb;
`;

// As the athlete stands at rest, before any bone moves it: how far across, how high, which
// way the surface faces, and which part it is. Then how far down an arm it is, or on a face how deep a fold it is in.
const vertexBody = (reach: readonly number[]): string => /* glsl */ `
float athletePart = floor( _look.x * 255.0 / 16.0 + 0.01 );
vShirt = vec4( position.x, position.y, normal.z, athletePart );
vLimb = _look.y;
transformed += normal * ( _look.z * uBulk );
if ( athletePart > 5.5 ) {
	transformed += ${reach.map((most, k) => `( uFeel.${"xyzw"[k]} * ${most.toFixed(4)} ) * _feel_${k}.xyz`).join(" + ")};
	vLimb = dot( uFeel, 1.0 - vec4( _feel_0.w, _feel_1.w, _feel_2.w, _feel_3.w ) );
}
`;

// Once the bones have placed it, whatever is loose trails behind. Cloth that is blown on to the
// body stops there, so the front of a hem lies against the leg while the back of it flies.
const VERTEX_LOOSE = /* glsl */ `
if ( athletePart < 1.5 ) {
	vec3 blown = _look.y * ( athletePart < 0.5 ? uSway[ 0 ] : mix( uSway[ 2 ], uSway[ 1 ], smoothstep( -0.05, 0.05, position.x ) ) );
	vec3 out_ = normalize( objectNormal );
	transformed += blown - out_ * min( 0.0, dot( blown, out_ ) + 0.006 );
} else if ( athletePart > 5.5 ) {
	transformed += _look.y * uSway[ 3 ];
}
`;

const FRAGMENT_HEAD = /* glsl */ `
uniform sampler2D uDye;
uniform sampler2D uMarks;
uniform sampler2D uHead;
uniform sampler2D uHeadLie;
uniform vec3 uCloth;
uniform vec3 uWeave;
uniform vec3 uTrim;
uniform vec3 uInk;
uniform float uClub;
uniform vec3 uFills;
uniform vec3 uNumber;
uniform vec3 uShift;
uniform vec2 uFront;
uniform vec2 uBack;
uniform float uCell;
uniform vec3 uTone;
uniform vec3 uShoe;
uniform vec2 uCovers[ 4 ];
uniform vec3 uCoverInk[ 4 ];
varying vec4 vShirt;
varying float vLimb;
// How the part being drawn takes the light, for the lamps below: how far light wraps round it, how
// brightly it shines and how tightly, how much sweat there is on it, how much of the sky it throws back
// at its edge, how deep its hollows are, and how open to the sky it is, as that is baked into its drawing.
vec3 athleteWrap = vec3( 0.0 );
float athleteShine = 0.0;
float athleteFine = 12.0;
float athleteSweat = 0.0;
float athleteEdge = 0.0;
float athleteRelief = 1.0;
float athleteOpen = 1.0;
float weigh( vec3 c ) {
	return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
}
// Ink out of a sheet, its edge one dot of the screen wide. 'dots' is how much of the sheet a dot covers: where
// that is more than the edge, the ink is as grey as it would be from that far off.
vec2 inked( vec2 v, float dots ) {
	return clamp( 0.5 + ( v - 0.5 ) * max( 1.0, ${(2 * REACH).toFixed(1)} / max( dots, 0.2 ) ), 0.0, 1.0 );
}
float within( vec2 at ) {
	vec2 in_ = step( vec2( 0.0 ), at ) * step( at, vec2( 1.0 ) );
	return in_.x * in_.y;
}
`;

// On the drawing a shoulder lies a few dots from white cloth. From some way off the two run into one
// another, and a pale line would go round the arm. Skin has nothing fine in it that could flicker, so it
// is read two sizes sharper than it is seen.
const FRAGMENT_MAP = /* glsl */ `
#ifdef USE_MAP
	diffuseColor *= texture2D( map, vMapUv, vShirt.w > 1.5 && vShirt.w < 2.5 ? -2.0 : 0.0 );
#endif
`;

// Every colour is laid on the white cloth the kit is drawn in, so it takes the folds and the shadow
// drawn there. A number, a name, a crest and the logo never lie over one another: which of them is
// here is settled first, and the sheet they are all on is looked at once.
const FRAGMENT_BODY = /* glsl */ `
vec3 athleteLie = vec3( 0.5, 0.5, 0.0 );
#ifdef USE_NORMALMAP
	if ( vShirt.w > 6.5 ) athleteLie.z = 0.0;
	else if ( vShirt.w > 5.5 ) athleteLie = texture2D( uHeadLie, vNormalMapUv ).xyz;
	else athleteLie.xy = texture2D( normalMap, vNormalMapUv ).xy;
#endif
{
	float part = floor( vShirt.w + 0.5 );
	vec3 c = diffuseColor.rgb;
	vec2 stepX = dFdx( vShirt.xy );
	vec2 stepY = dFdy( vShirt.xy );
	float across = 0.7 * length( abs( stepX ) + abs( stepY ) ); // metres of the athlete to a dot of the screen
	#ifdef USE_MAP
		float fine = ${(0.7 * DYE_WIDE).toFixed(1)} * length( fwidth( vMapUv ) ); // and dots of the kit's map
	#endif
	if ( part < 1.5 ) {
		float facing = vShirt.z;
		vec2 seen = vec2( facing > 0.0 ? vShirt.x : - vShirt.x, vShirt.y ); // to the right and up, for whoever looks at it
		vec2 woven = clamp( vec2( vShirt.x / ${WOVEN.wide.toFixed(3)} + 0.5, 1.0 - ( vShirt.y - ${WOVEN.from.toFixed(3)} ) / ${WOVEN.high.toFixed(3)} ), 0.0, 1.0 );
		woven = vec2( ( uClub + woven.x ) * ${(WEAVE.wide / SHEET.wide).toFixed(6)}, 1.0 - ( ${WEAVE.top.toFixed(1)} + woven.y * ${WEAVE.high.toFixed(1)} ) / ${SHEET.high.toFixed(1)} );
		vec3 dyed = mix( uCloth, uWeave, inked( texture2D( uMarks, woven ).bb, ${(WEAVE.wide / WOVEN.wide).toFixed(1)} * across ).x );
		#ifdef USE_MAP
			vec2 dye = inked( texture2D( uDye, vMapUv ).rg, fine );
			dyed = mix( mix( dyed, uInk, dye.g ), uTrim, dye.r );
		#endif
		vec2 spot = vec2( 0.0 ); // where on the sheet, in its dots from the top left corner
		float scale = 1.0; // and how many of them there are to a metre
		float on = 0.0;
		float fill = 0.0;
		vec3 sewn = part > 0.5 ? ${badge(BADGES.leg)} : facing > 0.0 ? ${badge(BADGES.chest)} : ${badge(BADGES.back)};
		vec2 square = vec2( sign( facing ) * ( vShirt.x - sewn.x ), sewn.y - vShirt.y ) / sewn.z + 0.5;
		vec2 corner = abs( square - 0.5 ) - 0.3;
		bool logo = max( corner.x, corner.y ) < 0.25 && ( part < 0.5 || facing > 0.0 );
		if ( logo ) {
			// The logo has a ground of its own, on a square with the corners rounded off.
			float inside = 0.2 - length( max( corner, 0.0 ) ) - min( max( corner.x, corner.y ), 0.0 );
			on = clamp( inside * sewn.z / max( across, 1e-5 ) + 0.5, 0.0, 1.0 ) * step( 0.3, abs( facing ) );
			square = clamp( square, 0.0, 1.0 );
			spot = square * ${CREST.wide.toFixed(1)};
			scale = ${CREST.wide.toFixed(1)} / sewn.z;
		} else if ( part > 0.5 ) {
			const vec3 crest = ${badge(BADGES.crest)};
			vec2 at = vec2( seen.x - crest.x, crest.y - seen.y ) / crest.z + 0.5;
			on = within( at ) * smoothstep( 0.2, 0.4, facing );
			spot = vec2( uClub + at.x, at.y ) * ${CREST.wide.toFixed(1)} + vec2( 0.0, ${CREST.top.toFixed(1)} );
			scale = ${CREST.wide.toFixed(1)} / crest.z;
			fill = uFills.z;
		} else if ( facing > 0.0 && seen.y > uFront.x + ${(NAME_ABOVE - NAME_FOOT).toFixed(4)} ) {
			scale = ${(NAME.wide / NAME_WIDE).toFixed(2)};
			vec2 at = vec2( seen.x, uFront.x + ${NAME_ABOVE.toFixed(4)} - seen.y ) * scale / vec2( ${NAME.wide.toFixed(1)}, ${NAME.high.toFixed(1)} ) + 0.5;
			on = within( at ) * smoothstep( 0.25, 0.45, facing );
			float row = floor( uClub / ${NAME.across.toFixed(1)} );
			spot = vec2( ( uClub - row * ${NAME.across.toFixed(1)} + at.x ) * ${NAME.wide.toFixed(1)}, ${NAME.top.toFixed(1)} + ( row + at.y ) * ${NAME.high.toFixed(1)} );
			fill = uFills.y;
		} else {
			vec2 place = facing > 0.0 ? uFront : uBack;
			float tall = place.y * uNumber.z;
			vec2 at = vec2( seen.x, place.x - seen.y ) / tall;
			// Half way across the space between them one digit ends and the other begins.
			bool tens = at.x < uShift.z;
			at = vec2( ( at.x - ( tens ? uShift.x : uShift.y ) ) / uCell, at.y ) + 0.5;
			on = within( at ) * smoothstep( 0.25, 0.45, abs( facing ) );
			spot = vec2( ( ( tens ? uNumber.x : uNumber.y ) + at.x ) * ${DIGIT.wide.toFixed(1)}, at.y * ${DIGIT.high.toFixed(1)} );
			scale = ${DIGIT.high.toFixed(1)} / tall;
			fill = uFills.x;
		}
		const vec2 sheet = vec2( ${SHEET.wide.toFixed(1)}, ${SHEET.high.toFixed(1)} );
		vec3 ink = textureGrad( uMarks, vec2( spot.x, sheet.y - spot.y ) / sheet, stepX * scale / sheet, stepY * scale / sheet ).rgb;
		if ( logo ) dyed = mix( dyed, mix( logoGround( square ), logoWhite, inked( ink.bb, across * scale ).x ), on );
		else {
			ink.rg = inked( ink.rg, across * scale ) * on;
			dyed = mix( mix( dyed, mix( uTrim, uInk, fill ), ink.g ), mix( uInk, uTrim, fill ), ink.r );
		}
		athleteOpen = min( 1.0, weigh( c ) * 1.1 );
		c *= dyed;
		athleteWrap = vec3( 0.12 );
		athleteShine = 0.06;
		athleteFine = 9.0;
		athleteEdge = 0.36;
		athleteRelief = 1.25;
	} else if ( part < 2.5 ) {
		float worn = clamp( weigh( c ) / 0.054, 0.35, 1.3 );
		athleteOpen = min( 1.0, worn );
		int limb = vShirt.x > 0.0 ? 0 : 1;
		// how fast each changes from dot to dot, before one is chosen: at the shoulder the choice changes
		vec2 grain = fwidth( vec2( vLimb, vShirt.y ) );
		float along = vLimb;
		float soft = grain.x;
		float skin = 1.0;
		if ( vLimb < 0.012 ) {
			limb += 2;
			along = vShirt.y;
			soft = grain.y;
			skin = step( vShirt.y, 0.95 );
		}
		vec2 cover = uCovers[ limb ];
		soft = clamp( soft, 0.0015, 0.02 );
		float on = skin * smoothstep( cover.x - soft, cover.x + soft, along ) * ( 1.0 - smoothstep( cover.y - soft, cover.y + soft, along ) );
		// its hems are sewn double: a darker line just inside each end
		float hem = min( along - cover.x, cover.y - along ) * ( limb > 1 ? 1.0 : 0.6 );
		float seam = 1.0 - 0.3 * ( 1.0 - smoothstep( 0.004, 0.007, abs( hem - 0.012 ) ) );
		c = uTone * c / ( 1.0 + ( uTone - 1.0 ) * c );
		c = mix( c, uCoverInk[ limb ] * worn * seam, on );
		athleteWrap = mix( vec3( 0.34, 0.2, 0.15 ), vec3( 0.1 ), on );
		athleteShine = mix( 0.15, 0.06, on );
		athleteFine = mix( 14.0, 10.0, on );
		athleteSweat = 0.34 * ( 1.0 - on );
		athleteEdge = 0.42;
		athleteRelief = 1.6;
	} else if ( part < 3.5 ) {
		float dyed = smoothstep( 0.8, 0.95, diffuseColor.a );
		c = mix( c, uShoe * min( c / ${SHOE_GREY}, vec3( 1.3 ) ), dyed );
		#ifdef USE_MAP
			c *= mix( vec3( 1.0 ), uTrim, inked( texture2D( uDye, vMapUv ).rr, fine ).x );
		#endif
		athleteOpen = min( 1.0, weigh( diffuseColor.rgb ) / ${SHOE_GREY} );
		athleteWrap = vec3( 0.05 );
		athleteShine = 0.2;
		athleteFine = 26.0;
		athleteSweat = 0.25;
		athleteEdge = 0.42;
	} else if ( part < 4.5 ) {
		#ifdef USE_MAP
			c *= mix( vec3( 1.0 ), uTrim, inked( texture2D( uDye, vMapUv ).rr, fine ).x );
		#endif
		athleteOpen = min( 1.0, weigh( diffuseColor.rgb ) * 1.1 );
		athleteWrap = vec3( 0.2 );
		athleteEdge = 0.28;
	} else if ( part > 6.5 ) {
		// Inside the mouth nothing is drawn: teeth from -5 to 5 across, from 0 in the gum to 1 at their edge, and below nought it is dark
		vec2 at = vec2( 0.0, -1.0 );
		float soft = 0.1;
		#ifdef USE_MAP
			at = vMapUv * vec2( 16.0, 2.0 ) - vec2( 8.0, 1.0 );
			soft = clamp( fine * ${(2 / (0.7 * DYE_WIDE)).toFixed(6)}, 0.02, 0.5 );
		#endif
		const vec3 dark = vec3( 0.020, 0.004, 0.004 );
		if ( at.y < 0.0 ) c = mix( vec3( 0.16, 0.035, 0.032 ), dark, smoothstep( 0.0, 0.83, - at.y ) );
		else {
			float u = abs( at.x );
			float off = abs( fract( u ) - 0.5 ) * 2.0;
			float off4 = off * off * off * off;
			c = vec3( 0.68, 0.61, 0.50 ) * ( 1.0 - 0.5 * off4 * off4 * off * off * max( 0.0, 1.0 - 6.0 * soft ) );
			c = mix( vec3( 0.30, 0.075, 0.07 ), c, smoothstep( - soft, soft, at.y - 0.2 - 0.12 * off * off ) );
			c = mix( c, dark, smoothstep( - soft, soft, at.y - 1.0 + 0.14 * off4 ) * step( 0.02, off4 ) );
			c *= ( 1.0 - 0.8 * smoothstep( 1.0, 4.6, u ) ) * ( 0.55 + 0.45 * smoothstep( 0.0, 0.8, at.y ) );
			athleteShine = 0.12;
			athleteFine = 24.0;
		}
		diffuseColor.a = 1.0;
		athleteWrap = vec3( 0.5 );
	} else {
		// a head has a picture of its own, and nothing in it is cut out. Where a face folds, less light gets in
		#ifdef USE_MAP
			c = texture2D( uHead, vMapUv ).rgb;
		#endif
		c *= 1.0 - clamp( vLimb, 0.0, 0.92 );
		diffuseColor.a = 1.0;
		float dull = athleteLie.z;
		athleteOpen = 1.0 - clamp( vLimb, 0.0, 0.92 );
		athleteWrap = mix( vec3( 0.34, 0.2, 0.15 ), vec3( 0.25 ), dull );
		athleteShine = mix( 0.15, 0.03, dull );
		athleteFine = mix( 14.0, 11.0, dull );
		athleteSweat = 0.3 * ( 1.0 - dull );
		athleteEdge = mix( 0.3, 0.16, dull );
	}
	diffuseColor.rgb = c;
}
`;

// The lie of the surface comes in two numbers, and the third follows from them.
const FRAGMENT_LIE = /* glsl */ `
#ifdef USE_NORMALMAP_TANGENTSPACE
	vec3 mapN = vec3( athleteLie.xy * 2.0 - 1.0, 0.0 );
	mapN.z = sqrt( max( 0.05, 1.0 - dot( mapN.xy, mapN.xy ) ) );
	mapN.xy *= normalScale * athleteRelief;
	normal = normalize( tbn * mapN );
#endif
`;

const FRAGMENT_LAMP = /* glsl */ `
void RE_Direct_Athlete( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	float facing = dot( geometryNormal, directLight.direction );
	vec3 lit = saturate( ( facing + athleteWrap ) / ( ( 1.0 + athleteWrap ) * ( 1.0 + athleteWrap ) ) );
	reflectedLight.directDiffuse += lit * directLight.color * BRDF_Lambert( material.diffuseColor );
	vec3 between = normalize( directLight.direction + geometryViewDir );
	float tip = saturate( dot( geometryNormal, between ) );
	float graze = 1.0 - saturate( dot( geometryViewDir, between ) );
	float shine = athleteShine * pow( tip, athleteFine ) + athleteSweat * pow( tip, 64.0 );
	reflectedLight.directSpecular += directLight.color * ( shine * ( 1.0 + 3.0 * graze * graze ) * saturate( facing * 5.0 ) * athleteOpen );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Athlete
`;

// Everything throws back a little of the sky and the floor round it, and most of all where it is seen
// along its side: that is what lifts a shoulder off the stands behind it. A fold, an armpit and whatever
// is turned from the eye have no sky to throw back, and little of it to be lit by.
const FRAGMENT_EDGE = /* glsl */ `
{
	reflectedLight.indirectDiffuse *= 0.45 + 0.55 * athleteOpen;
	totalEmissiveRadiance += reflectedLight.directSpecular * RECIPROCAL_PI;
	#if NUM_HEMI_LIGHTS > 0
		float turned = dot( normal, geometryViewDir );
		float away = 1.0 - saturate( turned );
		vec3 back = reflect( - geometryViewDir, normal );
		vec3 round_ = mix( hemisphereLights[ 0 ].groundColor, hemisphereLights[ 0 ].skyColor, smoothstep( -0.5, 0.7, dot( back, hemisphereLights[ 0 ].direction ) ) );
		totalEmissiveRadiance += round_ * ( RECIPROCAL_PI * athleteEdge * ( 0.03 + 0.97 * away * away * away ) * athleteOpen * athleteOpen * smoothstep( -0.3, 0.0, turned ) );
	#endif
}
`;

interface Shader {
  uniforms: Record<string, { value: unknown }>;
  vertexShader: string;
  fragmentShader: string;
}

function after(source: string, mark: string, added: string): string {
  if (!source.includes(mark)) throw new Error(`The renderer's shader has no ${mark} for the shirt to follow`);
  return source.replace(mark, `${mark}\n${added}`);
}

function instead(source: string, mark: string, added: string): string {
  if (!source.includes(mark)) throw new Error(`The renderer's shader has no ${mark} for the shirt to stand in for`);
  return source.replace(mark, added);
}

/** A cover that starts after it ends covers nothing. */
const NOWHERE = [2, -2] as const;

/** What the reflection and the shirt both have to know of a player's colours. */
export interface Colours {
  cloth: Color;
  trim: Color;
  ink: Color;
  tone: Vector3;
  shoe: Color;
  covers: Vector2[];
  coverInk: Color[];
}

export function colours({ who, kit }: Look, head: Head): Colours {
  const limbs: (Cover | null)[] = [who.arms.l, who.arms.r, who.legs.l, who.legs.r];
  return {
    cloth: new Color(kit.cloth),
    trim: new Color(kit.trim),
    ink: new Color(kit.ink),
    tone: new Vector3(head.tone[0], head.tone[1], head.tone[2]),
    shoe: new Color(hue(who.shoes, kit)),
    covers: limbs.map((c) => (c ? new Vector2(c.from, c.to) : new Vector2(...NOWHERE))),
    coverInk: limbs.map((c) => new Color(hue(c?.shade ?? "black", kit))),
  };
}

const light = (c: Color): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

/** What the shader is told. The renderer reads these afresh for every picture, so writing one is all it takes to change a shirt. */
const untold = () => ({
  uDye: { value: null as Texture | null },
  uMarks: { value: null as Texture | null },
  uHead: { value: null as Texture | null },
  uHeadLie: { value: null as Texture | null },
  uCloth: { value: new Color() },
  uWeave: { value: new Color() },
  uTrim: { value: new Color() },
  uInk: { value: new Color() },
  /** Which of the eight teams, for its place on the sheet. */
  uClub: { value: 0 },
  /** Whether the number, the name and the crest are filled with the trim and lined with the ink, 1, or the other way round, 0. */
  uFills: { value: new Vector3() },
  /** The tens, or -1 for none, the units, and how big they are set. */
  uNumber: { value: new Vector3(-1, 0, 1) },
  /** Where the middle of each of the two digits is, and where one ends and the other begins, in digit heights from the middle line. */
  uShift: { value: new Vector3(0, 0, NO_TENS) },
  uFront: { value: new Vector2() },
  uBack: { value: new Vector2() },
  uCell: { value: 1 },
  uTone: { value: new Vector3(1, 1, 1) },
  uShoe: { value: new Color() },
  uCovers: { value: [] as Vector2[] },
  uCoverInk: { value: [] as Color[] },
  uBulk: { value: 0 },
  uFeel: { value: new Vector4(0, 0, 0, 0) },
  uSway: { value: [] as readonly Vector3[] },
});

/**
 * The shirt of one player, and all that goes with it. `base` is the drawing every kit is made from,
 * and `prints` what is laid on it. `head` is what comes with the player's head: its two pictures are
 * his own. `sway` is where each loose thing hangs, in the athlete's own space (see `Loose`), and
 * `shows` how much of a shout, a smile, a let-down and a blink is on the face (see `Face`): whoever
 * moves the player writes there, and it is read each time the player is drawn.
 */
export class Shirt extends MeshLambertMaterial {
  /** Who is wearing what, and whose head goes with it: the reflection in the floor asks. */
  look: Look;
  head: Head;
  private readonly told = untold();

  constructor(
    base: MeshLambertMaterial,
    prints: Prints,
    private readonly placing: Placing,
    head: Head,
    look: Look,
    sway: readonly Vector3[] | null = null,
    shows: Vector4 | null = null,
  ) {
    super();
    this.copy(base);
    this.look = look;
    this.head = head;
    const { told } = this;
    told.uDye.value = prints.dye;
    told.uMarks.value = prints.marks;
    told.uFront.value.set(placing.front.centre, placing.front.tall);
    told.uBack.value.set(placing.back.centre, placing.back.tall);
    told.uCell.value = placing.cell;
    told.uSway.value = sway ?? Array.from({ length: SWAYS }, () => new Vector3());
    if (shows) told.uFeel.value = shows;
    this.dress(head, look);
  }

  /** Where the trim and the piping are on the kit's own drawing. */
  get dye(): Texture | null {
    return this.told.uDye.value;
  }

  /** What it is drawn with besides the pictures any material has, for sending to the graphics chip ahead of time. */
  get pictures(): (Texture | null)[] {
    const { uDye, uMarks, uHead, uHeadLie } = this.told;
    return [uDye.value, uMarks.value, uHead.value, uHeadLie.value];
  }

  /** Makes it the shirt of another team, or puts another man in it. Nothing is compiled for it. */
  dress(head: Head, look: Look): void {
    const { who, kit, club } = look;
    const { number } = who;
    if (!Number.isInteger(number) || number < 0 || number > 99) throw new Error(`A shirt cannot show the number ${number}`);
    this.look = look;
    this.head = head;
    const { told, placing } = this;
    const own = colours(look, head);
    told.uHead.value = head.map;
    told.uHeadLie.value = head.lie;
    told.uCloth.value = own.cloth;
    told.uWeave.value.set(kit.weave);
    told.uTrim.value = own.trim;
    told.uInk.value = own.ink;
    told.uClub.value = TEAM_IDS.indexOf(club);
    told.uFills.value.set(Number(kit.number === "trim"), Number(kit.name === "trim"), Number(light(own.trim) > light(own.ink)));
    const two = number > 9;
    const tens = Math.floor(number / 10);
    const units = number % 10;
    told.uNumber.value.set(two ? tens : -1, units, two ? TWO_DIGITS : 1);
    told.uShift.value.set(0, 0, NO_TENS);
    if (two) {
      // A pair is centred as a whole, each digit taking only the room its own ink needs.
      const first = placing.widths[tens] ?? placing.cell;
      const second = placing.widths[units] ?? placing.cell;
      const whole = first + placing.gap + second;
      told.uShift.value.set((first - whole) / 2, (whole - second) / 2, first + (placing.gap - whole) / 2);
    }
    told.uTone.value = own.tone;
    told.uShoe.value = own.shoe;
    told.uCovers.value = own.covers;
    told.uCoverInk.value = own.coverInk;
    told.uBulk.value = who.bulk;
  }

  override onBeforeCompile(shader: Shader): void {
    Object.assign(shader.uniforms, this.told);
    let v = after(shader.vertexShader, "#include <common>", VERTEX_HEAD);
    v = after(v, "#include <begin_vertex>", vertexBody(this.placing.feels));
    shader.vertexShader = after(v, "#include <skinning_vertex>", VERTEX_LOOSE);
    let f = after(shader.fragmentShader, "#include <common>", FRAGMENT_HEAD + logoChunk(paintFor));
    f = after(f, "#include <lights_lambert_pars_fragment>", FRAGMENT_LAMP);
    f = instead(f, "#include <map_fragment>", FRAGMENT_MAP + FRAGMENT_BODY);
    f = instead(f, "#include <normal_fragment_maps>", FRAGMENT_LIE);
    shader.fragmentShader = after(f, "#include <lights_fragment_end>", FRAGMENT_EDGE);
  }

  /** Every shirt is the same program with different numbers fed to it. */
  override customProgramCacheKey(): string {
    return "shirt";
  }
}
