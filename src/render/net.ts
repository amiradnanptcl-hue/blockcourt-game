// The net: a diamond mesh of cord hanging from the ring. It is worked out as cord, knot by
// knot: the ball pushes the knots it touches out of its way and drags them down with it, and
// when it lets go the whole thing whips and swings until it hangs still again. It is only for
// show. The ball never feels it, so it can change no result.
import { BufferGeometry, Color, type ColorRepresentation, DoubleSide, Float32BufferAttribute, type IUniform, Mesh, ShaderMaterial, Uint16BufferAttribute, Vector2, type WebGLRenderer } from "three";
import { BALL_RADIUS, RIM_INNER_RADIUS } from "../sim/constants";

/** Loops round the ring, and rows of knots from the ring to the hem. Every other row is half a loop round. */
export const NET_COLUMNS = 12;
export const NET_ROWS = 8;
const DEPTH = 0.43;
const KNOTS = NET_COLUMNS * NET_ROWS;
/** With its middle this low, the ball is leaving the hem. */
const HEM = -DEPTH - 0.03;
const STEP = 1 / 120;
/** The cord runs along the ball, not through it. */
const TOUCH = BALL_RADIUS + 0.004;
/** Share of the ball's own speed that a knot against it picks up each step. */
const GRIP = 0.34;
/**
 * How fast the hem flies up as the ball drops out of it, in metres a second: so much whatever the ball does, so much
 * more for each metre a second of the ball's own, and never more than this. It opens as it goes, and flies up further
 * on the side the ball leaned on.
 */
const SNAP = 1.2;
const SNAP_PER = 0.5;
const SNAP_MOST = 3.2;
const SNAP_OPEN = 0.5;
const SNAP_LEAN = 4;
/** A jump longer than this in one frame is the ball being put somewhere else, not thrown there. */
const FAR = 1.5;

/** How wide the net hangs at a depth from 0, the ring, to 1, the hem: just too narrow for the ball. */
const hang = (d: number): number => RIM_INNER_RADIUS * (1 - 0.52 * d ** 0.75);

/** Where every knot is, in metres from the middle of the ring, y up. */
export class NetCord {
  readonly at = new Float32Array(KNOTS * 3);
  /** True once it hangs still: nothing is worked out until the ball comes near again. */
  still = true;
  private readonly rest = new Float32Array(KNOTS * 3);
  private readonly was = new Float32Array(KNOTS * 3);
  /** Pairs of knots a cord joins, and how long each cord is. */
  readonly cords: readonly (readonly [number, number])[];
  private readonly lengths: Float32Array;
  private bx = 0;
  private by = 9;
  private bz = 0;
  private spare = 0;

  constructor() {
    for (let r = 0; r < NET_ROWS; r++) {
      const d = r / (NET_ROWS - 1);
      for (let j = 0; j < NET_COLUMNS; j++) {
        const angle = ((j + (r % 2) * 0.5) / NET_COLUMNS) * Math.PI * 2;
        const i = (r * NET_COLUMNS + j) * 3;
        this.rest[i] = Math.cos(angle) * hang(d);
        this.rest[i + 1] = -DEPTH * d;
        this.rest[i + 2] = Math.sin(angle) * hang(d);
      }
    }
    this.at.set(this.rest);
    this.was.set(this.rest);
    const cords: [number, number][] = [];
    for (let r = 0; r < NET_ROWS - 1; r++) {
      for (let j = 0; j < NET_COLUMNS; j++) {
        const other = (j + (r % 2 === 1 ? 1 : NET_COLUMNS - 1)) % NET_COLUMNS;
        cords.push([r * NET_COLUMNS + j, (r + 1) * NET_COLUMNS + j], [r * NET_COLUMNS + j, (r + 1) * NET_COLUMNS + other]);
      }
    }
    this.cords = cords;
    this.lengths = Float32Array.from(cords, ([a, b]) => Math.hypot(this.rest[a * 3]! - this.rest[b * 3]!, this.rest[a * 3 + 1]! - this.rest[b * 3 + 1]!, this.rest[a * 3 + 2]! - this.rest[b * 3 + 2]!));
  }

  /** The ring was struck: everything hanging from it jumps, towards (x, z). */
  shake(strength: number, x: number, z: number): void {
    this.still = false;
    for (let k = NET_COLUMNS; k < KNOTS; k++) {
      const i = k * 3;
      const d = (Math.floor(k / NET_COLUMNS) / (NET_ROWS - 1)) * strength * STEP;
      this.was[i] = this.was[i]! - x * d * 4;
      this.was[i + 1] = this.was[i + 1]! - (0.6 + 0.5 * Math.sin(k * 2.4)) * d;
      this.was[i + 2] = this.was[i + 2]! - z * d * 4;
    }
  }

