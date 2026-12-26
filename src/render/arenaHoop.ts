// The arena's basket: a padded stand that rolls out on to the floor, a long arm, a glass board
// with a light round its edge that goes red when time is up, a shot clock over it that tells the
// real time, and a net of cord. Nothing about it but the look differs from the street's: the
// ring, the board and what the ball does off them are the simulation's.
//
// In its own space the middle of the ring is over the origin and the court is towards +z.
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  type ColorRepresentation,
  Float32BufferAttribute,
  type IUniform,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  type Texture,
  TorusGeometry,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BACKBOARD_BOTTOM, BACKBOARD_FACE_Z, BACKBOARD_HEIGHT, BACKBOARD_THICKNESS, BACKBOARD_WIDTH, RIM_HEIGHT, RIM_INNER_RADIUS, RIM_TUBE_RADIUS } from "../sim/constants";
import { Sprung } from "./basket";
import { SHADOW_ONLY } from "./environment";
import { logoChunk, paintFor, WORD_CHUNK } from "./logo";
import { NET_COLUMNS } from "./net";

const NAVY = "#12294a";
const ORANGE = "#f8640f";
const STEEL = "#59626d";
const FRAME = "#2b3d56";
const DARK = "#1b2027";
const TOP = BACKBOARD_BOTTOM + BACKBOARD_HEIGHT;
const BACK = BACKBOARD_FACE_Z - BACKBOARD_THICKNESS;
/** The cord of its net, under the lamps. */
const CORD = "#f7f6f3";
/** Where along z its foot is, and how far it tips on it under somebody who hangs on the ring, in radians. */
const FOOT = -4.5;
const DIPS = 0.0036;

const shape: BufferGeometry[] = [];
/** Whether the parts are made with square edges and not soft ones. */
let square = false;
const ink = new Color();
const normal = new Vector3();

/** Light on a still thing on the court, from the way it faces: lamps above, lit wood below, the court in front. */
function litBy(nx: number, ny: number, nz: number, y: number): number {
  const near = Math.min(1, 0.6 + y * 0.55);
  return near * (0.3 + 0.62 * Math.max(0, ny) + 0.36 * Math.max(0, nz) + 0.1 * Math.abs(nx) + 0.16 * Math.max(0, -ny));
}

/** Adds a part, painted and lit. */
function part(geometry: BufferGeometry, colour: ColorRepresentation, place?: Matrix4): void {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (place) g.applyMatrix4(place);
  g.deleteAttribute("uv");
  const at = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const colours = new Float32Array(at.count * 3);
  ink.set(colour);
  for (let i = 0; i < at.count; i++) {
    normal.fromBufferAttribute(n, i);
    const l = litBy(normal.x, normal.y, normal.z, at.getY(i));
    colours[i * 3] = ink.r * l;
    colours[i * 3 + 1] = ink.g * l;
    colours[i * 3 + 2] = ink.b * l;
  }
  g.setAttribute("color", new Float32BufferAttribute(colours, 3));
  shape.push(g);
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number, colour: ColorRepresentation): void => part(new BoxGeometry(w, h, d), colour, new Matrix4().makeTranslation(x, y, z));
const pad = (w: number, h: number, d: number, x: number, y: number, z: number, colour: ColorRepresentation, lean = 0): void =>
  part(square ? new BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * 0.3), colour, new Matrix4().makeRotationX(lean).setPosition(x, y, z));

type Place = readonly [x: number, y: number, z: number];

/** A bar from one place to another, with its edges rounded off if it is `soft`. */
function bar(from: Place, to: Place, w: number, h: number, colour: ColorRepresentation, soft = false): void {
  const a = new Vector3(...from);
  const b = new Vector3(...to);
  const way = new Vector3().subVectors(b, a);
  const length = way.length();
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), way.normalize());
  const shape = soft && !square ? new RoundedBoxGeometry(w, h, length, 2, Math.min(w, h) * 0.16) : new BoxGeometry(w, h, length);
  part(shape, colour, new Matrix4().compose(a.add(b).multiplyScalar(0.5), turn, new Vector3(1, 1, 1)));
}

const PAD_LEAN = -0.09;
/** The arm that holds the glass out over the court, and the thinner one under it. */
const ARM: { from: Place; to: Place; wide: number; tall: number } = { from: [0, 1.86, -4.55], to: [0, 3.42, -0.72], wide: 0.22, tall: 0.27 };
const BRACE: { from: Place; to: Place } = { from: [0, 1.35, -4.2], to: [0, 2.98, -0.72] };
/** A place `k` of the way along one of them, and `up` metres across it. */
const along = (a: { from: Place; to: Place }, k: number, up = 0): Place => {
  const dy = a.to[1] - a.from[1];
  const dz = a.to[2] - a.from[2];
  const long = Math.hypot(dy, dz);
  return [0, a.from[1] + dy * k + (up * dz) / long, a.from[2] + dz * k - (up * dy) / long];
};

