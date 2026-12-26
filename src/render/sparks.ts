// Sparks: short bright lines that fly out from something, slow down, fall and go out. All of them
// are one draw. Each is written down once, when it is thrown, and the graphics chip works out where
// it is from then on. The pool never grows: a new one takes the place of the oldest. A soft one is a
// puff of flame instead: round, dim by itself and bright where there are many, and it cools as it goes.
import { DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, type ShaderMaterial, type Vector3 } from "three";
import { paintRandom } from "./canvas";
import { effectMaterial, type Fire, GROWTH, OURS, THEIRS, TRAIL } from "./ink";

export interface Spray {
  count: number;
  x: number;
  y: number;
  z: number;
  /** The way they go, of length 1, and how far from it they stray: at 0 they all go that way, at 1 every way there is. */
  dx: number;
  dy: number;
  dz: number;
  spread: number;
  /** Metres a second as they set out. They do not all keep up. */
  speed: number;
  life: number;
  /** How thick they are, in metres. */
  size: number;
  /** How fast they come to fall, in metres a second each second, and how soon the air stops them. */
  fall: number;
  drag: number;
  fire: Fire;
  /** A puff of flame, and not a spark. */
  soft: boolean;
}

const VERTEX = /* glsl */ `
attribute vec3 aFrom, aGo, aInk;
attribute vec4 aLife; // when it was thrown, how long it lasts, how thick it is, how fast it falls
attribute vec2 aAir; // how soon the air stops it, and what it is: a spark 0, or a flame of one of FLAMES, counted from 1
uniform float uTime;
uniform vec3 uFire[12];
varying vec2 vP;
varying vec3 vInk;
varying vec2 vLeft; // how much of its time it has left, and whether it is a flame
${GROWTH}
void main() {
  float t = uTime - aLife.x;
  float k = t / aLife.y;
  if (t < 0.0 || k >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float slow = exp(-aAir.x * t);
  // Seen from far off they are larger, and fly further.
  float grow = growth(distance(aFrom, cameraPosition));
  vec3 at = aFrom + aGo * (0.45 + 0.55 * grow) * (1.0 - slow) / aAir.x - vec3(0.0, 0.5 * aLife.w * t * t, 0.0);
  vec3 go = aGo * slow - vec3(0.0, aLife.w * t, 0.0);
  vec4 eye = viewMatrix * vec4(at, 1.0);
  vec3 way = mat3(viewMatrix) * go;
  float fast = length(way.xy);
  vec2 along = fast > 1e-3 ? way.xy / fast : vec2(0.0, 1.0);
  // Close by they are as fine as sparks are. Across the court they are thicker, or nobody would see them.
  float thick = aLife.z * grow * (1.0 - k * k) * (aAir.y > 0.5 ? 1.0 : mix(0.4, 1.0, smoothstep(2.0, 9.0, distance(aFrom, cameraPosition))));
  // The faster it goes, the longer the line.
  float far = thick + min(0.034 * fast, 0.42) * grow;
  eye.xy += along * position.y * far + vec2(along.y, -along.x) * position.x * thick;
  vP = position.xy;
  int fire = aAir.y > 2.5 ? 8 : aAir.y > 1.5 ? 4 : 0;
  vInk = aAir.y < 0.5 ? aInk : mix(mix(uFire[fire], uFire[fire + 1], smoothstep(0.0, 0.2, k)), mix(uFire[fire + 2], uFire[fire + 3], smoothstep(0.45, 0.95, k)), smoothstep(0.12, 0.5, k));
  vLeft = vec2(1.0 - k, min(aAir.y, 1.0));
  gl_Position = projectionMatrix * eye;
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vP;
varying vec3 vInk;
varying vec2 vLeft;
void main() {
  float d = length(vP);
  if (vLeft.y > 0.5) {
    float puff = 1.0 - smoothstep(0.0, 1.0, d);
    puff *= puff * smoothstep(0.0, 0.6, vLeft.x) * 0.6;
    if (puff < 0.006) discard;
    gl_FragColor = vec4(vInk * puff, 0.5 * puff);
    return;
  }
  float body = 1.0 - smoothstep(0.35, 1.0, d);
  float heart = 1.0 - smoothstep(0.0, 0.5, d);
  float much = body * smoothstep(0.0, 0.35, vLeft.x);
  if (much < 0.01) discard;
  gl_FragColor = vec4(mix(vInk, vec3(1.0, 0.99, 0.94), heart * (0.35 + 0.65 * vLeft.x)) * much, 0.55 * much);
}`;

/** Whose colours a flame can burn in. They are changed where they are, and whatever is alight takes them up. */
const FLAMES: readonly Fire[] = [OURS, THEIRS, TRAIL];