  private snap(speed: number, bx: number, bz: number): void {
    for (let k = NET_COLUMNS; k < KNOTS; k++) {
      const i = k * 3;
      const d = Math.floor(k / NET_COLUMNS) / (NET_ROWS - 1);
      const from = Math.hypot(this.rest[i]!, this.rest[i + 2]!) || 1;
      const lean = 1 + ((this.rest[i]! * bx + this.rest[i + 2]! * bz) / from) * SNAP_LEAN;
      const by = speed * STEP * d ** 1.6 * lean;
      const out = (by * SNAP_OPEN) / from;
      this.was[i] = this.at[i]! - this.rest[i]! * out;
      this.was[i + 1] = this.at[i + 1]! - by;
      this.was[i + 2] = this.at[i + 2]! - this.rest[i + 2]! * out;
    }
  }

  /** Moves on by `dt` seconds, with the ball ending up at (x, y, z). */
  update(dt: number, x: number, y: number, z: number): void {
    const near = (px: number, py: number, pz: number): boolean => Math.hypot(px, pz) < 0.6 && py < 0.3 && py > -DEPTH - 0.35;
    if (near(x, y, z)) this.still = false;
    let fx = this.bx;
    let fy = this.by;
    let fz = this.bz;
    this.bx = x;
    this.by = y;
    this.bz = z;
    if (this.still) return;
    if (Math.hypot(x - fx, y - fy, z - fz) > FAR) {
      fx = x;
      fy = y;
      fz = z;
    }
    this.spare = Math.min(this.spare + dt, 0.1);
    const steps = Math.floor(this.spare / STEP + 1e-6);
    if (steps === 0) return;
    this.spare -= steps * STEP;
    const sx = (x - fx) / steps;
    const sy = (y - fy) / steps;
    const sz = (z - fz) / steps;
    let moving = 0;
    for (let n = 1; n <= steps; n++) moving = this.step(fx + sx * n, fy + sy * n, fz + sz * n, sx, sy, sz);
    if (moving < 2e-5 && !near(x, y, z)) {
      this.still = true;
      this.at.set(this.rest);
      this.was.set(this.rest);
    }
  }

  /** One step of a hundred and twentieth of a second. Returns the furthest any knot is from home or from where it was. */
  private step(bx: number, by: number, bz: number, sx: number, sy: number, sz: number): number {
    const { at, was, rest, cords, lengths } = this;
    let most = 0;
    // The ball drops out of the hem, which it had pulled tight: the whole net snaps up after it.
    if (by <= HEM && by - sy > HEM && Math.hypot(bx, bz) < 0.3) this.snap(Math.min(SNAP_MOST, SNAP - (sy / STEP) * SNAP_PER), bx, bz);
    for (let k = NET_COLUMNS; k < KNOTS; k++) {
      const i = k * 3;
      const d = Math.floor(k / NET_COLUMNS) / (NET_ROWS - 1);
      // The nearer the ring, the more firmly it is held.
      const pull = (13 + 45 * (1 - d) ** 2) ** 2 * STEP * STEP;
      const keep = 0.972;
      for (let a = 0; a < 3; a++) {
        const p = at[i + a]!;
        const moved = p - was[i + a]!;
        const off = p - rest[i + a]!;
        most = Math.max(most, Math.abs(moved), Math.abs(off) * 0.02);
        was[i + a] = p;
        at[i + a] = p + moved * keep - off * pull;
      }
    }
    // Cord does not stretch. It can go slack.
    for (let pass = 0; pass < 3; pass++) {
      for (let c = 0; c < cords.length; c++) {
        const [a, b] = cords[c]!;
        const i = a * 3;
        const j = b * 3;
        const dx = at[j]! - at[i]!;
        const dy = at[j + 1]! - at[i + 1]!;
        const dz = at[j + 2]! - at[i + 2]!;
        const long = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const most_ = lengths[c]! * 1.05;
        if (long <= most_) continue;
        const held = a < NET_COLUMNS;
        const by_ = ((long - most_) / long) * (held ? 1 : 0.5);
        if (!held) {
          at[i] = at[i]! + dx * by_;
          at[i + 1] = at[i + 1]! + dy * by_;
          at[i + 2] = at[i + 2]! + dz * by_;
        }
        at[j] = at[j]! - dx * by_;
        at[j + 1] = at[j + 1]! - dy * by_;
        at[j + 2] = at[j + 2]! - dz * by_;
      }
      this.clear(bx, by, bz, pass === 2 ? GRIP : 0, sx, sy, sz);
    }
    return most;
  }

