// The test crowd: every spectator in one draw call, and the stands they sit on in another.
// Spectators are a few boxes and a ball for a head. They sway, and throw their arms up when
// told to cheer. All of that happens on the graphics chip, so a full stand costs the page nothing.
import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  Color,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { paintRandom } from "./canvas";
import { planStands } from "./crowdLayout";

const SHIRT = 0;
const SKIN = 1;
const LEGS = 2;
const HAIR = 3;

const SHOULDER_X = 0.22;
const SHOULDER_Y = 0.5;

const SHIRTS = ["#f2efe8", "#dc5f1d", "#1d3557", "#2a9d8f", "#c9453f", "#e9c46a", "#3d405b", "#8d99ae", "#2b2d42", "#588157", "#d9d9d9", "#6d597a"];
const SKINS = ["#f1c9a5", "#d9a57c", "#b97a50", "#8d5a3c", "#5c3a26"];
const HAIRS = ["#17110e", "#2e1d14", "#5a3a22", "#8c6b3f", "#b9b3a9", "#101010"];

function piece(g: BufferGeometry, part: number, arm = 0): BufferGeometry {
  g.deleteAttribute("uv");
  const n = g.getAttribute("position").count;
  g.setAttribute("aPart", new BufferAttribute(new Float32Array(n).fill(part), 1));
  // Which shoulder an arm hangs from: -1 or 1. Zero for everything else.
  g.setAttribute("aArm", new BufferAttribute(new Float32Array(n).fill(arm), 1));
  return g;
}

