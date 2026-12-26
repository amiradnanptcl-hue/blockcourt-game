// What is drawn on the floor and in the air to help the person read a match. Under the player they
// are steering, a ring that turns and has an arrow where their thumb points, and over that player's
// head a jewel. With the ball: a ring under whoever a pass would go to, and the way to them. Without
// it: a ring under whichever of the other side has it. They belong to the match, not to how the
// players happen to be drawn.
import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, ShaderMaterial, type Vector3 } from "three";
import type { Glow } from "../levels/teams";
import { finishes, timing } from "../sim/finish";
import { pickReceiver, placed } from "../sim/match/read";
import { Act, type Athlete as Player, BallMode, MatchPhase, type MatchState } from "../sim/match/state";
import { smoothstep } from "../sim/math";

// The colours of the pages (src/style.css), until the two teams' own are known.
const GOLD = new Color("#ffe04a");
const PINK = new Color("#ff2a86");
const CREAM = new Color("#fff6d0");
const DEEP = new Color("#12063a");
/** A pass to this team-mate has a clear way through, or it has not. */
const OPEN = new Color("#8dfc7c");
const OPEN_2 = new Color("#22c55e");
const SHUT = new Color("#ffd23f");
const SHUT_2 = new Color("#ff7a1c");

/** Who a pass would go to right now, or -1, and whether the way to them is clear. */
export interface Aim {
  slot: number;
  open: boolean;
}

/** Whatever draws the players says where the tops of their heads are. */
export interface Heads {
  head(slot: number): Vector3;
}

/** How much of the pointer to show. At the ring it would be in front of the only thing worth seeing. */
function pointing(p: Player, alpha: number): number {
  if (p.act !== Act.Shoot || !finishes(p.kind)) return 1;
  const clock = timing(p.kind);
  const t = p.t - 1 + alpha;
  return 1 - smoothstep(clock.takeoff - 30, clock.takeoff, t) * (1 - smoothstep(clock.land - 10, clock.end, t));
}

/** The middle of a ring's band, in metres from the feet, and how much further out anything of it reaches. */
const BAND = 0.52;
const EDGE = 0.2;
/** Half the width of the square a ring is drawn on. */
const REACH = 1.34;

const FLOOR = /* glsl */ `
varying vec2 vP;
varying vec2 vEye;
void main() {
  vP = position.xy;
  // Which way along the floor whoever is looking is, so that a ring is lit from the top of the picture down.
  vEye = normalize((inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xy);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const RING = /* glsl */ `
precision highp float;
varying vec2 vP;
varying vec2 vEye;
uniform vec3 uTop, uFoot, uDark;
uniform float uTurn, uBand, uDashes, uAlpha;
uniform vec2 uWay;

