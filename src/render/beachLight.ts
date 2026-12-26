// The evening light on everything at the beach that stands still. How much of the low sun gets to each
// place, and how much of the sky, was worked out once in Blender (tools/art/beach_set.py) and is kept
// in pictures, the two apart. What colour each of them is, is said here and nowhere else, so the
// ground, the huts and the palms are always in the same evening.

/** What open ground gets from the sun and what it gets from the sky, as shares of white. */
export const SUNLIGHT = "vec3( 1.42, 0.86, 0.50 )";
export const SKYLIGHT = "vec3( 0.36, 0.31, 0.46 )";

/** What a wall squarely facing the sun gets, and one with the whole sky before it. A little less than
 * they would, next to the ground, or the paint on them would burn out. */
export const WALL_SUN = "vec3( 1.98, 1.13, 0.61 )";
export const WALL_SKY = "vec3( 0.42, 0.37, 0.56 )";

/** The pictures keep the root of the light, so that shade has as many steps as sun, up to this much light. */
export const LIGHT_MOST = 1.6;

/** `lightAt` reads a place on the picture of light: sun first, then sky. */
export const LIGHT_CHUNK = /* glsl */ `
uniform sampler2D uLight;
vec2 lightAt( vec2 at ) {
	vec4 kept = texture2D( uLight, at );
	return vec2( kept.r * kept.r, kept.a * kept.a ) * ${LIGHT_MOST.toFixed(2)};
}
`;

/** The air between: things a long way off go a little into the colour of the sky behind them. Needs SKY_CHUNK. */
export const AIR_CHUNK = /* glsl */ `
vec3 throughAir( vec3 colour, vec3 look ) {
	float far = length( look );
	vec3 behind = skyAt( normalize( vec3( look.x, max( look.y, far * 0.012 ), look.z ) ) );
	return mix( colour, behind, 1.0 - exp( - far / 340.0 ) );
}
`;
