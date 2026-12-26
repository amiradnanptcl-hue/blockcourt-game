// The name of the game as the game opens: it comes together out of its own explosion, which runs backwards. Its
// parts hang in the air over the match, are drawn in faster and faster and lock: first the violet bodies of the
// letters, then the coloured plates on their fronts. The ball comes down on top of it, and by then the name is a
// picture on the page like any other (`.wordmark` in match.css).
//
// It has a canvas of its own, as sharp as the screen is, over the whole page. All of it is one draw: how every part
// lies is a line of a small table, and the graphics chip does the rest. The canvas is made behind the loading
// screen and is gone for good once the name is whole, so that a match never pays for it.
import {
  BufferGeometry,
  Camera,
  CustomBlending,
  DataTexture,
  Float32BufferAttribute,
  FloatType,
  GLSL3,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  MathUtils,
  Mesh,
  NearestFilter,
  NoColorSpace,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Quaternion,
  RawShaderMaterial,
  RGBAFormat,
  Scene,
  ShapeUtils,
  Texture,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
} from "three";
import type { SoundName } from "../audio/sound";
import { paintRandom } from "./canvas";
import { BODIES, NAME_PLAN, type Outline, PLATES } from "./nameParts";
import { settled } from "./warm";

/** The page as the name sees it: how far it goes to every side, in units of the name, from the foot of its first letter. */
export interface Page {
  left: number;
  right: number;
  foot: number;
  head: number;
}

/** When the last part is in its place, and when the ball starts to fall, so that it lands just after that. In seconds. */
export const WHOLE = 1.45;
export const TOPPED = 1.2;
/** The bodies are in their places between these two shares of that time, and the plates between the other two. */
const BODIES_IN = [0.62, 0.82] as const;
const PLATES_IN = [0.86, 1] as const;
/** How soon the air stopped what flew off. Backwards, that is how late a part comes to be pulled in. */
const PULL = 4.2;
/** How far what flew off has fallen, in units a second each second. */
const FALL = 44;
/** The light on a part becomes the light in the picture over its last moments, and it glows a little after it has locked. */
const CALM_DOWN = 0.2;
const GLOW = 0.1;
/** When the last of that glow is out, and the page's own name is all there is. */
export const GONE = WHOLE + 0.3;
export const SPARKS = 72;

/**
 * What is heard of it, and when. What draws the parts in swells for 1.29 seconds (`gather` in synth.ts) and stops dead as
 * the last one locks. The ball comes down as often, and when, as `seat` in match.css says.
 */
export const CUES: readonly (readonly [time: number, name: SoundName, level: number, rate: number])[] = [
  [WHOLE - 1.29, "gather", 0.62, 1],
  [WHOLE, "dunk", 0.5, 1],
  [TOPPED + 0.36, "floor", 0.62, 1],
  [TOPPED + 0.76, "floor", 0.34, 1.04],
  [TOPPED + 1, "floor", 0.18, 1.08],
];

/** How far away whoever looks is, in units, and from how far below. In the picture they are so far away that nothing narrows. */
const EYE = 900;
const BELOW = MathUtils.degToRad(21);
const [SIN, COS] = [Math.sin(BELOW), Math.cos(BELOW)];
const CENTRE = { x: NAME_PLAN.wide / 2, y: 110 } as const;
/** How thick the plates and the letters are: the picture shows so much of them as can be seen from there. */
const PLATE_DEEP = NAME_PLAN.plate / SIN;
const DEEP = NAME_PLAN.deep / SIN;

/** What a side of a part is, for the paint. */
const Side = { Front: 0, Plate: 1, PlateCut: 2, Body: 3, BodyCut: 4, Hidden: 5, Spark: 6 } as const;
/** How many numbers there are for each part, four at a time: where it is off its place and how it glows; how it is turned; how calm it is and how long; and where its middle belongs. */
const ROW = 16;

const letters: readonly Outline[] = [...BODIES, ...PLATES];
const COUNT = letters.length + SPARKS;

/** The corners of a part in units, each once. */
function corners([, at]: Outline): Vector2[] {
  return Array.from({ length: at.length / 2 }, (_, i) => new Vector2(at[2 * i]! / 10, at[2 * i + 1]! / 10));
}

function middle(ring: readonly Vector2[]): Vector2 {
  const sum = new Vector2();
  for (const p of ring) sum.add(p);
  return sum.divideScalar(ring.length);
}

