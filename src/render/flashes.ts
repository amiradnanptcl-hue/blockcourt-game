// The cameras in the stands: small white flashes, a few at any time and hundreds of them for a dunk.
// How many go off is what the crowd feels (crowdMood.ts), and which of them, their own numbers and
// the time. One draw for the whole hall. Each is a point no larger than the head of whoever holds it.
import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, type ShaderMaterial } from "three";
import { paintRandom } from "./canvas";
import { type Fan, Side } from "./crowdSeats";
import { effectMaterial } from "./ink";

const VERTEX = /* glsl */ `
attribute vec4 aSeat; // where the camera is held, and a number of its own
uniform float uTime;
uniform float uMuch;
varying vec2 vP;
varying float vGlow;
const float TICKS = 1.7; // times a second that each of them may go off
float chance(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
  vP = position.xy;
  float at = uTime * TICKS + aSeat.w * 61.0;
  float tick = floor(at);
  vGlow = step(chance(tick + aSeat.w * 173.0), uMuch) * exp(-fract(at) / TICKS * 9.0);
  if (vGlow < 0.03) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec4 eye = viewMatrix * vec4(aSeat.xyz, 1.0);
  eye.xy += position.xy * (0.34 + 0.012 * -eye.z);
  gl_Position = projectionMatrix * eye;
}`;

const FRAGMENT = /* glsl */ `
varying vec2 vP;
varying float vGlow;
void main() {
  float d = length(vP);
  float core = 1.0 - smoothstep(0.1, 0.26, d);
  float halo = 1.0 - smoothstep(0.0, 1.0, d);
  // Four short rays, as a lens draws them.
  float rays = (1.0 - smoothstep(0.0, 0.07, min(abs(vP.x), abs(vP.y)))) * halo;
  float much = min(1.0, core + 0.5 * halo * halo * halo + 0.55 * rays) * min(1.0, 1.9 * vGlow);
  if (much < 0.01) discard;
  gl_FragColor = vec4(vec3(0.92, 0.97, 1.0) * much, 0.6 * much);
}`;

/** Where the camera is held: metres above the floor, and out from whoever holds it. */
const UP = 1.8;
const REACH = 0.6;

/** `most` of the fans, evenly out of every part of the hall. */
export function camerasIn(crowd: readonly (readonly Fan[])[], most: number): Fan[] {
  const fans = crowd.flat().filter((fan) => fan.side === Side.Home || fan.side === Side.Away);
  const rand = paintRandom(19);
  const each = fans.length / most;
  return Array.from({ length: Math.min(most, fans.length) }, (_, i) => fans[Math.min(fans.length - 1, Math.floor((i + rand() * 0.999) * Math.max(1, each)))] as Fan);
}

export class Flashes {
  readonly mesh: Mesh;
  private readonly material: ShaderMaterial;
  private time = 0;

  constructor(crowd: readonly (readonly Fan[])[], most: number) {
    const held = camerasIn(crowd, most);
    const rand = paintRandom(23);
    const seats = new Float32Array(held.length * 4);
    // Held up over the heads in front, which are on their feet when there is something to take a picture of.
    held.forEach((fan, i) => seats.set([fan.x + REACH * Math.sin(fan.facing), fan.y + UP, fan.z + REACH * Math.cos(fan.facing), rand()], i * 4));
    const shape = new InstancedBufferGeometry();
    shape.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    shape.setIndex([0, 1, 2, 0, 2, 3]);
    shape.setAttribute("aSeat", new InstancedBufferAttribute(seats, 4));
    shape.instanceCount = held.length;
    this.material = effectMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { uTime: { value: 0 }, uMuch: { value: 0 } } });
    this.mesh = new Mesh(shape, this.material);
    this.mesh.name = "flashes";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  /** `much` is the chance of each going off at each of its ticks. */
  update(much: number, dt: number): void {
    this.time = (this.time + dt) % 600;
    this.material.uniforms.uTime!.value = this.time;
    this.material.uniforms.uMuch!.value = much;
  }
}
