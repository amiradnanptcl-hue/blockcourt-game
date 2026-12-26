// The people who watch, drawn: a full house in the arena, and as many as there is room for at the
// beach and on the street. Each is a small picture that turns to face the camera, from a sheet of
// photographs of people who do not exist (tools/art/crowd_sheet.py). A card costs two triangles, so a
// full house costs fewer than one of the ten players. What they do comes from crowdMood.ts and is
// worked out for each card in the vertex shader: nothing is sent to the graphics chip from frame
// to frame but a handful of numbers.
import {
  Color,
  DataTexture,
  FloatType,
  Group,
  type IUniform,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  RGBAFormat,
  ShaderMaterial,
  Sphere,
  SRGBColorSpace,
  type Texture,
  Uint16BufferAttribute,
  Float32BufferAttribute,
  UniformsLib,
  UniformsUtils,
  Vector2,
  Vector3,
  Vector4,
} from "three";
import type { CrowdMood } from "./crowdMood";
import { bannersFor } from "../levels/matchUp";
import { DEFAULT_CLUBS } from "../levels/teams";
import { type Fan, Side } from "./crowdSeats";
import { figureTable, PEOPLE, POSE_DOTS, Pose, SCALE, SEATED_AHEAD, SHEET } from "./crowdSheet";

/** How many shades each side's followers come in: `Team.fans`. */
const SHADES = 5;
/** Cards nearer the eye than this are not drawn, in metres: the camera may pass over the front seats. */
const TOO_NEAR = 3.2;
/** Added to the side of whoever is on their feet from start to end. */
const ON_FEET = 8;

const f = (n: number): string => (Number.isInteger(n) ? `${n}.0` : `${n}`);