void main() {
  float r = length(vP);
  float aa = fwidth(r);
  vec2 d = vP / max(r, 1e-4);
  vec3 lit = mix(uTop, uFoot, smoothstep(-0.75, 0.85, dot(d, vEye)));

  // A dark bed first, so that it is seen on the wood, on the paint and on the apron alike.
  float bed = 1.0 - smoothstep(0.0, 0.1, abs(r - ${BAND.toFixed(3)} - 0.045 * uDashes) - uBand - 0.05 * uDashes);
  vec4 col = vec4(uDark, 0.58 * bed);

  // Light on the floor, inside the ring and out.
  float off = r - ${BAND.toFixed(3)};
  float glow = exp(-off * off * (off < 0.0 ? 26.0 : 60.0));
  col = mix(col, vec4(lit, max(col.a, 0.5)), 0.42 * glow);

  float band = 1.0 - smoothstep(uBand - aa, uBand + aa, abs(off));
  // Three arcs that go round it.
  float turn = atan(vP.y, vP.x) * 3.0 - uTurn;
  float arc = smoothstep(-0.12, 0.12, sin(turn) - 0.05) * (1.0 - smoothstep(0.022 - aa, 0.022 + aa, abs(off - 0.115))) * uDashes;
  float on = max(band, arc);
  col = mix(col, vec4(lit, 1.0), on);
  // A bright line along the inside of the band, as on the edge of every slab.
  float rim = 1.0 - smoothstep(0.009, 0.009 + aa, abs(off + uBand - 0.012));
  col.rgb = mix(col.rgb, vec3(1.0), 0.6 * rim * band);

  // The arrow: where the thumb points.
  float push = length(uWay);
  if (push > 0.05) {
    vec2 w = uWay / push;
    vec2 p = vec2(dot(vP, w), dot(vP, vec2(-w.y, w.x)));
    float side = abs(p.y);
    float head = max(p.x - 1.2 + side * 1.75, 0.78 - p.x + side * 0.5);
    float at = fwidth(head);
    col = mix(col, vec4(uDark, 0.6), (1.0 - smoothstep(0.03, 0.03 + at, head)) * push);
    col = mix(col, vec4(mix(lit, vec3(1.0), 0.25), 1.0), (1.0 - smoothstep(-at, at, head)) * push);
  }
  if (col.a * uAlpha < 0.004) discard;
  gl_FragColor = vec4(col.rgb, col.a * uAlpha);
  #include <colorspace_fragment>
}`;

/** The way along the floor: arrowheads that run from one ring to the other. */
const WAY = /* glsl */ `
precision highp float;
varying vec2 vP;
uniform vec3 uTop, uFoot, uDark;
uniform float uTurn, uLong;
void main() {
  float x = (vP.x + 0.5) * uLong;
  float y = abs(vP.y) * 2.0;
  float n = (x + 0.17 * y) / 0.5 - uTurn;
  float d = abs(fract(n) - 0.5);
  float aa = fwidth(n);
  float ends = smoothstep(0.0, 0.7, x) * (1.0 - smoothstep(uLong - 0.35, uLong, x));
  float body = 1.0 - smoothstep(0.8, 1.0, y);
  float bed = (1.0 - smoothstep(0.27 - aa, 0.27 + aa, d)) * body;
  float mark = (1.0 - smoothstep(0.17 - aa, 0.17 + aa, d)) * (1.0 - smoothstep(0.62, 0.8, y));
  vec4 col = mix(vec4(uDark, 0.4 * bed), vec4(mix(uFoot, uTop, x / uLong), 0.95), mark);
  if (col.a * ends < 0.004) discard;
  gl_FragColor = vec4(col.rgb, col.a * ends);
  #include <colorspace_fragment>
}`;

type Mark = Mesh<PlaneGeometry, ShaderMaterial>;

function onFloor(shape: PlaneGeometry, fragmentShader: string, uniforms: ShaderMaterial["uniforms"]): Mark {
  const mark: Mark = new Mesh(
    shape,
    new ShaderMaterial({ vertexShader: FLOOR, fragmentShader, uniforms: { uTop: { value: new Color() }, uFoot: { value: new Color() }, uDark: { value: DEEP }, uTurn: { value: 0 }, ...uniforms }, transparent: true, depthWrite: false }),
  );
  mark.rotation.x = -Math.PI / 2;
  mark.renderOrder = 1;
  return mark;
}

const ringOf = (band: number, dashes: number): Mark =>
  onFloor(new PlaneGeometry(2 * REACH, 2 * REACH), RING, { uBand: { value: band }, uDashes: { value: dashes }, uAlpha: { value: 1 }, uWay: { value: { x: 0, y: 0 } } });

function paint(mark: Mark, top: Color, foot: Color): void {
  (mark.material.uniforms["uTop"]?.value as Color).copy(top);
  (mark.material.uniforms["uFoot"]?.value as Color).copy(foot);
}

function set(mark: Mark, name: string, value: number): void {
  const slot = mark.material.uniforms[name];
  if (slot) slot.value = value;
}

const SIDES = 6;

/** The colours of a cut stone, corner by corner: pale on its crown, then from its face to its point. Every other facet is in a little shade. */
function gild(stone: BufferAttribute, pale: Color, face: Color, point: Color): void {
  const c = new Color();
  let n = 0;
  const corner = (colour: Color, light: number): void => {
    c.copy(colour).multiplyScalar(light);
    stone.setXYZ(n++, c.r, c.g, c.b);
  };
  for (let i = 0; i < SIDES; i++) {
    const light = i % 2 ? 1 : 0.76;
    corner(pale, 1);
    corner(i % 2 ? pale : face, 1);
    corner(i % 2 ? pale : face, 1);
    corner(face, light);
    corner(face, light);
    corner(point, light);
  }
  stone.needsUpdate = true;
}

/** A cut stone, point down: a flat crown over six long facets, each lit as if by its own lamp. */
function jewel(): Group {
  const WIDE = 0.15;
  const at: number[] = [];
  for (let i = 0; i < SIDES; i++) {
    const a = (i / SIDES) * 2 * Math.PI;
    const b = ((i + 1) / SIDES) * 2 * Math.PI;
    const [ax, az, bx, bz] = [Math.cos(a) * WIDE, Math.sin(a) * WIDE, Math.cos(b) * WIDE, Math.sin(b) * WIDE];
    at.push(0, 0.1, 0, bx, 0, bz, ax, 0, az, ax, 0, az, bx, 0, bz, 0, -0.3, 0);
  }
  const shape = new BufferGeometry();
  shape.setAttribute("position", new BufferAttribute(new Float32Array(at), 3));
  const inks = new BufferAttribute(new Float32Array(at.length), 3);
  gild(inks, CREAM, GOLD, PINK);
  shape.setAttribute("color", inks);
  const stone = new Mesh(shape, new MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  // Its dark edge: the same stone a little larger, seen from the inside.
  const edge = new Mesh(shape, new MeshBasicMaterial({ color: DEEP, side: BackSide, toneMapped: false }));
  edge.scale.set(1.36, 1.2, 1.36);
  edge.position.y = 0.012;
  const all = new Group();
  all.add(edge, stone);
  return all;
}

/** A shaft of light over a ring on the floor: somewhere to run to. Brightest at the foot, and nothing at the top. */
const SHAFT = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying float vFace;
uniform vec3 uTop, uFoot;
void main() {
  float up = 1.0 - vUv.y;
  float edge = smoothstep(0.0, 0.55, vFace);
  gl_FragColor = vec4(mix(uTop, uFoot, up) * up * up * edge * 0.85, 1.0);
  #include <colorspace_fragment>
}`;
const SHAFT_AT = /* glsl */ `
varying vec2 vUv;
varying float vFace;
void main() {
  vUv = uv;
  vec4 at = modelViewMatrix * vec4(position, 1.0);
  vFace = abs(dot(normalize(normalMatrix * normal), normalize(at.xyz)));
  gl_Position = projectionMatrix * at;
}`;