/**
 * Everything about it that never moves, as one shape. The same for both ends. There is one with square edges for the
 * shadow: in that nobody can tell, and the soft edges of both ends cost as much as a player in every picture.
 */
function buildStill(edges: "soft" | "square"): BufferGeometry {
  shape.length = 0;
  square = edges === "square";
  // The base on its wheels, and the thick pads in front and down its sides.
  box(1.0, 0.5, 2.3, 0, 0.36, -4.55, DARK);
  pad(1.16, 0.62, 2.1, 0, 0.42, -4.5, NAVY);
  pad(1.2, 2.02, 0.42, 0, 1.05, -3.3, NAVY, PAD_LEAN);
  pad(1.22, 0.1, 0.44, 0, 0.1, -3.2, ORANGE, PAD_LEAN);
  pad(1.22, 0.07, 0.44, 0, 2.03, -3.39, ORANGE, PAD_LEAN);
  // The mast, the arm and the brace under it.
  bar([0, 0.6, -5.1], [0, 2.02, -4.35], 0.34, 0.3, FRAME, true);
  bar(ARM.from, ARM.to, ARM.wide, ARM.tall, FRAME, true);
  bar(along(ARM, 0.36, -ARM.tall / 2), along(ARM, 0.995, -ARM.tall / 2), ARM.wide + 0.02, 0.035, ORANGE);
  bar(BRACE.from, BRACE.to, 0.13, 0.12, FRAME, true);
  // What ties the two together, and the ram that lifts them.
  for (const k of [0.5, 0.74, 0.96]) bar(along(ARM, k, -0.1), along(BRACE, k - 0.06, 0.04), 0.07, 0.06, STEEL);
  bar([0, 0.9, -3.62], along(BRACE, 0.42, -0.04), 0.09, 0.09, DARK, true);
  bar([0, 1.4, -3.27], along(BRACE, 0.42, -0.04), 0.05, 0.05, "#a9b1ba");
  pad(0.34, 0.34, 1.5, 0, 2.27, -3.55, NAVY, -0.387);
  // The frame that carries the glass: a slim post at the end of the arm, and the plate the ring is bolted through to.
  box(0.15, 0.68, 0.12, 0, 3.22, BACK - 0.17, FRAME);
  box(0.24, 0.17, 0.05, 0, 3.02, BACK - 0.04, STEEL);
  box(0.08, 0.07, 0.1, 0, 3.02, BACK - 0.1, STEEL);
  for (const side of [-1, 1]) {
    bar([side * 0.1, 3.42, BACK - 0.2], [side * 0.84, TOP - 0.08, BACK - 0.03], 0.05, 0.05, STEEL);
    bar([side * 0.1, 3.05, BACK - 0.2], [side * 0.84, BACKBOARD_BOTTOM + 0.08, BACK - 0.03], 0.05, 0.05, STEEL);
    box(0.03, BACKBOARD_HEIGHT + 0.03, 0.045, side * (BACKBOARD_WIDTH / 2 + 0.012), BACKBOARD_BOTTOM + BACKBOARD_HEIGHT / 2, BACK + 0.008, "#a9b1ba");
    pad(0.07, 0.4, 0.075, side * (BACKBOARD_WIDTH / 2 + 0.01), BACKBOARD_BOTTOM + 0.16, BACK + 0.012, NAVY);
  }
  box(BACKBOARD_WIDTH + 0.05, 0.03, 0.045, 0, TOP + 0.012, BACK + 0.008, "#a9b1ba");
  pad(BACKBOARD_WIDTH + 0.09, 0.075, 0.08, 0, BACKBOARD_BOTTOM - 0.022, BACK + 0.012, NAVY);
  // The clock's case on its post.
  bar([0, TOP - 0.05, BACK - 0.06], [0, TOP + 0.16, BACK - 0.08], 0.09, 0.05, STEEL);
  pad(0.82, 0.56, 0.12, 0, TOP + 0.42, BACK - 0.1, "#0d1014");
  const merged = mergeGeometries(shape);
  shape.length = 0;
  if (!merged) throw new Error("The basket's parts do not fit together");
  return merged;
}

/** What is printed on it knows where it is on its own pad or arm, in metres. On the arm that is counted from up here. */
const ON_ARM = 10;