/** The clock goes back to nought when it has run this long and nothing is alight, so that it stays exact. */
const CLOCK = 60;
const NEVER = -1e4;

export class Sparks {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly from: InstancedBufferAttribute;
  private readonly go: InstancedBufferAttribute;
  private readonly inks: InstancedBufferAttribute;
  private readonly lives: InstancedBufferAttribute;
  private readonly airs: InstancedBufferAttribute;
  private readonly random = paintRandom(911);
  private next = 0;
  private now = 0;
  private last = 0;

  constructor(private readonly most: number) {
    const shape = new InstancedBufferGeometry();
    const quad = new PlaneGeometry(2, 2);
    shape.setAttribute("position", quad.getAttribute("position"));
    shape.setIndex(quad.index);
    const each = (size: number): InstancedBufferAttribute => new InstancedBufferAttribute(new Float32Array(most * size), size).setUsage(DynamicDrawUsage);
    shape.setAttribute("aFrom", (this.from = each(3)));
    shape.setAttribute("aGo", (this.go = each(3)));
    shape.setAttribute("aInk", (this.inks = each(3)));
    shape.setAttribute("aLife", (this.lives = each(4)));
    shape.setAttribute("aAir", (this.airs = each(2)));
    shape.instanceCount = most;
    this.mesh = new Mesh(shape, effectMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { uTime: { value: 0 }, uFire: { value: FLAMES.flatMap((f) => [f.core, f.hot, f.edge, f.tail]) } } }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.clear();
  }

  spray(s: Spray): void {
    if (this.now > CLOCK && this.now >= this.last) this.rewind();
    const { random } = this;
    const { fire } = s;
    for (let n = 0; n < s.count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % this.most;
      // Any way at all, evenly, and then part of the way back towards the one it was thrown.
      const up = 2 * random() - 1;
      const round = 2 * Math.PI * random();
      const flat = Math.sqrt(1 - up * up);
      let x = s.dx + (flat * Math.cos(round) - s.dx) * s.spread;
      let y = s.dy + (up - s.dy) * s.spread;
      let z = s.dz + (flat * Math.sin(round) - s.dz) * s.spread;
      const len = Math.sqrt(x * x + y * y + z * z);
      const speed = (s.speed * (0.45 + 0.75 * random())) / Math.max(len, 1e-3);
      x *= speed;
      y *= speed;
      z *= speed;
      this.from.setXYZ(i, s.x, s.y, s.z);
      this.go.setXYZ(i, x, y, z);
      const life = s.life * (0.55 + 0.6 * random());
      this.lives.setXYZW(i, this.now, life, s.size * (0.7 + 0.6 * random()), s.fall);
      this.airs.setXY(i, s.drag, s.soft ? 1 + Math.max(0, FLAMES.indexOf(fire)) : 0);
      const ink = random() < 0.55 ? fire.hot : random() < 0.75 ? fire.edge : fire.tail;
      this.inks.setXYZ(i, ink.x, ink.y, ink.z);
      this.last = Math.max(this.last, this.now + life);
    }
    this.from.needsUpdate = this.go.needsUpdate = this.inks.needsUpdate = this.lives.needsUpdate = this.airs.needsUpdate = true;
  }

  /** Throws one from a place that moves, at a slow drift: an ember. */
  ember(at: Vector3, reach: number, fire: Fire, spray: Spray): void {
    const { random } = this;
    spray.count = 1;
    spray.x = at.x + (random() - 0.5) * 2 * reach;
    spray.y = at.y + (random() - 0.5) * 2 * reach;
    spray.z = at.z + (random() - 0.5) * 2 * reach;
    spray.fire = fire;
    this.spray(spray);
  }

  update(dt: number): void {
    this.now += dt;
    const time = this.mesh.material.uniforms["uTime"];
    if (time) time.value = this.now;
    this.mesh.visible = this.now < this.last;
  }

  clear(): void {
    this.rewind();
    this.mesh.visible = false;
  }

  /** How many are alight. */
  alive(): number {
    let n = 0;
    for (let i = 0; i < this.most; i++) {
      const t = this.now - this.lives.getX(i);
      if (t >= 0 && t < this.lives.getY(i)) n++;
    }
    return n;
  }

  private rewind(): void {
    for (let i = 0; i < this.most; i++) this.lives.setXYZW(i, NEVER, 0.001, 0, 0);
    for (let i = 0; i < this.most; i++) this.airs.setXY(i, 1, 0);
    this.lives.needsUpdate = this.airs.needsUpdate = true;
    this.now = this.last = 0;
  }
}