const smooth = (a: number, b: number, x: number): number => MathUtils.smoothstep(x, a, b);
/** A share between 0 and 1 for each number in turn, that never lies near the last few. */
const strewn = (i: number, by: number): number => (0.5 + i * by) % 1;

/** Where every part is, and how it lies, at any moment. */
export class Rewind {
  /** The table for the graphics chip. */
  readonly poses = new Float32Array(COUNT * ROW);
  /** How much what is nearer looks larger: 1 while they fly, and 0 once the name is a picture. */
  depth = 1;
  /** For each part: where it hangs, off its place, and when it locks. */
  private readonly from = new Float64Array(COUNT * 4);
  /** The way it is turned about, and how far. */
  private readonly turns = new Float64Array(COUNT * 4);
  private readonly spot = { x: 0, y: 0, near: 0 };

  constructor(page: Page) {
    this.hang(page);
  }

  /** Hangs everything in the air over a page of this shape. */
  hang(page: Page): void {
    const random = paintRandom(7);
    const way = new Vector3();
    const q = new Quaternion();
    const mids = letters.map((one) => middle(corners(one)));
    const far = Math.max(...mids.map((m) => Math.hypot(m.x - CENTRE.x, m.y - CENTRE.y)));
    const reach = { left: Math.max(page.left, CENTRE.x - 460), right: Math.min(page.right, CENTRE.x + 460), low: Math.max(page.foot, CENTRE.y - 600) };
    for (const [first, all, [soonest, latest]] of [
      [0, BODIES, BODIES_IN],
      [BODIES.length, PLATES, PLATES_IN],
    ] as const) {
      const plates = all === PLATES;
      const mine = mids.slice(first, first + all.length);
      const byX = mine.map((m, i) => ({ i, at: m.x })).sort((a, b) => a.at - b.at);
      const byY = mine.map((m, i) => ({ i, at: m.y })).sort((a, b) => b.at - a.at);
      const last = Math.min(...mine.map((m) => Math.hypot(m.x - CENTRE.x, m.y - CENTRE.y)));
      mine.forEach((m, k) => {
        const i = first + k;
        // What was on the left flew to the left, and what was high up flew high, or not so low.
        const across = (byX.findIndex((one) => one.i === k) + 0.2 + 0.6 * random()) / mine.length;
        const down = 0.55 * (byY.findIndex((one) => one.i === k) / mine.length) + 0.45 * strewn(k, 0.618);
        const x = reach.left + (reach.right - reach.left) * across;
        const y = page.head - 14 - (page.head - 14 - reach.low) * down ** 1.45;
        // The plates flew towards whoever looks, and the bodies away from them.
        const deep = strewn(k, 0.755);
        const z = plates ? 70 + 500 * deep ** 1.7 : -70 - 640 * deep;
        const lock = WHOLE * (soonest + (latest - soonest) * (1 - (Math.hypot(m.x - CENTRE.x, m.y - CENTRE.y) - last) / (far - last)));
        const share = 1 - z / EYE;
        this.from.set([CENTRE.x + (x - CENTRE.x) * share - m.x, CENTRE.y + (y - CENTRE.y) * share - z * SIN - m.y + FALL * lock * lock, z, lock], i * 4);
        way.set(random() - 0.5, random() - 0.5, 0.7 * (random() - 0.5)).normalize();
        this.turns.set([way.x, way.y, way.z, (plates ? 1 + 1.9 * random() : 0.6 + 1.4 * random()) * (random() < 0.5 ? -1 : 1)], i * 4);
        this.poses.set([m.x, m.y, plates ? -PLATE_DEEP / 2 : -(PLATE_DEEP + DEEP) / 2], i * ROW + 12);
      });
    }
    // Sparks go into the letters from every side. Each lies along its own way.
    for (let i = letters.length; i < COUNT; i++) {
      const m = mids[Math.floor(random() * mids.length)] as Vector2;
      const round = Math.PI * 2 * strewn(i, 0.618);
      way.set(Math.cos(round), Math.sin(round) * 1.2, 0.9 * (random() - 0.35)).normalize();
      const long = 240 + 380 * random();
      this.from.set([way.x * long, way.y * long, way.z * long, WHOLE * (0.7 + 0.3 * random())], i * 4);
      q.setFromUnitVectors(new Vector3(1, 0, 0), way);
      this.poses.set([q.x, q.y, q.z, q.w], i * ROW + 4);
      this.poses.set([m.x, m.y, -4], i * ROW + 12);
    }
    this.at(0);
  }