function buildPrint(): BufferGeometry {
  const onPad = new PlaneGeometry(1, 1.5);
  const flat = onPad.getAttribute("position");
  const at: number[] = [];
  for (let i = 0; i < flat.count; i++) at.push(flat.getX(i), flat.getY(i));
  onPad.rotateX(PAD_LEAN).translate(0, 1.16, -3.3 + 0.212 + (1.16 - 1.05) * Math.tan(PAD_LEAN) + 0.012);
  const parts: BufferGeometry[] = [onPad];
  const long = Math.hypot(ARM.to[1] - ARM.from[1], ARM.to[2] - ARM.from[2]);
  const lean = -Math.atan2(ARM.to[1] - ARM.from[1], ARM.to[2] - ARM.from[2]);
  for (const side of [1, -1]) {
    const g = new PlaneGeometry(1, ARM.tall * 0.9);
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) at.push(p.getX(i), p.getY(i) + ON_ARM);
    const [, y, z] = along(ARM, 1 - 1.25 / long);
    g.rotateY((side * Math.PI) / 2).rotateX(lean).translate(side * (ARM.wide / 2 + 0.004), y, z);
    parts.push(g);
  }
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error("The basket's print does not fit together");
  merged.setAttribute("at", new Float32BufferAttribute(at, 2));
  return merged;
}

const GLASS = /* glsl */ `
varying vec2 vAt;
uniform float uFade, uBuzz;
float line( float d, float h ) {
	float w = max( fwidth( d ), 1e-4 );
	return min( clamp( ( h - abs( d ) ) / w + 0.5, 0.0, 1.0 ), min( 1.0, 3.0 * h / w ) );
}
void main() {
	vec2 half_ = vec2( ${(BACKBOARD_WIDTH / 2).toFixed(4)}, ${(BACKBOARD_HEIGHT / 2).toFixed(4)} );
	vec2 p = abs( vAt );
	float edge = min( half_.x - p.x, half_.y - p.y );
	float ink = line( edge - 0.04, 0.025 );
	// The square: 59 by 45 cm, its bottom edge level with the ring.
	vec2 q = abs( vAt - vec2( 0.0, ${(RIM_HEIGHT - BACKBOARD_BOTTOM + 0.225 - BACKBOARD_HEIGHT / 2).toFixed(4)} ) ) - vec2( 0.295, 0.225 );
	ink = max( ink, line( max( q.x, q.y ) + 0.025, 0.025 ) );
	// Glass is mostly what is behind it: a cool film, and a slant of light where the lamps catch it.
	float slant = vAt.x * 0.8 + vAt.y;
	float sheen = smoothstep( -0.75, -0.2, slant ) * ( 1.0 - smoothstep( -0.2, 0.05, slant ) ) + 0.6 * smoothstep( 0.35, 0.5, slant ) * ( 1.0 - smoothstep( 0.5, 0.62, slant ) );
	vec3 colour = vec3( 0.62, 0.72, 0.80 );
	float solid = 0.13 + 0.10 * sheen;
	colour = mix( colour, vec3( 0.96, 0.96, 0.94 ), ink );
	solid = mix( solid, 0.97, ink );
	float light = ( 1.0 - smoothstep( 0.012, 0.03, edge ) ) * uBuzz;
	colour = mix( colour, vec3( 3.2, 0.16, 0.08 ), light );
	solid = max( solid, light );
	gl_FragColor = vec4( colour, solid * uFade );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`;