/** One seated spectator. The origin is the hips on the step, facing +Z. About 140 triangles. */
function figure(): BufferGeometry {
  const parts = [
    piece(new BoxGeometry(0.36, 0.5, 0.2).translate(0, 0.29, 0), SHIRT),
    piece(new SphereGeometry(0.105, 6, 4).translate(0, 0.7, 0.01), SKIN),
    piece(new SphereGeometry(0.113, 6, 2, 0, Math.PI * 2, 0, Math.PI * 0.5).translate(0, 0.705, -0.012), HAIR),
  ];
  for (const side of [-1, 1]) {
    parts.push(
      piece(new BoxGeometry(0.14, 0.13, 0.44).translate(side * 0.095, 0.065, 0.2), LEGS),
      piece(new BoxGeometry(0.11, 0.42, 0.11).translate(side * 0.095, -0.2, 0.39), LEGS),
      // Arms hang straight down here. The shader swings them from the shoulder.
      piece(new BoxGeometry(0.085, 0.5, 0.085).translate(side * SHOULDER_X, SHOULDER_Y - 0.25, 0), SKIN, side),
    );
  }
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

const VERTEX_HEAD = /* glsl */ `
attribute float aPart;
attribute float aArm;
attribute vec3 iShirt;
attribute vec3 iSkin;
attribute vec3 iHair;
attribute float iSeed;
uniform float uTime;
uniform float uCheer;
varying vec3 vTint;
// Some of the crowd jump up at once, some late, some hardly at all.
float crowdExcite() {
  return clamp(uCheer * 1.7 - iSeed * 0.7, 0.0, 1.0);
}
// Swings an arm about the shoulder: resting on the lap, or pumping overhead.
vec3 crowdArm(vec3 v, float raise) {
  float a = mix(-0.9, -2.75, raise) + 0.05 * sin(uTime * 0.9 + iSeed * 31.0);
  float s = sin(a);
  float c = cos(a);
  return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
}`;

const VERTEX_NORMAL = /* glsl */ `
float crowdRaise = crowdExcite() * (0.78 + 0.22 * sin(uTime * 11.0 + iSeed * 50.0));
if (aArm != 0.0) objectNormal = crowdArm(objectNormal, crowdRaise);`;

const VERTEX_BODY = /* glsl */ `
if (aArm != 0.0) {
  vec3 shoulder = vec3(aArm * ${SHOULDER_X.toFixed(3)}, ${SHOULDER_Y.toFixed(3)}, 0.0);
  transformed = shoulder + crowdArm(transformed - shoulder, crowdRaise);
  transformed.x += aArm * 0.22 * crowdRaise * (transformed.y - shoulder.y);
}
// A slow sway from the seat, and a bounce while cheering.
transformed.x += 0.05 * sin(uTime * (0.5 + iSeed * 0.6) + iSeed * 40.0) * max(transformed.y, 0.0);
transformed.y += crowdExcite() * 0.09 * abs(sin(uTime * 7.0 + iSeed * 30.0)) * step(0.02, transformed.y);
vec3 crowdLegs = mix(vec3(0.02, 0.022, 0.03), vec3(0.09, 0.085, 0.075), fract(iSeed * 7.31));
vTint = aPart < 0.5 ? iShirt : aPart < 1.5 ? iSkin : aPart < 2.5 ? crowdLegs : iHair;`;

export class Crowd {
  readonly group = new Group();
  /** How many seats there are. */
  readonly capacity: number;
  private readonly people: InstancedMesh;
  private readonly uniforms = { uTime: { value: 0 }, uCheer: { value: 0 } };
  private level = 0;

  constructor() {
    const plan = planStands();
    const rand = paintRandom(41);

    const steps = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial(), plan.steps.length);
    const m = new Matrix4();
    const colour = new Color();
    plan.steps.forEach((s, i) => {
      m.makeScale(s.width, s.height, s.depth).setPosition(s.x, s.height / 2, s.z);
      steps.setMatrixAt(i, m);
      steps.setColorAt(i, colour.set(s.height % 0.8 < 0.4 ? "#6b7077" : "#7a8087"));
    });
    steps.frustumCulled = false;
    this.group.add(steps);

    // Shuffle the seats, so a part-full stand is thin everywhere and not empty at one end.
    const seats = plan.seats.slice();
    for (let i = seats.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [seats[i], seats[j]] = [seats[j]!, seats[i]!];
    }
    this.capacity = seats.length;

    const geometry = figure();
    const shirts = new Float32Array(this.capacity * 3);
    const skins = new Float32Array(this.capacity * 3);
    const hairs = new Float32Array(this.capacity * 3);
    const seeds = new Float32Array(this.capacity);
    const pick = (list: string[], into: Float32Array, i: number): void => {
      colour.set(list[Math.floor(rand() * list.length)] ?? "#888888").toArray(into, i * 3);
    };
    const material = new MeshLambertMaterial();
    material.onBeforeCompile = (shader) => {
      shader.uniforms["uTime"] = this.uniforms.uTime;
      shader.uniforms["uCheer"] = this.uniforms.uCheer;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\n${VERTEX_HEAD}`)
        .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>\n${VERTEX_NORMAL}`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERTEX_BODY}`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vTint;")
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= vTint;");
    };
    material.customProgramCacheKey = () => "crowd";

    this.people = new InstancedMesh(geometry, material, this.capacity);
    const at = new Vector3();
    const turn = new Quaternion();
    const size = new Vector3();
    const up = new Vector3(0, 1, 0);
    seats.forEach((seat, i) => {
      const scale = 0.92 + rand() * 0.14;
      at.set(seat.x, seat.y, seat.z);
      turn.setFromAxisAngle(up, seat.facing + (rand() - 0.5) * 0.3);
      this.people.setMatrixAt(i, m.compose(at, turn, size.setScalar(scale)));
      pick(SHIRTS, shirts, i);
      pick(SKINS, skins, i);
      pick(HAIRS, hairs, i);
      seeds[i] = rand();
    });
    geometry.setAttribute("iShirt", new InstancedBufferAttribute(shirts, 3));
    geometry.setAttribute("iSkin", new InstancedBufferAttribute(skins, 3));
    geometry.setAttribute("iHair", new InstancedBufferAttribute(hairs, 3));
    geometry.setAttribute("iSeed", new InstancedBufferAttribute(seeds, 1));
    this.people.frustumCulled = false;
    this.group.add(this.people);
  }

  get count(): number {
    return this.people.count;
  }

  /** Fills this many seats. */
  setCount(n: number): void {
    this.people.count = Math.max(0, Math.min(this.capacity, Math.round(n)));
    this.people.visible = this.people.count > 0;
  }

  /** A basket went in. */
  cheer(): void {
    this.level = 1;
  }

  update(dt: number): void {
    this.uniforms.uTime.value += dt;
    this.level = Math.max(0, this.level - dt / 2.8);
    const wanted = Math.min(1, this.level * 2.4);
    const shown = this.uniforms.uCheer.value;
    this.uniforms.uCheer.value = shown + (wanted - shown) * Math.min(1, dt * 9);
  }
}
