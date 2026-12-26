// Rings that spread out and stars that flash where something has been hit. Flat shapes, a handful
// at most, all in one draw, each written down once and then left to the graphics chip.
import { DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, type ShaderMaterial } from "three";
import { DARK, effectMaterial, type Fire, GROWTH } from "./ink";

/** A ring lying flat, one that faces the eye, a star that faces the eye, and one that shines from behind what it is about. */
export const Shape = { Floor: 0, Ring: 1, Star: 2, Behind: 3 } as const;
export type Shape = (typeof Shape)[keyof typeof Shape];

export interface Burst {
  shape: Shape;
  x: number;
  y: number;
  z: number;
  /** How far it is from the middle to the outside as it begins, and at the end, in metres. */
  from: number;
  to: number;
  life: number;
  /** Seconds before it begins. */
  wait: number;
  fire: Fire;
  /** How much of it there is, 0 to 1. */
  strength: number;
}

/**
 * A shape that faces the eye is brought this much nearer to it, clear of the hands and the ball it came from. One that
 * shines from behind is a bowl: its middle is this much further off, so that the net and the ball stand in front of it,
 * and its edge comes this much nearer, so that the board does not cut through it.
 */
const NEARER = 0.35;
const FURTHER = 0.24;
const EDGE = 0.55;

const VERTEX = /* glsl */ `
attribute vec3 aAt;
attribute vec4 aSpan; // when it began, how long it lasts, how far it is from the middle to begin with and at the end
attribute vec3 aKind; // its shape, how much of it there is, and how far round it is turned
attribute vec3 aCore, aHot, aEdge;
uniform float uTime;
varying vec2 vP;
varying vec3 vCore, vHot, vEdge;
varying vec3 vKind; // its shape, how far through it is, how much of it there is
${GROWTH}
void main() {
  float k = (uTime - aSpan.x) / aSpan.y;
  if (k < 0.0 || k >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float out_ = 1.0 - pow(1.0 - k, 3.0);
  float far = mix(aSpan.z, aSpan.w, out_) * growth(distance(aAt, cameraPosition));
  float c = cos(aKind.z), s = sin(aKind.z);
  vec2 p = mat2(c, s, -s, c) * position.xy * far * 1.15;
  if (aKind.x < 0.5) gl_Position = projectionMatrix * viewMatrix * vec4(aAt.x + p.x, aAt.y, aAt.z - p.y, 1.0);
  else {
    vec4 eye = viewMatrix * vec4(aAt, 1.0);
    float away = max(length(eye.xyz), 1.0);
    if (aKind.x > 2.5) {
      eye.xy += p;
      eye.xyz *= 1.0 + mix(${FURTHER.toFixed(2)}, ${(-EDGE).toFixed(2)}, min(length(position.xy), 1.0)) / away;
    } else {
      eye.xyz *= 1.0 - ${NEARER.toFixed(2)} / away;
      eye.xy += p;
    }
    gl_Position = projectionMatrix * eye;
  }
  vP = position.xy * 1.15;
  vCore = aCore;
  vHot = aHot;
  vEdge = aEdge;
  vKind = vec3(aKind.x, k, aKind.y);
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
const float RAYS = 11.0;
varying vec2 vP;
varying vec3 vCore, vHot, vEdge;
varying vec3 vKind;
void main() {
  float r = length(vP);
  float k = vKind.y;
  float gone = 1.0 - k;
  vec3 c;
  float much;
  float solid;
  if (vKind.x < 1.5) {
    // The band is thick as it sets out and thin as it goes, bright outside and soft within.
    float thick = mix(0.2, 0.035, k);
    float off = (1.0 - r) / thick;
    float aa = fwidth(off);
    float band = smoothstep(0.0, aa + 0.12, off) * (1.0 - smoothstep(0.55, 1.0 + aa, off));
    float wash = r < 1.0 ? pow(r, 5.0) * 0.5 * gone : 0.0;
    much = (band + wash * (1.0 - band)) * pow(gone, 0.8);
    c = mix(mix(vEdge, vHot, smoothstep(0.75, 1.0, r)), vCore, band * gone * 0.75);
    solid = 0.7;
  } else if (vKind.x > 2.5) {
    // Light, and not a thing: a glow with soft beams in it, no two of a length, that is brightest at once and dies away.
    float turn = atan(vP.y, vP.x) / 6.2831853 * RAYS;
    float ray = floor(turn + 0.5);
    float odd = fract(sin(mod(ray + RAYS, RAYS) * 12.9898 + vKind.z * 3.1) * 43758.5453);
    float beam = exp(-22.0 * (turn - ray) * (turn - ray)) * (0.35 + 0.65 * odd);
    float heart = exp(-r * r * 16.0);
    float round_ = exp(-r * r * 4.5) * smoothstep(1.12, 0.55, r);
    much = (0.75 * heart + round_ * (0.3 + 0.7 * beam)) * pow(gone, 1.4) * smoothstep(0.0, 0.1, k);
    c = mix(mix(vEdge, vHot, smoothstep(0.05, 0.6, much)), vCore, heart * gone);
    solid = 0.4;
  } else {
    // Thin lines that fly out from the middle, no two of a length, each let go of at its near end as it goes.
    float turn = atan(vP.y, vP.x) / 6.2831853 * RAYS;
    float ray = floor(turn + 0.5);
    float off = (turn - ray) / RAYS * 6.2831853;
    float odd = fract(sin(mod(ray + RAYS, RAYS) * 12.9898 + vKind.z * 3.1) * 43758.5453);
    float reach = mix(0.5, 1.0, odd);
    float along = r * cos(off) / reach;
    float near = k * k * 0.95;
    float wide = 0.045 * (1.0 - along) * smoothstep(near - 0.02, near + 0.3, along) * (0.7 + 0.6 * odd);
    float edge = wide - r * abs(sin(off));
    float aa = fwidth(r) * 0.9;
    // Soft at the sides: they are light, and not cut out of paper.
    float line = smoothstep(-aa, aa + 0.85 * wide, edge) * step(0.001, wide);
    float glow = exp(-r * r * 11.0) * 0.8 * gone * gone;
    much = max(line, glow) * smoothstep(0.0, 0.3, gone);
    c = mix(mix(vEdge, vHot, max(line, glow)), vCore, max(line * smoothstep(0.9, 0.2, along), glow * glow));
    solid = 0.25 + 0.35 * line;
  }
  much *= vKind.z;
  // A little dark round it, so that it is seen on pale wood.
  float bed = vKind.x < 1.5 ? exp(-60.0 * (r - 0.94) * (r - 0.94)) * 0.3 * gone * vKind.z : 0.0;
  if (much + bed < 0.006) discard;
  gl_FragColor = vec4(c * much + ${DARK} * bed * (1.0 - solid * much), solid * much + bed * (1.0 - solid * much));
}`;

