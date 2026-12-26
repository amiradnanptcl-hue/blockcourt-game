// The timing meter: an arc beside the shooter that fills with the jump, with a needle across it at
// the point it has come to. The hot gate is the real Perfect window and the pale band the real Good
// window, so it never misleads. The gate stands out from the arc. While the needle is in it the gate
// swells and glows, and the whole arc turns gold with it. Held any longer, it turns red.
import { Color, Mesh, PlaneGeometry, ShaderMaterial, type Vector3 } from "three";
import { clamp } from "../sim/math";
import { distanceToHoop } from "../sim/rules";
import { AUTO_RELEASE_TICK, Grade, goodTicks, IDEAL_TICK, perfectTicks, windowScale } from "../sim/shot";
import { type GameState, Mode } from "../sim/state";

const SIZE = 1.5;
/** However small it is drawn, its middle is this far out to the side, in metres, so it is clear of the shooter's arms. */
const CLEAR = 0.7;

const vertexShader = /* glsl */ `
varying vec2 vP;
void main() {
  vP = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragmentShader = /* glsl */ `
precision highp float;
varying vec2 vP;
uniform float uFill, uIdeal, uPerfect, uGood, uAlpha, uFlash;
uniform vec3 uFillColour, uDeep, uMist, uGold, uAmber, uPink;
const float R = 0.62;
const float HALF_W = 0.042;
const float SPAN = 0.98; // radians either side of level
const float GATE_W = 0.076; // how far the gate reaches either side of the arc's middle
const float NEEDLE_W = 0.092;
const float RIM = 0.02; // the dark edge round everything
const float SWELL = 0.016;
const float GLOW = 11.0; // how soon the glow round the gate fades

float band(float v, float lo, float hi, float aa) {
  return smoothstep(lo - aa, lo + aa, v) * (1.0 - smoothstep(hi - aa, hi + aa, v));
}

// How far outside a bar across the arc this is: 'along' it and 'across' it, with its corners taken off.
float bar(vec2 at, vec2 half_, float corner) {
  vec2 q = abs(at) - half_ + corner;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner;
}