const VERTEX = /* glsl */ `
attribute vec4 aPlace; // where their feet are, and the way they face
attribute vec4 aWho;   // which person, which side (and ${ON_FEET} more if they never sit), their turn to get up, the light on them
attribute vec4 aShirt; // its colour, or below nought which of the shades of a team, and their size
uniform highp sampler2D uFigures; // where each pose of each person is on the sheet
uniform float uTime, uHome, uBeat, uTogether, uNerves;
uniform vec2 uUp, uClap, uJoy, uDismay, uGripe, uWas; // the person's own side, then the other
uniform vec4 uHow[ 2 ]; // of those who are glad: shares with their fists up, clapping over their heads and holding them, and how high they jump
uniform vec4 uFrom; // where it happened, how long ago, and how much later it reaches somebody a metre further away
uniform vec2 uTease; // behind which basket they wave their arms, and how many of them
uniform float uWave; // how far the wave has come round
uniform vec3 uFans[ ${2 * SHADES} ];
varying vec2 vSheet;
varying vec3 vShirt;
varying float vLight;
#include <fog_pars_vertex>

float chance( float n ) {
	return fract( sin( n * 91.345 + 47.853 ) * 4375.85453 );
}

void main() {
	float side = aWho.y;
	float turn = aWho.z;
	bool onFeet = side > ${f(ON_FEET)} - 0.5;
	if ( onFeet ) side -= ${f(ON_FEET)};
	bool coach = side > ${f(Side.Coach)} - 0.5;
	bool staff = side > ${f(Side.Staff)} - 0.5;
	bool bench = side > ${f(Side.First)} - 0.5 && ! staff;
	if ( bench ) side = abs( side - ${f(Side.First)} - uHome );
	bool mine = side < 0.5;
	float clap = mine ? uClap.x : uClap.y;
	float joy = mine ? uJoy.x : uJoy.y;
	float dismay = mine ? uDismay.x : uDismay.y;
	float gripe = mine ? uGripe.x : uGripe.y;
	vec4 how = mine ? uHow[ 0 ] : uHow[ 1 ];
	float a = chance( turn );
	float b = chance( turn + 0.371 );
	float c = chance( turn + 0.742 );
	// It reaches them one after the other, and each takes a moment of their own.
	float since = uFrom.z - distance( aPlace.xz, uFrom.xy ) * uFrom.w - 0.2 * c;
	float up = mix( mine ? uWas.x : uWas.y, mine ? uUp.x : uUp.y, smoothstep( 0.0, 0.14, since ) );
	// The substitutes are up before anybody.
	if ( bench ) turn *= 0.4;
	// What each does by themselves changes every few seconds, and what they do for joy every second or two: each at times of their own.
	float whim = chance( turn + 0.0137 * mod( floor( uTime / ( 5.0 + 8.0 * c ) + 9.0 * a ), 71.0 ) );
	float quick = chance( turn + 0.0213 * mod( floor( uTime * ( 0.5 + 0.5 * a ) + 5.0 * b ), 53.0 ) );
	// They clap each at their own speed, until they clap as one.
	bool shut = ( b < uTogether ? fract( uBeat + 0.06 * c ) : fract( uTime * ( 2.1 + 1.1 * b ) + c ) ) < 0.42;

	bool seat = ! staff && ! bench;
	// Those behind the basket try to put the shooter off.
	bool teases = seat && mine && aPlace.z * uTease.x > 14.2 && abs( aPlace.x ) < 10.5 && a < 0.92 * uTease.y;
	bool cheers = ! staff && turn < up;
	// The wave: each is up while it passes.
	float past = mod( uWave - 0.12 * c - atan( aPlace.x, aPlace.z ), 6.28319 );
	float crest = uWave < 0.0 || b > 0.9 ? 0.0 : smoothstep( 0.0, 0.16, past ) * ( 1.0 - smoothstep( 0.36, 0.66, past ) );
	bool rolls = seat && ! cheers && crest > 0.05;
	bool grieves = ! staff && ! cheers && ! rolls && turn > 1.0 - dismay;
	bool gripes = ! staff && ! cheers && ! rolls && ! grieves && a < gripe;
	bool stands = onFeet || coach || cheers || grieves || teases || rolls || ( gripes && a < 0.16 * gripe );
	float pose = ${f(Pose.Watch)};
	float rise = 1.0;
	float hop = 0.0;
	float sway = 0.022;
	if ( coach ) pose = gripe > 0.1 ? ${f(Pose.Over)} : up > 0.4 ? ${f(Pose.Roar)} : whim < 0.62 ? ${f(Pose.Tense)} : whim < 0.83 ? ${f(Pose.Roar)} : ${f(Pose.Over)};
	else if ( teases ) {
		pose = ${f(Pose.Roar)};
		rise = onFeet ? 1.0 : smoothstep( 0.0, 0.2, 0.92 * uTease.y - a );
		sway = 0.0;
	} else if ( rolls ) {
		pose = crest > 0.5 ? ${f(Pose.Roar)} : ${f(Pose.Tense)};
		rise = onFeet ? 1.0 : crest;
	} else if ( grieves ) {
		pose = ${f(Pose.Head)};
		rise = onFeet ? 1.0 : smoothstep( 0.0, 0.05, turn - 1.0 + dismay );
		sway = 0.035;
	} else if ( cheers ) {
		// They come up over a moment.
		rise = onFeet ? 1.0 : smoothstep( 0.0, 0.14, up - turn );
		if ( b < joy ) {
			// All of them leave the floor at once, and from then on each jumps as they like.
			float first = clamp( since / 0.46, 0.0, 1.0 );
			float later = c < 0.75 ? abs( sin( uTime * ( 5.5 + 2.0 * a ) + b * 6.283 ) ) : 0.0;
			hop = how.w * mix( 5.2 * first * ( 1.0 - first ), later, step( 1.0, first ) );
			pose = quick < how.z ? ${f(Pose.Head)} : quick < how.z + how.x ? ${f(Pose.Roar)} : quick < how.z + how.x + how.y ? ( shut ? ${f(Pose.Over)} : ${f(Pose.Roar)} ) : shut ? ${f(Pose.Tense)} : ${f(Pose.ClapUp)};
			sway = 0.02 + 0.24 * min( how.w, 0.2 );
		} else pose = a < clap ? ( shut ? ${f(Pose.Tense)} : ${f(Pose.ClapUp)} ) : whim < 0.82 ? ${f(Pose.Tense)} : ${f(Pose.Head)};
	} else if ( onFeet ) pose = staff || a > clap ? ${f(Pose.Tense)} : shut ? ${f(Pose.Tense)} : ${f(Pose.ClapUp)};
	else if ( staff ) pose = whim < 0.5 ? ${f(Pose.Watch)} : whim < 0.85 ? ${f(Pose.Own)} : ${f(Pose.Lean)};
	else if ( gripes ) pose = a < 0.16 * gripe ? ${f(Pose.Head)} : quick < 0.72 ? ${f(Pose.Talk)} : ${f(Pose.Lean)};
	else if ( a < clap ) pose = shut ? ${f(Pose.ClapShut)} : ${f(Pose.ClapOpen)};
	else pose = whim < 0.44 - 0.3 * uNerves ? ${f(Pose.Watch)} : whim < 0.66 + 0.2 * uNerves ? ${f(Pose.Lean)} : whim < 0.84 + 0.08 * uNerves ? ${f(Pose.Talk)} : ${f(Pose.Own)};

	vec2 way = cameraPosition.xz - aPlace.xz;
	float away = length( way );
	way /= max( away, 1e-3 );
	vec2 ahead = vec2( sin( aPlace.w ), cos( aPlace.w ) );
	vec2 left = vec2( ahead.y, -ahead.x );
	bool turned = dot( way, ahead ) < 0.87;
	// The turned picture is of somebody seen from their right. From their left it is turned over. From the front, half are, for variety.
	bool over = turned ? dot( way, left ) > 0.0 : c < 0.5 && ! coach;

	ivec2 line = ivec2( int( pose + 0.5 ) * ${POSE_DOTS}, int( aWho.x + 0.5 ) );
	vec4 box = texelFetch( uFigures, line + ivec2( turned ? 1 : 0, 0 ), 0 );
	vec4 middles = texelFetch( uFigures, line + ivec2( 2, 0 ), 0 );
	float middle = turned ? middles.y : middles.x;
	vSheet = vec2( ( box.x + ( over ? 1.0 - position.x : position.x ) * box.z ) / ${f(SHEET[0])}, 1.0 - ( box.y + ( 1.0 - position.y ) * box.w ) / ${f(SHEET[1])} );

	float dots = aShirt.w / ${f(SCALE)}; // metres to a dot
	// A little nearer the eye than the seat, and each by a different amount, so that no card cuts into a seat or another card.
	vec2 stand = aPlace.xz + ahead * ( stands ? 0.0 : ${f(SEATED_AHEAD)} ) + way * ( 0.24 + 0.1 * a );
	float along = ( position.x * box.z - ( over ? box.z - middle : middle ) ) * dots + position.y * sin( uTime * ( 0.5 + 0.5 * b ) * ( 1.0 + 30.0 * ( sway - 0.022 ) ) + c * 6.283 ) * sway;
	// Behind the basket they all go the same way together, and each row against the one in front.
	if ( teases ) along += position.y * 0.34 * sin( uTime * 7.4 + 3.14159 * floor( aPlace.y * 2.2 ) + 0.5 * c ) * ( over ? - 1.0 : 1.0 );
	vec3 p = vec3( stand.x + way.y * along, aPlace.y + hop + position.y * box.w * dots * mix( 0.7, 1.0, rise ), stand.y - way.x * along );
	vec4 mvPosition = viewMatrix * vec4( p, 1.0 );
	gl_Position = projectionMatrix * mvPosition;
	if ( distance( cameraPosition, vec3( aPlace.x, aPlace.y + 1.0, aPlace.z ) ) < ${f(TOO_NEAR)} ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );

	vec3 shirt = aShirt.rgb;
	if ( bench ) shirt = uFans[ side < 0.5 ? 0 : ${SHADES} ];
	else if ( shirt.r < 0.0 ) shirt = uFans[ int( - 0.5 - shirt.r ) ];
	vShirt = shirt * shirt * ( 0.68 + 0.32 * shirt );
	// Legs and laps are in the shade of the row in front.
	vLight = aWho.w * mix( onFeet ? 0.8 : 0.5, 1.0, smoothstep( 0.0, 0.55, position.y ) );
	#include <fog_vertex>
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uSheet;
uniform vec3 uTint; // the colour of the light on them
varying vec2 vSheet;
varying vec3 vShirt;
varying float vLight;
#include <fog_pars_fragment>
void main() {
	vec4 dot_ = texture2D( uSheet, vSheet, -0.6 );
	float solid = clamp( ( dot_.a - 0.42 ) / max( fwidth( dot_.a ), 1e-3 ) + 0.5, 0.0, 1.0 );
	if ( solid < 0.04 ) discard;
	// Shirts and scarves were rendered in magenta. How much of it there is, is how much light falls on the cloth.
	float key = max( min( dot_.r, dot_.b ) - dot_.g, 0.0 );
	// Where it is nearly all shirt, what is left over is only the picture's compression: dark cloth would show it as blotches.
	vec3 rest = vec3( dot_.r - key, dot_.g, dot_.b - key ) * ( 1.0 - smoothstep( 0.5, 0.8, key / max( max( dot_.r, dot_.b ), 1e-3 ) ) );
	vec3 colour = rest + vShirt * key * 1.16;
	gl_FragColor = vec4( colour * uTint * vLight, solid );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}`;