  /** Everything as it is so many seconds after the start. */
  at(time: number): void {
    const { poses, from, turns } = this;
    this.depth = 1 - smooth(0.66 * WHOLE, WHOLE, time);
    for (let i = 0; i < COUNT; i++) {
      const row = i * ROW;
      const own = i * 4;
      const lock = from[own + 3]!;
      const left = Math.max(0, lock - time);
      const whole = 1 - Math.exp(-PULL * lock);
      const away = (1 - Math.exp(-PULL * left)) / whole;
      const fallen = i < letters.length ? FALL * left * left : 0;
      poses[row] = from[own]! * away;
      poses[row + 1] = from[own + 1]! * away - fallen;
      poses[row + 2] = from[own + 2]! * away;
      if (i >= letters.length) {
        // It goes out where it goes in. The faster it is, the longer.
        const fast = (Math.hypot(from[own]!, from[own + 1]!, from[own + 2]!) * PULL * Math.exp(-PULL * left)) / whole;
        poses[row + 3] = left > 0 ? smooth(0.02, 0.5, 1 - away) : 0;
        poses[row + 9] = 3 + 0.045 * fast;
        continue;
      }
      poses[row + 3] = left > 0 ? 0 : Math.exp((lock - time) / GLOW);
      const half = (turns[own + 3]! * (0.72 * away + (0.28 * left) / lock)) / 2;
      const sin = Math.sin(half);
      poses[row + 4] = turns[own]! * sin;
      poses[row + 5] = turns[own + 1]! * sin;
      poses[row + 6] = turns[own + 2]! * sin;
      poses[row + 7] = Math.cos(half);
      poses[row + 8] = 1 - smooth(0, CALM_DOWN, left);
      poses[row + 9] = 1;
    }
  }

  /** Where the middle of a part is on the page, in units, and how near: 1 where the name is, and 0 at the eye. */
  seen(i: number): { x: number; y: number; near: number } {
    const row = i * ROW;
    const { poses, spot } = this;
    const y = poses[row + 1]! + poses[row + 13]! - CENTRE.y;
    const z = poses[row + 2]! + poses[row + 14]!;
    spot.near = 1 - (this.depth * (z * COS - y * (SIN / COS))) / EYE;
    spot.x = CENTRE.x + (poses[row]! + poses[row + 12]! - CENTRE.x) / spot.near;
    spot.y = CENTRE.y + (y + z * SIN) / spot.near;
    return spot;
  }
}

/** Every part, whole and in its place, in one piece. A corner knows which part it is of and what kind of side it is on. */
export function solid(): BufferGeometry {
  const at: number[] = [];
  const out: number[] = [];
  const what: number[] = [];
  const index: number[] = [];
  const corner = (x: number, y: number, z: number, nx: number, ny: number, nz: number, part: number, side: number): number => {
    at.push(x, y, z);
    out.push(nx, ny, nz);
    what.push(part, side);
    return at.length / 3 - 1;
  };
  letters.forEach((one, part) => {
    const plate = part >= BODIES.length;
    const [front, back] = plate ? [0, -PLATE_DEEP] : [-PLATE_DEEP, -DEEP];
    const ring = corners(one);
    const faces = ShapeUtils.triangulateShape(ring, []);
    const top = ring.map((p) => corner(p.x, p.y, front, 0, 0, 1, part, plate ? Side.Front : Side.Body));
    const foot = ring.map((p) => corner(p.x, p.y, back, 0, 0, -1, part, Side.Hidden));
    for (const [a, b, c] of faces as [number, number, number][]) index.push(top[a]!, top[b]!, top[c]!, foot[a]!, foot[c]!, foot[b]!);
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length]!;
      const long = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const [nx, ny] = [(q.y - p.y) / long, (p.x - q.x) / long];
      const cut = one[0][i] === "1";
      const side = plate ? (cut ? Side.PlateCut : Side.Plate) : cut ? Side.BodyCut : Side.Body;
      const [a, b, c, d] = [corner(p.x, p.y, front, nx, ny, 0, part, side), corner(p.x, p.y, back, nx, ny, 0, part, side), corner(q.x, q.y, back, nx, ny, 0, part, side), corner(q.x, q.y, front, nx, ny, 0, part, side)];
      index.push(a, b, c, a, c, d);
    });
  });
  for (let part = letters.length; part < COUNT; part++) {
    const [a, b, c, d] = [corner(-0.5, -0.5, 0, 0, 0, 1, part, Side.Spark), corner(0.5, -0.5, 0, 0, 0, 1, part, Side.Spark), corner(0.5, 0.5, 0, 0, 0, 1, part, Side.Spark), corner(-0.5, 0.5, 0, 0, 0, 1, part, Side.Spark)];
    index.push(a, b, c, a, c, d);
  }
  const shape = new BufferGeometry();
  shape.setAttribute("position", new Float32BufferAttribute(at, 3));
  shape.setAttribute("normal", new Float32BufferAttribute(out, 3));
  shape.setAttribute("what", new Float32BufferAttribute(what, 2));
  shape.setIndex(index);
  return shape;
}

