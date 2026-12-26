// The streak a ball leaves behind it: the way it has come in the last part of a second, as a strip
// with its flat side to the eye, as wide as the ball at the head and nothing at the tail. It is kept
// by the clock and not by the frame, so it is as long on a slow phone and in slow motion.
import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, type ShaderMaterial, Vector3 } from "three";
import { DARK, effectMaterial, type Fire, growth, OURS } from "./ink";

export interface StreakLook {
  /** Seconds of its way that show, and how wide it is at the ball, in metres. */
  readonly life: number;
  readonly width: number;
  /** How much of it there is, 0 to 1, and how far it is fire and not just pale air. */
  readonly strength: number;
  readonly heat: number;
  /** Seconds before it lets go by itself. Without it, it goes on until it is told to stop. */
  readonly lasts?: number;
}

export const STREAKS = {
  perfect: { life: 0.6, width: 0.3, strength: 1, heat: 1 },
  good: { life: 0.36, width: 0.22, strength: 0.6, heat: 0.35 },
  plain: { life: 0.2, width: 0.17, strength: 0.26, heat: 0 },
  pass: { life: 0.2, width: 0.2, strength: 0.55, heat: 0.15 },
  cross: { life: 0.15, width: 0.18, strength: 0.6, heat: 0.3, lasts: 0.28 },
  /** On the way up to a dunk or a lay-up, in the hand. */
  rise: { life: 0.24, width: 0.24, strength: 0.7, heat: 0.7, lasts: 0.6 },
  /** After a hand has got to it. */
  struck: { life: 0.3, width: 0.24, strength: 0.85, heat: 0.7, lasts: 0.5 },
} as const satisfies Record<string, StreakLook>;

/** Seconds it takes to go once it is let go. */
const FADE = 0.22;
/** No ball goes faster than this, in metres a second. One that seems to has been put somewhere else. */
const FASTEST = 40;
const POINTS = 30;
/** How much of the way the strip lay at one place it keeps at the next, so that a sharp turn is a bend in it. */
const TURN = 0.8;
/** The strip is this many times as wide as the streak, for what spills over the sides of it. */
const SPILL = 2;
/** It is drawn this much further from the eye than it is, in metres: behind the ball, and behind the arm that swings it. */
const FURTHER = 0.17;

const VERTEX = /* glsl */ `
attribute vec3 aAt; // how old it is here, 0 to 1, which side of the middle, and how near the tip
varying vec3 vAt;
void main() {
  vAt = aAt;
  vec4 eye = viewMatrix * vec4(position, 1.0);
  eye.xyz *= 1.0 + ${FURTHER.toFixed(2)} / max(length(eye.xyz), 1.0);
  gl_Position = projectionMatrix * eye;
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vAt;
uniform vec3 uCore, uHot, uEdge, uTail;
uniform float uStrength, uHeat, uFade;
void main() {
  float back = vAt.x;
  float tip = vAt.z;
  // The strip is drawn twice as wide as the streak: the rest is its glow, and the dark it lies on.
  float y = vAt.y * ${SPILL.toFixed(1)};
  float off = abs(y);
  // Fine threads of light that run the length of it.
  float thread = 0.5 + 0.5 * sin(y * 11.0 + 1.7 * sin(y * 5.0 + 1.0));
  float body = (1.0 - smoothstep(0.5, 1.0, off)) * smoothstep(1.0, 0.45 + 0.15 * thread, max(back, tip));
  float heart = (1.0 - smoothstep(0.05, 0.6, off)) * (1.0 - smoothstep(0.1, 0.75, max(back, 0.8 * tip)));
  float glow = exp(-2.2 * off * off) * (1.0 - tip) * uHeat;
  vec3 fire = mix(uHot, uEdge, smoothstep(0.05, 0.55, back + 0.25 * off));
  fire = mix(fire, uTail, smoothstep(0.5, 1.0, back));
  fire = mix(fire, uCore, heart);
  vec3 air = mix(uCore, uHot, 0.35 + 0.4 * back);
  vec3 c = mix(air, fire, uHeat);
  float much = max(body * (0.78 + 0.22 * thread), heart);
  float bed = (1.0 - smoothstep(0.7, ${SPILL.toFixed(1)}, off)) * (1.0 - smoothstep(0.35, 1.0, tip)) * 0.42;
  float all = uStrength * uFade;
  // First the dark, then the glow as light added to it, then the streak itself.
  vec4 col = vec4(${DARK} * bed, bed);
  col.rgb += mix(uHot, uEdge, 0.6) * glow * 0.5;
  float solid = much * mix(0.75, 0.96, uHeat);
  col = vec4(c * much + col.rgb * (1.0 - solid), solid + col.a * (1.0 - solid)) * all;
  if (col.a < 0.004) discard;
  gl_FragColor = col;
}`;