  /** Puts every knot that is inside the ball on its skin, and lets the ball drag it along. */
  private clear(bx: number, by: number, bz: number, grip: number, sx: number, sy: number, sz: number): void {
    const { at, was } = this;
    for (let k = NET_COLUMNS; k < KNOTS; k++) {
      const i = k * 3;
      const dx = at[i]! - bx;
      const dy = at[i + 1]! - by;
      const dz = at[i + 2]! - bz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= TOUCH * TOUCH || d2 < 1e-9) continue;
      const out = TOUCH / Math.sqrt(d2);
      at[i] = bx + dx * out;
      at[i + 1] = by + dy * out;
      at[i + 2] = bz + dz * out;
      if (grip > 0) {
        was[i] = was[i]! + (at[i]! - sx - was[i]!) * grip;
        was[i + 1] = was[i + 1]! + (at[i + 1]! - sy - was[i + 1]!) * grip;
        was[i + 2] = was[i + 2]! + (at[i + 2]! - sz - was[i + 2]!) * grip;
      }
    }
  }
}

/** The net as something to draw: each cord a strip that always faces the camera, never thinner than a pixel. */
export class Net {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly cord = new NetCord();
  private readonly fade: IUniform<number> = { value: 1 };

  constructor(cord: ColorRepresentation) {
    const ends: number[] = [];
    const index: number[] = [];
    for (const [a, b] of this.cord.cords) {
      const n = ends.length / 3;
      ends.push(a, b, 1, a, b, -1, b, a, -1, b, a, 1);
      index.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(ends.length), 3));
    geometry.setAttribute("aCord", new Float32BufferAttribute(ends, 3));
    geometry.setIndex(new Uint16BufferAttribute(index, 1));
    const view: IUniform<Vector2> = { value: new Vector2(1, 1) };
    const material = new ShaderMaterial({
      uniforms: { uKnots: { value: this.cord.at }, uView: view, uFade: this.fade, uInk: { value: new Color(cord) } },
      vertexShader: /* glsl */ `
attribute vec3 aCord;
uniform vec3 uKnots[${KNOTS}];
uniform vec2 uView;
varying vec3 vCord; // across the cord, how solid it is, how much light it has
void main() {
	vec3 here = uKnots[ int( aCord.x + 0.5 ) ];
	vec3 there = uKnots[ int( aCord.y + 0.5 ) ];
	vec4 at = projectionMatrix * modelViewMatrix * vec4( here, 1.0 );
	vec4 to = projectionMatrix * modelViewMatrix * vec4( there, 1.0 );
	vec2 run = ( to.xy / to.w - at.xy / at.w ) * uView;
	vec2 side = normalize( vec2( -run.y, run.x ) + 1e-6 ) * aCord.z;
	// Cord as thick as a pencil lead's sheath, 7 mm, or a pixel and a bit if that is more.
	float wide = 0.007 * projectionMatrix[ 1 ][ 1 ] * uView.y * 0.5 / at.w;
	float drawn = max( wide, 1.25 );
	at.xy += side * drawn / uView * at.w;
	vec4 world = modelMatrix * vec4( here, 1.0 );
	vec3 out_ = normalize( mat3( modelMatrix ) * vec3( here.x, 0.0, here.z ) + 1e-5 );
	float front = dot( out_, normalize( cameraPosition - world.xyz ) );
	vCord = vec3( aCord.z, min( 1.0, 0.3 + 0.7 * wide / drawn ), 0.8 + 0.2 * front );
	gl_Position = at;
}`,
      fragmentShader: /* glsl */ `
uniform vec3 uInk;
uniform float uFade;
varying vec3 vCord;
void main() {
	float round_ = 1.0 - 0.35 * vCord.x * vCord.x;
	gl_FragColor = vec4( uInk * vCord.z * round_, vCord.y * uFade );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,
      transparent: true,
      side: DoubleSide,
    });
    material.forceSinglePass = true;
    this.mesh = new Mesh(geometry, material);
    this.mesh.name = "net";
    this.mesh.frustumCulled = false;
    this.mesh.onBeforeRender = (renderer) => {
      (renderer as WebGLRenderer).getDrawingBufferSize(view.value);
    };
  }

  set opacity(share: number) {
    this.fade.value = share;
  }

  shake(strength: number, x: number, z: number): void {
    this.cord.shake(strength, x, z);
  }

  /** The ball is at (x, y, z) from the middle of the ring. */
  update(dt: number, x: number, y: number, z: number): void {
    this.cord.update(dt, x, y, z);
  }
}
