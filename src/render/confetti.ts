// Paper over the court when the person's own side has won: four cannons on the floor round whoever
// won it throw it up in three volleys, and it comes down turning over and catching the light. Where
// each piece is follows from its own few numbers and the time alone, so there is nothing to work out
// here between one picture and the next. It is one draw, and it is only there after a win.
import { BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, type ShaderMaterial, Vector3 } from "three";
import type { Glow } from "../levels/teams";
import { paintRandom } from "./canvas";
import { effectMaterial, GROWTH, ink } from "./ink";

/** The winners' own colours, with some gold and some white: what each kind of piece is cut from. */
const paper = ({ light, top, foot }: Glow): string[] => [top, foot, light, foot, top, "#ffffff", "#ffd640"];
const KINDS = 7;
/** By now all of it is on the floor. */
const DOWN = 16;

const VERTEX = /* glsl */ `
attribute vec4 aSeed;
attribute vec3 aInk;
uniform float uTime;
uniform vec3 uFrom;
varying vec3 vInk;
const float DRAG = 3.1;
${GROWTH}
void main() {
  int cannon = gl_InstanceID % 4;
  int volley = (gl_InstanceID / 4) % 3;
  float t = uTime - float(volley) * 1.9 - 0.14 * aSeed.w;
  if (t <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }

  // Up, a little inwards, and a little of every way.
  float a = 1.5708 * (float(cannon) + 0.5);
  vec2 corner = vec2(cos(a), sin(a));
  float turn = 6.2832 * aSeed.x;
  vec2 lean = vec2(cos(turn), sin(turn)) * sqrt(aSeed.y) * 0.3 - corner * 0.12;
  vec3 go = vec3(lean.x, 1.0, lean.y) * mix(6.0, 24.0, aSeed.z);
  float fall = mix(0.95, 1.6, aSeed.w);
  // The air stops it, and then it sinks until it lies on the floor.
  float lands = go.y / DRAG / fall + 1.0 / DRAG;
  float lies = step(lands, t);
  t = min(t, lands);
  float slow = (1.0 - exp(-DRAG * t)) / DRAG;
  vec3 at = uFrom + vec3(corner.x, 0.0, corner.y) * 2.3 + go * slow;
  at.y -= fall * (t - slow);
  float slide = turn + t * mix(2.0, 3.8, aSeed.z);
  at.xz += 0.17 * vec2(sin(slide), cos(0.8 * slide)) * min(t, 1.0);
  at.y = max(at.y, 0.012 + 0.004 * aSeed.x);

  // It turns over about a line that itself turns.
  float round_ = turn + t * mix(-2.4, 2.4, aSeed.y);
  float over = (turn + t * mix(6.0, 15.0, aSeed.w)) * (1.0 - lies);
  vec3 along = vec3(cos(round_), 0.0, sin(round_));
  vec3 up = vec3(-along.z * sin(over), cos(over), along.x * sin(over));
  // None of it drifts across the lens.
  float far = distance(at, cameraPosition);
  float size = growth(far) * smoothstep(1.3, 2.4, far);
  at += (along * position.x * 0.04 + cross(up, along) * position.y * mix(0.018, 0.032, aSeed.w)) * size;

  // Lit from the roof, on whichever side is up, with a glint as it comes round to the eye.
  float glint = pow(abs(dot(up, normalize(normalize(cameraPosition - at) + vec3(0.0, 1.0, 0.0)))), 14.0);
  vInk = aInk * (0.74 + 0.26 * abs(up.y)) + 0.5 * glint;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
}`;

const FRAGMENT = /* glsl */ `
varying vec3 vInk;
void main() { gl_FragColor = vec4(vInk, 1.0); }`;

export class Confetti {
  readonly mesh: Mesh;
  /** The floor under whoever it is for. */
  readonly from = new Vector3();
  /** Seconds since the first cannon went off. */
  time = 0;
  private readonly material: ShaderMaterial;
  private readonly inks: InstancedBufferAttribute;
  /** Which kind of paper each piece is. */
  private readonly kinds: Uint8Array;

  constructor(pieces: number) {
    const shape = new InstancedBufferGeometry();
    shape.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    shape.setIndex([0, 1, 2, 0, 2, 3]);
    shape.instanceCount = pieces;
    const rand = paintRandom(5);
    const seeds = new Float32Array(pieces * 4);
    this.kinds = new Uint8Array(pieces);
    for (let i = 0; i < pieces; i++) {
      seeds.set([rand(), rand(), rand(), rand()], i * 4);
      this.kinds[i] = Math.floor(rand() * KINDS);
    }
    this.inks = new InstancedBufferAttribute(new Float32Array(pieces * 3), 3);
    shape.setAttribute("aSeed", new InstancedBufferAttribute(seeds, 4));
    shape.setAttribute("aInk", this.inks);
    this.material = effectMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { uTime: { value: 0 }, uFrom: { value: this.from } }, side: DoubleSide });
    this.material.depthWrite = true;
    this.mesh = new Mesh(shape, this.material);
    this.mesh.name = "confetti";
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 2;
  }

  /** Cuts it from the lights of the person's own team. */
  dress(glow: Glow): void {
    const inks = paper(glow).map(ink);
    this.kinds.forEach((kind, i) => {
      const { x, y, z } = inks[kind]!;
      this.inks.setXYZ(i, x, y, z);
    });
    this.inks.needsUpdate = true;
  }

  get on(): boolean {
    return this.mesh.visible;
  }

  start(x: number, z: number): void {
    this.time = 0;
    this.from.set(x, 0, z);
    this.mesh.visible = true;
  }

  stop(): void {
    this.mesh.visible = false;
  }

  update(dt: number): void {
    if (!this.on) return;
    this.time = Math.min(DOWN, this.time + dt);
    this.material.uniforms.uTime!.value = this.time;
  }
}