void main() {
  vec2 p = vP + vec2(0.42, 0.0);
  float r = length(p);
  float a = atan(p.y, p.x);
  float t = (a + SPAN) / (2.0 * SPAN);
  float aaR = fwidth(r);
  float aaT = fwidth(t);
  // Rounded ends
  float over = max(abs(a) - SPAN, 0.0) * R;
  float d = length(vec2(r - R, over)) - HALF_W;
  float body = 1.0 - smoothstep(-aaR, aaR, d);
  float edge = 1.0 - smoothstep(-aaR, aaR, d - RIM);
  // The gate, and the needle that runs along the arc to it.
  float metres = 2.0 * SPAN * R;
  // Lit while the needle is inside it.
  float lit = (1.0 - smoothstep(uPerfect, uPerfect * 1.25 + 1e-4, abs(uFill - uIdeal))) * step(1e-4, uPerfect);
  float gate = bar(vec2((t - uIdeal) * metres, r - R), vec2(max(uPerfect * metres, 0.001), GATE_W) + SWELL * lit, 0.008);
  float needle = bar(vec2((t - uFill) * metres, r - R), vec2(0.013, NEEDLE_W), 0.012);
  float gateOn = (1.0 - smoothstep(-aaR, aaR, gate)) * step(1e-4, uPerfect);
  float gateEdge = (1.0 - smoothstep(-aaR, aaR, gate - RIM)) * step(1e-4, uPerfect);
  float needleOn = 1.0 - smoothstep(-aaR, aaR, needle);
  float needleEdge = 1.0 - smoothstep(-aaR, aaR, needle - RIM);
  float glow = 0.62 * lit * exp(-GLOW * max(gate, 0.0));
  if (max(max(edge, glow), max(gateEdge, needleEdge)) * uAlpha < 0.02) discard;

  vec3 col = uDeep;
  float alpha = 0.86 * edge;
  float good = band(t, uIdeal - uGood, uIdeal + uGood, aaT);
  float filled = 1.0 - smoothstep(uFill - aaT, uFill + aaT, t);
  // Lit from its outer edge in, as if it were round.
  float shine = smoothstep(-HALF_W, HALF_W, r - R);
  col = mix(col, uMist, good * body * 0.75);
  col = mix(col, mix(uFillColour, mix(uAmber, uGold, shine), lit) * (0.8 + 0.2 * shine), filled * body * 0.95);
  alpha = mix(alpha, 1.0, max(filled, good * 0.8) * body);
  col = mix(col, uGold, glow * (1.0 - edge));
  alpha = max(alpha, glow);
  col = mix(col, mix(uDeep, vec3(1.0), lit), gateEdge);
  vec3 hot = mix(uPink, uGold, clamp(0.5 + (r - R) / (2.0 * GATE_W), 0.0, 1.0));
  col = mix(col, mix(hot, uGold, lit), gateOn);
  col = mix(col, vec3(1.0), uFlash * max(body, gateOn));
  alpha = max(alpha, gateEdge);
  // The needle stays visible over everything.
  col = mix(col, uDeep, needleEdge);
  col = mix(col, vec3(1.0), needleOn);
  alpha = max(alpha, needleEdge);
  gl_FragColor = vec4(col, alpha * uAlpha);
  #include <colorspace_fragment>
}`;

const WHITE = new Color("#fff6d0");
const EARLY = new Color("#5aa9ff");
const LATE = new Color("#ff5a4a");
const FAR = new Color("#8f88b3");

/** What the arc is filled with, by how the release was. */
function fillFor(grade: number): Color {
  return grade === Grade.Early ? EARLY : grade === Grade.Late ? LATE : grade === Grade.Far ? FAR : WHITE;
}

/** The same, with the ball still held: later with every step once the gold is behind it. All of it in shares of the arc. */
function tint(out: Color, grade: number, fill: number, ideal: number, perfect: number, good: number): void {
  out.copy(fillFor(grade));
  if (grade === Grade.None) out.lerp(LATE, clamp((fill - ideal - perfect) / Math.max(good - perfect, 1e-4), 0, 1));
}

/** How far out to the side of the shooter the middle of a meter of this size stands, in metres. */
export function meterReach(size: number): number {
  return Math.max(CLEAR, 0.5 * size);
}

/** Pixels that the word for a release may lie over the arm of whoever let go, sooner than go to their other side. */
const WORD_OVER = 30;

/**
 * Where that word goes on a screen that is `across` wide: the end of it that is next to them, and which side of them it
 * is on. `left` and `right` are just clear of them, and `wide` is the room it needs. It is on their left as a rule, for
 * the thumb buttons are on the right. With too little room on both sides it hides as little of them as can be, but it
 * is always all there to read.
 */
export function wordAt(left: number, right: number, wide: number, across: number, out: { x: number; side: number }): void {
  const over = wide - left;
  out.side = over <= WORD_OVER || over <= right + wide - across ? -1 : 1;
  out.x = out.side < 0 ? Math.min(across, Math.max(left, wide)) : Math.max(0, Math.min(right, across - wide));
}

export class Meter {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  private alpha = 0;
  private flash = 0;

  constructor() {
    this.mesh = new Mesh(
      new PlaneGeometry(SIZE, SIZE),
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uFill: { value: 0 },
          uIdeal: { value: IDEAL_TICK / AUTO_RELEASE_TICK },
          uPerfect: { value: 0 },
          uGood: { value: 0 },
          uAlpha: { value: 0 },
          uFlash: { value: 0 },
          uFillColour: { value: new Color().copy(WHITE) },
          uDeep: { value: new Color("#12063a") },
          uMist: { value: new Color("#8f7bff") },
          uGold: { value: new Color("#ffe04a") },
          uAmber: { value: new Color("#ffa31c") },
          uPink: { value: new Color("#ff2a86") },
        },
      }),
    );
    this.mesh.renderOrder = 10;
    this.mesh.frustumCulled = false;
  }

  released(grade: number): void {
    if (grade === Grade.Perfect) this.flash = 1;
  }

  update(s: GameState, alpha: number, dt: number, anchor: Vector3, cameraRight: Vector3, facing: Mesh["quaternion"]): void {
    const p = s.player;
    const u = this.mesh.material.uniforms;
    const shooting = p.mode === Mode.Shoot;
    const following = p.mode === Mode.Follow;
    const scale = windowScale(distanceToHoop(p.x, p.z), s.streak);
    if (shooting || p.mode === Mode.Ready) {
      set(u, "uPerfect", perfectTicks(scale) / AUTO_RELEASE_TICK);
      set(u, "uGood", goodTicks(scale) / AUTO_RELEASE_TICK);
    }
    let fill = 0;
    if (shooting) fill = Math.min(1, Math.max(0, p.t - 1 + alpha) / AUTO_RELEASE_TICK);
    else if (following) fill = (IDEAL_TICK + s.last.error) / AUTO_RELEASE_TICK;
    if (shooting || following || p.mode === Mode.Ready) set(u, "uFill", fill);

    const colour = u["uFillColour"]?.value as Color;
    const grade = following ? s.last.grade : Grade.None;
    tint(colour, grade, fill, IDEAL_TICK / AUTO_RELEASE_TICK, perfectTicks(scale) / AUTO_RELEASE_TICK, goodTicks(scale) / AUTO_RELEASE_TICK);

    // Stay after the release long enough to read, then clear the view of the hoop.
    const heldFor = following ? p.t - (IDEAL_TICK + s.last.error) : 0;
    const target = shooting || p.mode === Mode.Ready ? 1 : following && heldFor < 66 ? 1 : 0;
    this.alpha += (target - this.alpha) * (1 - Math.exp(-14 * dt));
    this.flash *= Math.exp(-9 * dt);
    set(u, "uAlpha", this.alpha);
    set(u, "uFlash", this.flash);
    this.mesh.visible = this.alpha > 0.01;

    this.mesh.position.copy(anchor).addScaledVector(cameraRight, 0.5);
    this.mesh.quaternion.copy(facing);
  }

  /**
   * For a match, where the caller works the numbers out. `fill`, `ideal`, `perfect` and `good` are
   * shares of the whole arc; `on` fades it in or out; `size` scales it for a camera further away.
   */
  show(
    fill: number,
    ideal: number,
    perfect: number,
    good: number,
    on: boolean,
    grade: number,
    dt: number,
    anchor: Vector3,
    cameraRight: Vector3,
    facing: Mesh["quaternion"],
    size: number,
    /** 1 puts it on the shooter's right as the camera sees them, -1 mirrors it onto the left. */
    side = 1,
  ): void {
    const u = this.mesh.material.uniforms;
    if (on) {
      set(u, "uFill", fill);
      set(u, "uIdeal", ideal);
      set(u, "uPerfect", perfect);
      set(u, "uGood", good);
      tint(u["uFillColour"]?.value as Color, grade, fill, ideal, perfect, good);
    }
    this.alpha += ((on ? 1 : 0) - this.alpha) * (1 - Math.exp(-14 * dt));
    this.flash *= Math.exp(-9 * dt);
    set(u, "uAlpha", this.alpha);
    set(u, "uFlash", this.flash);
    this.mesh.visible = this.alpha > 0.01;
    this.mesh.scale.set(size * side, size, size);
    this.mesh.position.copy(anchor).addScaledVector(cameraRight, meterReach(size) * side);
    this.mesh.quaternion.copy(facing);
  }
}

function set(u: ShaderMaterial["uniforms"], name: string, value: number): void {
  const slot = u[name];
  if (slot) slot.value = value;
}