const along = new Vector3();
const toEye = new Vector3();
const side = new Vector3();
const at = new Vector3();

export class Streak {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  readonly points = POINTS;
  readonly spill = SPILL;
  strength = 0;
  /** Whose it is. */
  fire: Fire = OURS;
  /** Whether it is still being added to. */
  on = false;
  private look: StreakLook = STREAKS.plain;
  /** Where the ball was and how long ago, the latest first, and how many of those there are. */
  private readonly way = new Float32Array(POINTS * 3);
  private readonly ago = new Float32Array(POINTS);
  private known = 0;
  private fade = 0;
  private left = Infinity;
  private readonly strip: BufferAttribute;

  constructor() {
    const shape = new BufferGeometry();
    this.strip = new BufferAttribute(new Float32Array(POINTS * 6), 3).setUsage(DynamicDrawUsage);
    const places = new Float32Array(POINTS * 6);
    const index: number[] = [];
    for (let i = 0; i < POINTS; i++) {
      places.set([0, 1, 0, 0, -1, 0], i * 6);
      const n = i * 2;
      if (i < POINTS - 1) index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    }
    shape.setAttribute("position", this.strip);
    shape.setAttribute("aAt", new BufferAttribute(places, 3).setUsage(DynamicDrawUsage));
    shape.setIndex(index);
    this.mesh = new Mesh(
      shape,
      effectMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        side: DoubleSide,
        uniforms: {
          uCore: { value: new Vector3() },
          uHot: { value: new Vector3() },
          uEdge: { value: new Vector3() },
          uTail: { value: new Vector3() },
          uStrength: { value: 0 },
          uHeat: { value: 0 },
          uFade: { value: 0 },
        },
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
  }

  /** Begins one at wherever the ball is next seen. */
  start(look: StreakLook, fire: Fire): void {
    this.look = look;
    this.fire = fire;
    this.strength = look.strength;
    this.on = true;
    this.known = 0;
    this.fade = 1;
    this.left = look.lasts ?? Infinity;
    const u = this.mesh.material.uniforms;
    (u["uCore"]?.value as Vector3).copy(fire.core);
    (u["uHot"]?.value as Vector3).copy(fire.hot);
    (u["uEdge"]?.value as Vector3).copy(fire.edge);
    (u["uTail"]?.value as Vector3).copy(fire.tail);
    this.set("uStrength", look.strength);
    this.set("uHeat", look.heat);
  }

  /** Lets the ball go on without it. */
  stop(): void {
    this.on = false;
  }

  clear(): void {
    this.on = false;
    this.fade = 0;
    this.known = 0;
    this.mesh.visible = false;
  }

  /** The ball is now at x, y, z, `dt` seconds after it was last seen. */
  update(x: number, y: number, z: number, dt: number, eye: Vector3): void {
    if (this.fade <= 0) return;
    this.left -= dt;
    if (this.left <= 0) this.on = false;
    if (!this.on) {
      this.fade -= dt / FADE;
      if (this.fade <= 0) {
        this.clear();
        return;
      }
    }
    for (let i = 0; i < this.known; i++) this.ago[i] = (this.ago[i] ?? 0) + dt;
    if (this.on) {
      const { way } = this;
      if (this.known > 0 && Math.hypot(x - (way[0] ?? 0), y - (way[1] ?? 0), z - (way[2] ?? 0)) > Math.max(FASTEST * dt, 0.3)) this.known = 0;
      this.add(x, y, z);
    }
    this.lay(eye);
    this.set("uFade", this.fade * this.fade);
    this.mesh.visible = this.known > 1;
  }

  /** The head goes with the ball. A place is left behind it whenever the last one is old enough. */
  private add(x: number, y: number, z: number): void {
    const { way, ago, look } = this;
    if (this.known < 2 || (ago[1] ?? 0) - (ago[0] ?? 0) >= look.life / (POINTS - 3)) {
      way.copyWithin(3, 0, (POINTS - 1) * 3);
      ago.copyWithin(1, 0, POINTS - 1);
      this.known = Math.min(this.known + 1, POINTS);
    }
    way[0] = x;
    way[1] = y;
    way[2] = z;
    ago[0] = 0;
  }

  private lay(eye: Vector3): void {
    const { way, ago, look, known } = this;
    const out = this.strip.array as Float32Array;
    const places = this.mesh.geometry.getAttribute("aAt");
    const back = places.array as Float32Array;
    const head = ago[0] ?? 0;
    // A young one is a short flame, and not the wide end of a long one, and it is never wider than it is long.
    const span = Math.max(Math.min((ago[Math.max(known - 1, 0)] ?? 0) - head, look.life), 1e-3);
    let long = 0;
    for (let i = 3; i < known * 3; i += 3) long += Math.hypot((way[i] ?? 0) - (way[i - 3] ?? 0), (way[i + 1] ?? 0) - (way[i - 2] ?? 0), (way[i + 2] ?? 0) - (way[i - 1] ?? 0));
    let wide = -1;
    side.set(0, 0, 0);
    let end = -1;
    for (let i = 0; i < POINTS; i++) {
      const j = Math.min(i, known - 1);
      let t = end >= 0 ? look.life : Math.min((ago[j] ?? 0) - head, look.life);
      if (end >= 0) {
        // Everything past the tail is folded up into it.
        at.set(out[end * 6] ?? 0, out[end * 6 + 1] ?? 0, out[end * 6 + 2] ?? 0);
      } else {
        const n = j * 3;
        at.set(way[n] ?? 0, way[n + 1] ?? 0, way[n + 2] ?? 0);
        const old = (ago[j] ?? 0) - head;
        if (old > look.life && j > 0) {
          // The tail ends part of the way to this one, so that it is drawn in smoothly and not in steps.
          const before = (ago[j - 1] ?? 0) - head;
          const k = (look.life - before) / Math.max(old - before, 1e-6);
          at.set((way[n - 3] ?? 0) + (at.x - (way[n - 3] ?? 0)) * k, (way[n - 2] ?? 0) + (at.y - (way[n - 2] ?? 0)) * k, (way[n - 1] ?? 0) + (at.z - (way[n - 1] ?? 0)) * k);
          t = look.life;
          end = i;
        } else if (i >= known - 1) end = i;
      }
      const a = Math.max(j - 1, 0) * 3;
      const b = Math.min(j + 1, known - 1) * 3;
      along.set((way[a] ?? 0) - (way[b] ?? 0), (way[a + 1] ?? 0) - (way[b + 1] ?? 0), (way[a + 2] ?? 0) - (way[b + 2] ?? 0));
      toEye.subVectors(eye, at);
      along.cross(toEye);
      const len = along.length();
      if (len > 1e-6) {
        along.multiplyScalar(1 / len);
        // Where the ball turned back, the strip folds over. It does not twist.
        if (along.dot(side) < 0) along.negate();
        side.multiplyScalar(i === 0 ? 0 : TURN).add(along).normalize();
      }
      const share = end >= 0 ? 1 : Math.min(1, t / span);
      // As wide as it was told at the ball, then in to a point.
      if (wide < 0) wide = Math.min(look.width * Math.sqrt(growth(toEye.length())), 0.4 * long);
      const half = 0.5 * wide * (1 - share) ** 0.6;
      const v = i * 6;
      out[v] = at.x + side.x * half * SPILL;
      out[v + 1] = at.y + side.y * half * SPILL;
      out[v + 2] = at.z + side.z * half * SPILL;
      out[v + 3] = at.x - side.x * half * SPILL;
      out[v + 4] = at.y - side.y * half * SPILL;
      out[v + 5] = at.z - side.z * half * SPILL;
      back[i * 6] = back[i * 6 + 3] = Math.min(1, t / look.life);
      back[i * 6 + 2] = back[i * 6 + 5] = share;
    }
    this.strip.needsUpdate = true;
    places.needsUpdate = true;
  }

  private set(name: string, value: number): void {
    const slot = this.mesh.material.uniforms[name];
    if (slot) slot.value = value;
  }
}