/** The table of where everything is on the sheet, one for however many crowds there are. */
let table: DataTexture | null = null;
function figures(): DataTexture {
  if (!table) {
    const numbers = figureTable();
    table = new DataTexture(numbers, numbers.length / 4 / PEOPLE, PEOPLE, RGBAFormat, FloatType);
    table.needsUpdate = true;
  }
  return table;
}

export class ArenaCrowd {
  readonly group = new Group();
  private readonly material: ShaderMaterial;
  private readonly time: IUniform<number> = { value: 0 };
  private readonly home: IUniform<number> = { value: 0 };
  private readonly beat: IUniform<number> = { value: 0 };
  private readonly together: IUniform<number> = { value: 0 };
  private readonly up: IUniform<Vector2> = { value: new Vector2() };
  private readonly clap: IUniform<Vector2> = { value: new Vector2() };
  private readonly joy: IUniform<Vector2> = { value: new Vector2(1, 1) };
  private readonly dismay: IUniform<Vector2> = { value: new Vector2() };
  private readonly nerves: IUniform<number> = { value: 0 };
  private readonly gripe: IUniform<Vector2> = { value: new Vector2() };
  private readonly was: IUniform<Vector2> = { value: new Vector2() };
  private readonly how = { value: [new Vector4(), new Vector4()] as const };
  private readonly from: IUniform<Vector4> = { value: new Vector4() };
  private readonly tease: IUniform<Vector2> = { value: new Vector2() };
  private readonly wave: IUniform<number> = { value: -1 };
  private readonly sheet: IUniform<Texture | null> = { value: null };
  /** As the colours are written, not as light, like the shirts beside them. */
  private readonly fans = Array.from({ length: 2 * SHADES }, () => new Vector3());