const CLOCK = 60;
const NEVER = -1e4;

export class Bursts {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly places: InstancedBufferAttribute;
  private readonly spans: InstancedBufferAttribute;
  private readonly kinds: InstancedBufferAttribute;
  private readonly cores: InstancedBufferAttribute;
  private readonly hots: InstancedBufferAttribute;
  private readonly edges: InstancedBufferAttribute;
  private next = 0;
  private now = 0;
  private last = 0;
  private turned = 0;

  constructor(private readonly most: number) {
    const shape = new InstancedBufferGeometry();
    // With a point in the middle, for the bowl.
    const quad = new PlaneGeometry(2, 2, 2, 2);
    shape.setAttribute("position", quad.getAttribute("position"));
    shape.setIndex(quad.index);
    const each = (size: number): InstancedBufferAttribute => new InstancedBufferAttribute(new Float32Array(most * size), size).setUsage(DynamicDrawUsage);
    shape.setAttribute("aAt", (this.places = each(3)));
    shape.setAttribute("aSpan", (this.spans = each(4)));
    shape.setAttribute("aKind", (this.kinds = each(3)));
    shape.setAttribute("aCore", (this.cores = each(3)));
    shape.setAttribute("aHot", (this.hots = each(3)));
    shape.setAttribute("aEdge", (this.edges = each(3)));
    shape.instanceCount = most;
    this.mesh = new Mesh(shape, effectMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { uTime: { value: 0 } } }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.clear();
  }

  add(b: Burst): void {
    if (this.now > CLOCK && this.now >= this.last) this.rewind();
    const i = this.next;
    this.next = (this.next + 1) % this.most;
    const { fire } = b;
    // No two stars lie the same way round.
    this.turned = (this.turned + 0.61) % (Math.PI / 2);
    this.places.setXYZ(i, b.x, b.y, b.z);
    this.spans.setXYZW(i, this.now + b.wait, b.life, b.from, b.to);
    this.kinds.setXYZ(i, b.shape, b.strength, b.shape >= Shape.Star ? this.turned : 0);
    this.cores.setXYZ(i, fire.core.x, fire.core.y, fire.core.z);
    this.hots.setXYZ(i, fire.hot.x, fire.hot.y, fire.hot.z);
    this.edges.setXYZ(i, fire.edge.x, fire.edge.y, fire.edge.z);
    this.places.needsUpdate = this.spans.needsUpdate = this.kinds.needsUpdate = true;
    this.cores.needsUpdate = this.hots.needsUpdate = this.edges.needsUpdate = true;
    this.last = Math.max(this.last, this.now + b.wait + b.life);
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

  alive(): number {
    return this.shapes().length;
  }

  /** The shapes that are up. For tests and for the debug page: it makes a list. */
  shapes(): number[] {
    const up: number[] = [];
    for (let i = 0; i < this.most; i++) {
      const t = this.now - this.spans.getX(i);
      if (t >= 0 && t < this.spans.getY(i)) up.push(this.kinds.getX(i));
    }
    return up;
  }

  private rewind(): void {
    for (let i = 0; i < this.most; i++) this.spans.setXYZW(i, NEVER, 0.001, 0, 0);
    this.spans.needsUpdate = true;
    this.now = this.last = 0;
  }
}