const VERTEX = /* glsl */ `
precision highp float;
precision highp sampler2D;
in vec3 position, normal;
in vec2 what; // which part it is of, and what kind of side it is on
uniform sampler2D uPoses;
uniform vec4 uPlace; // where the name's first foot is on the page and how large a unit is, in pixels, and how deep it all looks
uniform vec2 uPage;
out vec3 vOut;
out vec3 vSpot; // where it belongs, in units, or where on a spark it is
out vec3 vState; // how it glows, how calm it is, and how far behind the name
flat out int vSide;
flat out int vPart;
vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  int part = int(what.x + 0.5);
  vSide = int(what.y + 0.5);
  vPart = part;
  vec4 off = texelFetch(uPoses, ivec2(0, part), 0);
  vec4 q = texelFetch(uPoses, ivec2(1, part), 0);
  vec2 how = texelFetch(uPoses, ivec2(2, part), 0).xy;
  vec3 middle = texelFetch(uPoses, ivec2(3, part), 0).xyz;
  bool spark = vSide == ${Side.Spark};
  vec3 own = spark ? position * vec3(how.y, 2.0, 1.0) : position - middle;
  vec3 p = middle + turn(q, own) + off.xyz;
  vec3 n = turn(q, normal);
  // It is looked at from below, as the letters in the picture are.
  vOut = vec3(n.x, n.y * ${COS.toFixed(5)} + n.z * ${SIN.toFixed(5)}, n.z * ${COS.toFixed(5)} - n.y * ${SIN.toFixed(5)});
  vSpot = position;
  vState = vec3(off.w, how.x, clamp(-off.z / 700.0, 0.0, 1.0));
  float y = p.y - ${CENTRE.y.toFixed(1)};
  float deep = p.z * ${COS.toFixed(5)} - y * ${(SIN / COS).toFixed(5)};
  float w = 1.0 - uPlace.w * deep / ${EYE.toFixed(1)};
  vec2 centre = uPlace.xy + uPlace.z * vec2(${CENTRE.x.toFixed(1)}, -${CENTRE.y.toFixed(1)});
  vec2 to = uPlace.z * vec2(p.x - ${CENTRE.x.toFixed(1)}, -(y + p.z * ${SIN.toFixed(5)}));
  gl_Position = vec4((centre / uPage * 2.0 - 1.0) * vec2(1.0, -1.0) * w + to / uPage * vec2(2.0, -2.0), -deep / 2400.0 * w, w);
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
in vec3 vOut;
in vec3 vSpot;
in vec3 vState;
flat in int vSide;
flat in int vPart;
uniform sampler2D uName;
out vec4 colour;
const vec3 LAMP = normalize(vec3(-0.45, 0.62, 0.72));
// What the light does not reach is not black: the evening round it is violet.
const vec3 DUSK = vec3(0.68, 0.42, 0.86);
void main() {
  bool upper = vSpot.y > 108.0;
  if (vSide == ${Side.Spark}) {
    vec3 ink = vPart % 3 == 0 ? vec3(1.0, 0.35, 0.62) : vec3(1.0, 0.78, 0.32);
    float thin = 1.0 - abs(vSpot.y) * 2.0;
    colour = vec4(ink * vState.x * thin * smoothstep(0.5, -0.3, abs(vSpot.x)) * 1.5, 0.0);
    return;
  }
  vec3 n = normalize(vOut);
  float lit = max(dot(n, LAMP), 0.0);
  float shine = pow(max(dot(reflect(-LAMP, n), vec3(0.0, 0.0, 1.0)), 0.0), 26.0);
  float calm = vState.y;
  // How far back it is in the letter: 0 at its front and 1 at its back.
  float back = clamp(-vSpot.z / ${DEEP.toFixed(3)}, 0.0, 1.0);
  vec3 body = mix(mix(vec3(0.416, 0.271, 1.0), vec3(0.29, 0.137, 0.918), min(back / 0.35, 1.0)), vec3(0.129, 0.043, 0.525), max(0.0, (back - 0.35) / 0.65));
  vec3 ink;
  if (vSide == ${Side.Front}) {
    vec2 uv = (vSpot.xy - vec2(${NAME_PLAN.left.toFixed(1)}, ${NAME_PLAN.foot.toFixed(1)})) / vec2(${(NAME_PLAN.right - NAME_PLAN.left).toFixed(1)}, ${(NAME_PLAN.head - NAME_PLAN.foot).toFixed(1)});
    vec3 painted = texture(uName, uv).rgb;
    ink = mix(painted * mix(DUSK, vec3(1.12), smoothstep(0.0, 0.85, lit)) + shine * vec3(1.0, 0.95, 0.85) * 0.8, painted, calm);
  } else if (vSide == ${Side.Plate}) {
    vec3 edge = upper ? vec3(0.851, 0.337, 0.039) : vec3(0.725, 0.031, 0.478);
    ink = mix(edge * mix(DUSK, vec3(1.5), lit) + shine * 0.4, edge, calm);
  } else if (vSide == ${Side.PlateCut}) {
    // Where it broke it is still hot.
    ink = (upper ? vec3(1.0, 0.72, 0.2) : vec3(1.0, 0.36, 0.62)) * (0.8 + 0.5 * lit);
  } else if (vSide == ${Side.Body}) {
    vec3 shade = mix(body, vec3(0.059, 0.02, 0.196), smoothstep(0.349, 0.169, back) * 0.7);
    ink = mix(body * (0.55 + 0.95 * lit) + shine * vec3(0.6, 0.5, 1.0) * 0.6, n.z > 0.5 ? body : shade, calm);
  } else if (vSide == ${Side.BodyCut}) {
    ink = mix(vec3(0.62, 0.42, 1.0), vec3(0.86, 0.28, 0.95), back) * (0.7 + 0.6 * lit);
  } else ink = vec3(0.16, 0.07, 0.5) * (0.7 + 0.7 * lit);
  ink *= 1.0 - 0.3 * vState.z;
  // A plate flares up as it locks. The body under it only shimmers.
  ink += vState.x * (vSide <= ${Side.PlateCut} ? vec3(0.75, 0.64, 0.46) : vec3(0.2, 0.15, 0.24));
  colour = vec4(ink, 1.0);
}`;