function shaft(): Group {
  const TALL = 2.5;
  const shape = new CylinderGeometry(BAND, BAND, TALL, 36, 1, true);
  shape.translate(0, TALL / 2, 0);
  const beam = new Mesh(
    shape,
    new ShaderMaterial({ vertexShader: SHAFT_AT, fragmentShader: SHAFT, uniforms: { uTop: { value: CREAM }, uFoot: { value: GOLD } }, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending }),
  );
  beam.renderOrder = 2;
  const foot = ringOf(0.07, 0);
  paint(foot, CREAM, GOLD);
  foot.position.y = 0.013;
  const all = new Group();
  all.add(foot, beam);
  all.visible = false;
  return all;
}

/** Seconds a light takes to close in on a new place and shoot up there, and how much wider than itself it begins. */
const LANDS = 0.24;
const WIDER = 1.1;

export class Markers {
  readonly group = new Group();
  /** Somewhere to run to, in the Demo. */
  readonly light = shaft();
  /** When it came to where it is. Not known until it is next drawn. */
  private lit = Number.NaN;
  /** Whether to show who a pass would go to. */
  passes = true;
  readonly to: Aim = { slot: -1, open: true };
  /** Under the player the person steers, and over their head. */
  readonly ring: Mark;
  readonly pointer = jewel();
  /** Under whoever a pass would go to, or else under whichever of the other side has the ball. */
  readonly aim: Mark;
  /** Along the floor to whoever a pass would go to. */
  readonly way: Mark;
  /** What `aim` is painted for: 1 for open, 2 for shut, 3 for the other side. */
  private painted = 0;
  /** The other side's light. */
  private readonly theirs = { top: new Color("#7af6e6"), foot: new Color("#23a4ea") };
  private pushX = 0;
  private pushZ = 0;

  /** `count` is how many players are on the floor. */
  constructor(count: number) {
    // With ten on the floor the person's own player has to be found at a glance. With two it is not hard.
    const solo = count <= 2;
    this.ring = ringOf(solo ? 0.04 : 0.06, 1);
    paint(this.ring, GOLD, PINK);
    this.pointer.visible = false;
    this.aim = ringOf(0.04, 1);
    this.aim.visible = false;
    this.way = onFloor(new PlaneGeometry(1, 1), WAY, { uLong: { value: 1 } });
    this.way.scale.y = 0.34;
    this.way.visible = false;
    this.group.add(this.ring, this.pointer, this.aim, this.way, this.light);
  }

  /** In whose lights the marks under the two sides are drawn. */
  dress(mine: Glow, theirs: Glow): void {
    const [top, foot] = [new Color(mine.top), new Color(mine.foot)];
    paint(this.ring, top, foot);
    const stone = (this.pointer.children[1] as Mesh).geometry.getAttribute("color") as BufferAttribute;
    gild(stone, new Color(mine.rim), top, foot);
    this.theirs.top.set(theirs.top);
    this.theirs.foot.set(theirs.foot);
    this.painted = 0;
  }

