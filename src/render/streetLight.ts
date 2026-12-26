// The light of the late afternoon on everything round the street court that stands still. As at the
// beach (beachLight.ts), how much of the sun and of the sky gets to each place was worked out once in
// Blender (tools/art/street_set.py), and the colour of each is said here and nowhere else.

/** What open ground gets from the sun and what it gets from the sky, as shares of white. */
export const SUNLIGHT = "vec3( 1.46, 1.02, 0.60 )";
export const SKYLIGHT = "vec3( 0.40, 0.45, 0.58 )";

/** What a wall squarely facing the sun gets, and one with the whole sky before it. Half of what can be seen is in the shade, so the sky does more here than it would. */
export const WALL_SUN = "vec3( 2.20, 1.50, 0.86 )";
export const WALL_SKY = "vec3( 0.66, 0.76, 1.02 )";

/**
 * The air between: down a long street things go into the colour of the sky. It is the sky well over
 * the roofs, for lower down there are houses in the picture of it. Needs SKY_CHUNK.
 */
export const STREET_AIR = /* glsl */ `
vec3 throughAir( vec3 colour, vec3 look ) {
	float far = length( look );
	vec3 behind = skyAt( normalize( vec3( look.x, max( look.y, far * 0.36 ), look.z ) ) );
	return mix( colour, behind, 1.0 - exp( - max( far - 26.0, 0.0 ) / 400.0 ) );
}
`;