/** As sharp as the screen, but never more than so many pixels: it is only there for a moment. */
const SHARPEST = 3;
const MOST_PIXELS = 3_600_000;
/** From here on an edge without smoothing cannot be told from one with it, and it saves a phone the memory. */
const FINE = 2;
/** A phone that stops for longer than this, in seconds, goes on from where it was. */
const LONGEST = 0.05;

/** Plays a sound, or does not: that is for whoever is asked to say. */
export type Hear = (name: SoundName, level: number, rate: number) => void;

/** The canvas it is drawn on, over the page's own name, which is out of sight until it is whole. */
export class NameBurst {
  private readonly canvas = document.createElement("canvas");
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new Camera();
  private readonly shape = solid();
  private readonly paint: RawShaderMaterial;
  private readonly poses: DataTexture;
  private readonly picture: Texture;
  private readonly run: Rewind;
  /** For the paint: see uPlace and uPage there. */
  private readonly place = new Vector4();
  private readonly page = new Vector2();
  private hear: Hear = () => {};
  private time = 0;
  private last = 0;
  private cue = 0;
  private drawn = true;

  /**
   * Makes all of it ready, with everything hanging in the air. Null where it cannot be had or `late` says that nobody
   * waits for it any more: then the name just lands, as it does whenever the home screen comes back. What it wants of the
   * graphics chip it asks for at once, while its picture is still on the way: call it before the chip is given a court to do.
   */
  static async ready(name: HTMLElement, late: () => boolean): Promise<NameBurst | null> {
    const letters = name.querySelector("span");
    const picture = name.querySelector("img");
    if (!letters || !picture || letters.offsetWidth === 0) return null;
    let burst: NameBurst | null = null;
    try {
      burst = new NameBurst(name, letters, picture);
      await picture.decode();
      await settled(burst.renderer);
      if (!late() && burst.first()) return burst;
    } catch (err) {
      console.warn("The name comes without its explosion", err);
    }
    burst?.end();
    return null;
  }