const DIGITS = /* glsl */ `
varying vec2 vAt;
uniform float uFade, uShot, uGame;
float seg( vec2 p, vec2 a, vec2 b ) {
	vec2 q = p - a;
	vec2 r = b - a;
	return length( q - r * clamp( dot( q, r ) / dot( r, r ), 0.0, 1.0 ) );
}
// A digit made of seven bars, in a cell 1 wide and 1.9 tall. Bars that are off can still just be seen.
float digit( vec2 p, int n ) {
	int on = n == 0 ? 63 : n == 1 ? 6 : n == 2 ? 91 : n == 3 ? 79 : n == 4 ? 102 : n == 5 ? 109 : n == 6 ? 125 : n == 7 ? 7 : n == 8 ? 127 : n == 9 ? 111 : 0;
	float d[ 7 ];
	d[ 0 ] = seg( p, vec2( 0.24, 1.74 ), vec2( 0.76, 1.74 ) );
	d[ 1 ] = seg( p, vec2( 0.85, 1.65 ), vec2( 0.85, 1.04 ) );
	d[ 2 ] = seg( p, vec2( 0.85, 0.86 ), vec2( 0.85, 0.25 ) );
	d[ 3 ] = seg( p, vec2( 0.24, 0.16 ), vec2( 0.76, 0.16 ) );
	d[ 4 ] = seg( p, vec2( 0.15, 0.86 ), vec2( 0.15, 0.25 ) );
	d[ 5 ] = seg( p, vec2( 0.15, 1.65 ), vec2( 0.15, 1.04 ) );
	d[ 6 ] = seg( p, vec2( 0.24, 0.95 ), vec2( 0.76, 0.95 ) );
	float w = fwidth( p.x ) + 0.02;
	float glow = 0.0;
	for ( int i = 0; i < 7; i ++ ) glow = max( glow, ( ( on >> i ) & 1 ) == 1 ? 1.0 - smoothstep( 0.075, 0.075 + w, d[ i ] ) : 0.05 * ( 1.0 - smoothstep( 0.06, 0.06 + w, d[ i ] ) ) );
	return glow;
}
void main() {
	// The seconds left to shoot, large and red.
	vec2 p = ( vAt - vec2( -0.155, -0.215 ) ) / 0.15;
	float cell = floor( p.x / 1.07 );
	float red = 0.0;
	if ( cell >= 0.0 && cell < 2.0 && p.y > 0.0 && p.y < 1.9 && uShot >= 0.0 ) {
		float n = cell < 0.5 ? floor( uShot / 10.0 ) : mod( uShot, 10.0 );
		red = digit( vec2( p.x - cell * 1.07, p.y ), int( n + 0.5 ) );
	}
	// The time left in the half, small and amber: minutes, two dots, seconds.
	p = ( vAt - vec2( -0.15, 0.105 ) ) / 0.066;
	cell = floor( p.x / 1.15 );
	float amber = 0.0;
	if ( cell >= 0.0 && cell < 4.0 && p.y > 0.0 && p.y < 1.9 ) {
		vec2 q = vec2( p.x - cell * 1.15, p.y );
		float s = mod( uGame, 60.0 );
		if ( cell == 1.0 ) amber = 1.0 - smoothstep( 0.12, 0.2, min( length( q - vec2( 0.5, 0.55 ) ), length( q - vec2( 0.5, 1.35 ) ) ) );
		else amber = digit( q, int( ( cell == 0.0 ? floor( uGame / 60.0 ) : cell == 2.0 ? floor( s / 10.0 ) : mod( s, 10.0 ) ) + 0.5 ) );
	}
	vec3 colour = vec3( 0.012, 0.013, 0.016 ) + vec3( 3.4, 0.22, 0.07 ) * red + vec3( 2.6, 1.35, 0.16 ) * amber;
	gl_FragColor = vec4( colour, uFade );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`;

const FLAT = /* glsl */ `
varying vec2 vAt;
void main() {
	vAt = position.xy;
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;

/** What both baskets read off the match. */
export interface HoopClock {
  /** Whole seconds left to shoot, or under nought for a blank face, and left in the half. */
  shot: IUniform<number>;
  game: IUniform<number>;
  /** 1 while the light round the glass is on. */
  buzz: IUniform<number>;
}

/** Both baskets are one shape, made once, and so are their shadows. */
let still: BufferGeometry | null = null;
let shade: BufferGeometry | null = null;

export class ArenaHoop extends Sprung {
  /** The basket as the floor shows it: put it in the scene where the basket is. */
  readonly mirror: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly solid: Material[] = [];
  private readonly share: IUniform<number> = { value: 1 };

  constructor(clock: HoopClock, marks: IUniform<Texture | null>) {
    super(FOOT, DIPS, CORD);
    this.group.name = "arena hoop";
    still ??= buildStill("soft");
    shade ??= buildStill("square");
    // Every part can fade, so every material is one that blends. Blending is chosen when a
    // material is first drawn, and changing it later would stall a frame.
    const body = new Mesh(still, new MeshBasicMaterial({ vertexColors: true, transparent: true }));
    const thrown = new Mesh(shade, new MeshBasicMaterial());
    thrown.castShadow = true;
    thrown.layers.set(SHADOW_ONLY);
    this.stand.add(body, thrown);

    const boardY = BACKBOARD_BOTTOM + BACKBOARD_HEIGHT / 2;
    const glass = new Mesh(new PlaneGeometry(BACKBOARD_WIDTH, BACKBOARD_HEIGHT), new ShaderMaterial({ uniforms: { uFade: this.share, uBuzz: clock.buzz }, vertexShader: FLAT, fragmentShader: GLASS, transparent: true, depthWrite: false }));
    glass.position.set(0, boardY, BACKBOARD_FACE_Z);
    glass.renderOrder = 1;
    this.stand.add(glass);

    const face = new Mesh(new PlaneGeometry(0.74, 0.48), new ShaderMaterial({ uniforms: { uFade: this.share, uShot: clock.shot, uGame: clock.game }, vertexShader: FLAT, fragmentShader: DIGITS, transparent: true }));
    face.position.set(0, TOP + 0.42, BACK - 0.036);
    this.stand.add(face);

    // The logo on the pad with the name under it, and the name along both sides of the arm, from the
    // same masks as those on the floor.
    const printed = new Mesh(
      buildPrint(),
      new ShaderMaterial({
        uniforms: { uFade: this.share, uMarks: marks },
        vertexShader: /* glsl */ `