  /** Puts the light to run to at (x, z), or takes it away when x is not a number. */
  shine(x: number, z: number): void {
    const { light } = this;
    const { position } = light;
    const there = !Number.isNaN(x);
    if (there && (!light.visible || position.x !== x || position.z !== z)) {
      position.set(x, 0, z);
      this.lit = Number.NaN;
    }
    light.visible = there;
  }

  /**
   * `team` is the person's own. `aimX` and `aimZ` are where their stick points, which decides
   * who a pass would go to. Call it after the players have been posed.
   */
  update(s: MatchState, alpha: number, team: number, heads: Heads, aimX: number, aimZ: number): void {
    // Nobody is steering when the computer plays both teams, or once it is over.
    const mine = s.phase === MatchPhase.Over ? -1 : (s.control[team] ?? -1);
    const me = s.players[mine];
    const time = (s.tick + alpha) / 120;
    const held = s.phase === MatchPhase.Live && s.ballMode === BallMode.Held;
    if (this.light.visible) {
      if (Number.isNaN(this.lit)) this.lit = time;
      const left = 1 - Math.min(1, Math.max(0, time - this.lit) / LANDS);
      const wide = 1 + WIDER * left * left;
      // Never quite flat: a shape with no height has no sides for the light to fall on.
      this.light.scale.set(wide, Math.max(0.05, 1 - left * left) * (1 + 0.12 * Math.sin(time * 5.5)), wide);
    }
    this.ring.visible = me !== undefined;
    this.pointer.visible = me !== undefined && s.size > 1;
    let x = 0;
    let z = 0;
    if (me) {
      x = me.px + (me.x - me.px) * alpha;
      z = me.pz + (me.z - me.pz) * alpha;
      this.ring.position.set(x, 0.012, z);
      set(this.ring, "uTurn", (time * 3.4) % (2 * Math.PI));
      // The arrow swings round to the thumb and is not simply there. The floor's own y runs up the court.
      this.pushX += (aimX - this.pushX) * 0.3;
      this.pushZ += (aimZ - this.pushZ) * 0.3;
      const way = this.ring.material.uniforms["uWay"]?.value as { x: number; y: number };
      const most = Math.max(1, Math.hypot(this.pushX, this.pushZ));
      way.x = this.pushX / most;
      way.y = -this.pushZ / most;
      const top = heads.head(mine);
      const size = pointing(me, alpha);
      this.pointer.position.set(top.x, top.y + 0.4 + 0.035 * Math.sin(time * 5), top.z);
      this.pointer.rotation.y = time * 1.5;
      this.pointer.scale.setScalar(Math.max(size, 0.01));
      if (size < 0.02) this.pointer.visible = false;
    }
    let to = -1;
    if (me && this.passes && s.size > 1 && held && s.holder === mine) to = pickReceiver(s, mine, aimX, aimZ);
    this.to.slot = to;
    const mate = s.players[to];
    // In defence the one to watch is whoever has the ball.
    const them = me && !mate && s.size > 1 && held && s.offence !== team ? s.players[s.holder] : undefined;
    const on = mate ?? them;
    this.aim.visible = on !== undefined;
    this.way.visible = false;
    if (!on) return;
    const ox = on.px + (on.x - on.px) * alpha;
    const oz = on.pz + (on.z - on.pz) * alpha;
    this.aim.position.set(ox, 0.011, oz);
    set(this.aim, "uTurn", (time * (mate ? -4.6 : 2.2)) % (2 * Math.PI));
    if (mate) this.to.open = placed(s, mine, to) > 0;
    const look = !mate ? 3 : this.to.open ? 1 : 2;
    if (look !== this.painted) {
      this.painted = look;
      paint(this.aim, look === 3 ? this.theirs.top : look === 1 ? OPEN : SHUT, look === 3 ? this.theirs.foot : look === 1 ? OPEN_2 : SHUT_2);
      if (look !== 3) paint(this.way, look === 1 ? OPEN : SHUT, look === 1 ? OPEN_2 : SHUT_2);
    }
    const apart = Math.hypot(ox - x, oz - z);
    const long = apart - 2 * (BAND + EDGE);
    if (!mate || long < 0.6) return;
    this.way.visible = true;
    this.way.position.set((x + ox) / 2, 0.01, (z + oz) / 2);
    this.way.rotation.z = Math.atan2(z - oz, ox - x);
    this.way.scale.x = long;
    set(this.way, "uLong", long);
    set(this.way, "uTurn", (time * 3.2) % 1);
  }
}