  /** `light` is the colour of the light on them, as a share of the white the pictures were made in. */
  constructor(crowd: readonly (readonly Fan[])[], light: readonly [r: number, g: number, b: number] = [1, 1, 1]) {
    this.group.name = "arena crowd";
    // Until its pictures come the stands are empty.
    this.group.visible = false;
    this.material = new ShaderMaterial({
      uniforms: {
        ...UniformsUtils.clone(UniformsLib.fog),
        uTime: this.time,
        uHome: this.home,
        uBeat: this.beat,
        uTogether: this.together,
        uUp: this.up,
        uClap: this.clap,
        uJoy: this.joy,
        uDismay: this.dismay,
        uNerves: this.nerves,
        uGripe: this.gripe,
        uWas: this.was,
        uHow: this.how,
        uFrom: this.from,
        uTease: this.tease,
        uWave: this.wave,
        uFigures: { value: figures() },
        uSheet: this.sheet,
        uFans: { value: this.fans },
        uTint: { value: new Vector3(...light) },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      fog: true,
      alphaToCoverage: true,
    });
    this.material.name = "arena crowd";
    const [mine, theirs] = bannersFor(DEFAULT_CLUBS, 0);
    this.dress(mine.fans, theirs.fans);
    for (const block of crowd) this.group.add(this.build(block));
  }

  private build(fans: readonly Fan[]): Mesh {
    const place = new Float32Array(fans.length * 4);
    const who = new Float32Array(fans.length * 4);
    const shirt = new Float32Array(fans.length * 4);
    const low = new Vector3(Infinity, Infinity, Infinity);
    const high = new Vector3(-Infinity, -Infinity, -Infinity);
    const at = new Vector3();
    const colour = new Color();
    fans.forEach((fan, i) => {
      place.set([fan.x, fan.y, fan.z, fan.facing], i * 4);
      who.set([fan.person, fan.side + (fan.stands ? ON_FEET : 0), fan.turn, fan.light], i * 4);
      // As it is written, not as light: the shader brings it back. Eight bits would do.
      if (typeof fan.shirt === "number") shirt.set([-1 - fan.shirt - (fan.side === Side.Away ? SHADES : 0), 0, 0, fan.size], i * 4);
      else {
        colour.set(fan.shirt).getRGB(colour, SRGBColorSpace);
        shirt.set([colour.r, colour.g, colour.b, fan.size], i * 4);
      }
      at.set(fan.x, fan.y + 1, fan.z);
      low.min(at);
      high.max(at);
    });
    const g = new InstancedBufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
    g.setIndex(new Uint16BufferAttribute([0, 1, 2, 0, 2, 3], 1));
    g.setAttribute("aPlace", new InstancedBufferAttribute(place, 4));
    g.setAttribute("aWho", new InstancedBufferAttribute(who, 4));
    g.setAttribute("aShirt", new InstancedBufferAttribute(shirt, 4));
    g.instanceCount = fans.length;
    const middle = low.clone().add(high).multiplyScalar(0.5);
    g.boundingSphere = new Sphere(middle, high.distanceTo(middle) + 1.5);
    const mesh = new Mesh(g, this.material);
    mesh.matrixAutoUpdate = false;
    return mesh;
  }

  /** Puts the followers of each side in their team's shades: the person's own side, then the other. */
  dress(mine: readonly string[], theirs: readonly string[]): void {
    const colour = new Color();
    [...mine, ...theirs].forEach((shade, i) => {
      colour.set(shade).getRGB(colour, SRGBColorSpace);
      this.fans[i]?.set(colour.r, colour.g, colour.b);
    });
  }

  use(sheet: Texture): void {
    this.sheet.value = sheet;
    this.group.visible = true;
  }

  get picture(): Texture | null {
    return this.sheet.value;
  }

  /** `home` is the team, 0 or 1, that the person plays for: its bench is the home bench. */
  update(mood: CrowdMood, dt: number, home: number): void {
    this.time.value = (this.time.value + dt) % 3600;
    this.home.value = home;
    this.beat.value = mood.beat;
    this.together.value = mood.together;
    this.up.value.set(mood.up[0], mood.up[1]);
    this.clap.value.set(mood.clap[0], mood.clap[1]);
    this.joy.value.set(mood.joy[0], mood.joy[1]);
    this.dismay.value.set(mood.dismay[0], mood.dismay[1]);
    this.nerves.value = mood.nerves;
    this.gripe.value.set(mood.gripe[0], mood.gripe[1]);
    this.was.value.set(mood.was[0], mood.was[1]);
    for (let i = 0; i < 2; i++) {
      const how = mood.how[i]!;
      this.how.value[i]!.set(how.fists, how.over, how.awe, how.jump);
    }
    const { from } = mood;
    this.from.value.set(from.x, from.z, from.since, from.slow);
    this.tease.value.set(mood.end, mood.tease);
    this.wave.value = mood.wave;
  }
}