attribute vec2 at;
varying vec2 vAt;
void main() {
	vAt = at;
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`,
        fragmentShader: /* glsl */ `
varying vec2 vAt;
uniform sampler2D uMarks;
uniform float uFade;
${logoChunk(paintFor)}
${WORD_CHUNK}
void main() {
	if ( vAt.y > 5.0 ) {
		gl_FragColor = vec4( logoWhite * 0.62, wordInk( vAt - vec2( 0.0, ${ON_ARM.toFixed(1)} ), 0.155, 0.0 ) * uFade );
		#include <tonemapping_fragment>
		#include <colorspace_fragment>
		return;
	}
	vec2 badge = vec2( vAt.x, 0.26 - vAt.y ) / 0.43;
	float d = length( badge );
	float disc = clamp( ( 1.0 - d ) / max( fwidth( d ), 1e-4 ) + 0.5, 0.0, 1.0 );
	vec2 square = badge * 0.5 + 0.5;
	vec3 logo = mix( logoGround( square ), logoWhite, markInk( square ) );
	float letters = wordInk( vec2( vAt.x, vAt.y + 0.42 ), 0.24, 0.0 );
	// Vinyl, lit from above like the pad it is on: a little brighter towards the top.
	float light = 0.9 + 0.12 * vAt.y;
	gl_FragColor = vec4( mix( logoWhite, logo, step( -0.24, vAt.y ) ) * light, max( disc, letters ) * uFade );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,
        transparent: true,
        depthWrite: false,
      }),
    );
    printed.renderOrder = 1;
    this.stand.add(printed);

    const paint = new MeshPhongMaterial({ color: "#f0501a", specular: "#ffcfa8", shininess: 46, transparent: true });
    const parts: BufferGeometry[] = [new TorusGeometry(RIM_INNER_RADIUS + RIM_TUBE_RADIUS, RIM_TUBE_RADIUS, 10, 48).rotateX(Math.PI / 2)];
    // What holds it: a plate on the glass, the spring behind the ring, and a hook for each loop of the net.
    const reach = -BACKBOARD_FACE_Z - RIM_INNER_RADIUS;
    parts.push(new BoxGeometry(0.17, 0.12, 0.02).translate(0, -0.02, BACKBOARD_FACE_Z + 0.012));
    parts.push(new BoxGeometry(0.13, 0.05, reach).translate(0, -0.012, BACKBOARD_FACE_Z + reach / 2));
    parts.push(new BoxGeometry(0.09, 0.06, 0.07).translate(0, -0.055, BACKBOARD_FACE_Z + 0.05));
    for (let i = 0; i < NET_COLUMNS; i++) {
      const a = (i / NET_COLUMNS) * Math.PI * 2;
      parts.push(new BoxGeometry(0.008, 0.02, 0.008).translate(Math.cos(a) * RIM_INNER_RADIUS, -0.014, Math.sin(a) * RIM_INNER_RADIUS));
    }
    const rim = new Mesh(mergeGeometries(parts) ?? parts[0], paint);
    rim.castShadow = true;
    rim.position.z = -BACKBOARD_FACE_Z;
    this.ring.add(rim);
    this.solid.push(body.material, paint);

    this.mirror = new Mesh(
      still,
      new ShaderMaterial({
        uniforms: { uFade: this.share },
        vertexShader: /* glsl */ `
attribute vec3 color;
varying vec4 vInk;
void main() {
	// The higher it is, the less of it a floor that is not quite a mirror keeps.
	vInk = vec4( color, exp( -0.42 * position.y ) );
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`,
        fragmentShader: /* glsl */ `
varying vec4 vInk;
uniform float uFade;
void main() {
	gl_FragColor = vec4( vInk.rgb, vInk.a * uFade );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,
        transparent: true,
      }),
    );
    this.mirror.name = "arena hoop mirrored";
    this.mirror.scale.y = -1;
  }

  protected fade(share: number): void {
    for (const m of this.solid) m.opacity = share;
    this.share.value = share;
    this.mirror.visible = share > 0;
  }
}