  private constructor(
    private readonly name: HTMLElement,
    private readonly letters: HTMLElement,
    picture: HTMLImageElement,
  ) {
    const { canvas } = this;
    // Over the letters and under the ball.
    letters.after(canvas);
    this.measure();
    const ratio = this.ratio();
    try {
      this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: ratio < FINE, stencil: false });
    } catch (err) {
      canvas.remove();
      throw err;
    }
    this.renderer.outputColorSpace = LinearSRGBColorSpace;
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.picture = new Texture(picture);
    this.picture.colorSpace = NoColorSpace;
    this.picture.minFilter = LinearMipmapLinearFilter;
    this.picture.magFilter = LinearFilter;
    this.picture.anisotropy = 4;
    this.run = new Rewind(this.around());
    this.poses = new DataTexture(this.run.poses, ROW / 4, COUNT, RGBAFormat, FloatType);
    this.poses.minFilter = this.poses.magFilter = NearestFilter;
    this.paint = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { uPoses: { value: this.poses }, uName: { value: this.picture }, uPlace: { value: this.place }, uPage: { value: this.page } },
      // The sparks only add their light: they cover nothing.
      transparent: true,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    });
    const mesh = new Mesh(this.shape, this.paint);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.size();
    name.classList.add("is-apart");
    this.renderer.compile(this.scene, this.camera);
  }

  /** The first picture of it, once there is everything for that. False if the name is not on the page any more. */
  private first(): boolean {
    if (!this.fit(true)) return false;
    this.picture.needsUpdate = true;
    this.draw();
    return true;
  }

  /** Runs it, and says what is heard of it. Whoever leaves the page meanwhile ends it. */
  begin(hear: Hear): void {
    this.hear = hear;
    this.fit();
    this.last = performance.now();
    this.frame(this.last);
  }

  private readonly frame = (now: number): void => {
    this.time += Math.min(LONGEST, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (!this.measure()) {
      this.end();
      return;
    }
    const { time, name } = this;
    for (let next = CUES[this.cue]; next && time >= next[0]; next = CUES[++this.cue]) this.hear(next[1], next[2], next[3]);
    if (time >= TOPPED) name.classList.add("is-topped");
    if (time >= WHOLE) {
      name.classList.add("is-whole");
      name.classList.remove("is-apart");
    }
    if (time < GONE) this.draw();
    else this.end();
    if (this.cue < CUES.length) requestAnimationFrame(this.frame);
  };

  /** Hangs it over the page as that is now, if that has been turned since or `anew`. False once the name is not on it any more. */
  private fit(anew = false): boolean {
    const { x, y } = this.page;
    if (!this.measure()) return false;
    const turned = this.page.x !== x || this.page.y !== y;
    if (turned || anew) this.run.hang(this.around());
    if (turned) this.size();
    return true;
  }

  /** Where the letters are on the page now. False once they are not on it any more. */
  private measure(): boolean {
    const at = this.letters.getBoundingClientRect();
    if (at.width === 0) return false;
    // Once it is done there is only the time left to keep, for what is heard.
    if (!this.drawn) return true;
    const over = this.canvas.getBoundingClientRect();
    const unit = at.width / (NAME_PLAN.right - NAME_PLAN.left);
    this.place.set(at.left - over.left - NAME_PLAN.left * unit, at.top - over.top + NAME_PLAN.head * unit, unit, this.place.w);
    this.page.set(Math.max(1, over.width), Math.max(1, over.height));
    return true;
  }

  /** How far the page goes round the name, in units of it. */
  private around(): Page {
    const { x, y, z: unit } = this.place;
    return { left: -x / unit, right: (this.page.x - x) / unit, foot: (y - this.page.y) / unit, head: y / unit };
  }

  private ratio(): number {
    return Math.min(window.devicePixelRatio || 1, SHARPEST, Math.sqrt(MOST_PIXELS / (this.page.x * this.page.y)));
  }

  private size(): void {
    this.renderer.setPixelRatio(this.ratio());
    this.renderer.setSize(this.page.x, this.page.y, false);
  }

  private draw(): void {
    this.run.at(this.time);
    this.place.w = this.run.depth;
    this.poses.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }

  /** Nothing of it is left: the page's own name is all there is. */
  private end(): void {
    if (!this.drawn) return;
    this.drawn = false;
    this.name.classList.remove("is-apart");
    this.canvas.remove();
    for (const thing of [this.shape, this.paint, this.poses, this.picture, this.renderer]) thing.dispose();
    this.renderer.forceContextLoss();
  }
}
