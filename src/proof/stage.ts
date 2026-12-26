// The proof scene: six motion-captured athletes on the street court. It answers two questions
// on a real phone: does it hold the frame rate, and does it look right. If the street court
// has not downloaded, the plain painted half court and its test crowd stand in.
import { ACESFilmicToneMapping, PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "three";
import { level1 } from "../levels/level1";
import { streetMatch } from "../levels/streetMatch";
import { DEFAULT_CLUBS, TEAMS } from "../levels/teams";
import type { Athlete, AthleteModel } from "../render/athlete";
import { PLAIN } from "../render/people";
import { buildCourt } from "../render/court";
import { Crowd } from "../render/crowd";
import { buildEnvironment } from "../render/environment";
import { Hoop } from "../render/hoop";
import { type StreetModel, StreetPlace } from "../render/street";
import { disposeScene, readGpu } from "../render/view";
import { RIM_HEIGHT } from "../sim/constants";
import { HOOP_Z } from "../sim/match/court";
import { type BallSlot, BallSet } from "./ballSet";
import { LapRoutine, type Routine, ShotRoutine } from "./routines";

export interface StageHandlers {
  onContextLost(): void;
  onContextRestored(): void;
}

export interface StageOptions {
  camera: number;
  athletes: number;
  /** Seats filled, or null for a full house. */
  crowd: number | null;
  /** Fixes the close cameras' orbit, for looking at one pose from one side. Null leaves each to turn slowly. */
  orbit: { angle: number | null; distance: number | null; height: number | null };
}

// Shooter, runner, dribbler, then the same again in the other kit.
const CAST: { side: 0 | 1; height: number }[] = [
  { side: 0, height: 1 },
  { side: 1, height: 0.98 },
  { side: 0, height: 0.97 },
  { side: 1, height: 1.02 },
  { side: 0, height: 1.03 },
  { side: 1, height: 0.99 },
];
const fromRing = (p: Vector3): number => Math.hypot(p.x, p.y - RIM_HEIGHT, p.z);
/** Nearer the camera than this, an athlete is drawn with its close mesh. */
const CLOSE_MESH_WITHIN = 9;

const RUN_LAP = { cx: 0, cz: 7.2, radius: 6.3 };
// Inside the runners, going the other way. A wide circle: the walk was captured in a straight
// line, and the tighter the bend the more a planted foot slides.
const DRIBBLE_LAP = { cx: 0, cz: 7.2, radius: 4.8 };
/** The run was captured flat out. Laps of a half court are run a little slower. */
const RUN_RATE = 0.9;

interface Shot {
  name: string;
  fov: number;
  from: [number, number, number];
  at: [number, number, number];
  /** Which athlete a close camera circles, or -1 for a fixed camera. */
  follow: number;
}

const SHOTS: Shot[] = [
  { name: "Behind", fov: 58, from: [0, 6.2, 19.6], at: [0, 1.7, 4], follow: -1 },
  { name: "Corner", fov: 58, from: [-8.6, 5.2, 16.5], at: [1.2, 0.9, 3.6], follow: -1 },
  { name: "Side", fov: 58, from: [-8.9, 2.5, 2.4], at: [3.5, 1.1, 6.6], follow: -1 },
  { name: "Shooter", fov: 40, from: [0, 0, 0], at: [0, 0, 0], follow: 0 },
  { name: "Runner", fov: 40, from: [0, 0, 0], at: [0, 0, 0], follow: 1 },
  { name: "Dribbler", fov: 40, from: [0, 0, 0], at: [0, 0, 0], follow: 2 },
];
const CLOSE_DISTANCE = 5.6;
const CLOSE_HEIGHT = 1.5;
const CLOSE_LOOK_AT = 1.12;
const CLOSE_TURN = 0.22;

const hips = new Vector3();
const lookAt = new Vector3();

export class Stage {
  readonly cameraNames = SHOTS.map((s) => s.name);
  readonly stats = { calls: 0, triangles: 0, width: 0, height: 0 };
  readonly gpu: string;
  readonly crowdCapacity: number;
  /** Ball physics steps run so far. */
  steps = 0;

  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(58, 1, 0.1, 160);
  private readonly hoop: Hoop;
  /** The test crowd sits in stands the street court has no room for. */
  private readonly crowd: Crowd | null;
  private readonly balls: BallSet;
  private readonly athletes: Athlete[] = [];
  private readonly routines: Routine[] = [];
  private readonly onLost: (e: Event) => void;
  private readonly onRestored: () => void;
  private contextLost = false;
  private shot: Shot;
  private active: number;
  private turned = 0.6;

  constructor(
    private readonly host: HTMLElement,
    model: AthleteModel,
    pixelRatio: number,
    handlers: StageHandlers,
    private readonly options: StageOptions,
    court: StreetModel | null = null,
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "stage";
    this.onLost = (e) => {
      e.preventDefault();
      this.contextLost = true;
      handlers.onContextLost();
    };
    this.onRestored = () => handlers.onContextRestored();
    this.canvas.addEventListener("webglcontextlost", this.onLost);
    this.canvas.addEventListener("webglcontextrestored", this.onRestored);
    host.prepend(this.canvas);

    try {
      this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: "high-performance", stencil: false });
    } catch (err) {
      this.canvas.remove();
      throw err;
    }
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.toneMapping = ACESFilmicToneMapping;
    // The street court's light was baked from the match's sun, so the athletes stand under that one too.
    const level = court ? streetMatch : level1;
    this.renderer.toneMappingExposure = level.light.exposure;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.gpu = readGpu(this.renderer);

    buildEnvironment(this.scene, level);
    const anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    if (court) {
      // This scene has its one basket at the origin. The court's own middle is its centre spot.
      const { group } = new StreetPlace(level, anisotropy, court);
      group.position.z = HOOP_Z;
      this.scene.add(group);
    } else {
      this.scene.add(buildCourt(level.court, anisotropy));
    }
    this.hoop = new Hoop(level.court);
    this.crowd = court ? null : new Crowd();
    this.crowdCapacity = this.crowd?.capacity ?? 0;
    this.balls = new BallSet(4);
    this.scene.add(this.hoop.group, this.balls.mesh);
    if (this.crowd) this.scene.add(this.crowd.group);

    for (const member of CAST) {
      const club = DEFAULT_CLUBS[member.side];
      const athlete = model.spawn();
      athlete.wear(model.shirt({ club, kit: TEAMS[club].kits[0], who: PLAIN }));
      athlete.root.scale.setScalar(member.height);
      this.athletes.push(athlete);
      this.scene.add(athlete.root);
    }
    const hooks = {
      rim: (strength: number, x: number, z: number) => this.hoop.hit(strength, x, z),
      score: () => this.crowd?.cheer(),
      step: () => {
        this.steps++;
      },
    };
    const [a0, a1, a2, a3, a4, a5] = this.athletes as [Athlete, Athlete, Athlete, Athlete, Athlete, Athlete];
    const [b0, b1, b2, b3] = this.balls.slots as [BallSlot, BallSlot, BallSlot, BallSlot];
    const halfLap = Math.PI * RUN_LAP.radius;
    this.routines.push(
      new ShotRoutine(a0, b0, -0.9, 4.9, 0, hooks),
      new LapRoutine(a1, null, { ...RUN_LAP, turn: 1 }, "run", 0, RUN_RATE),
      new LapRoutine(a2, b1, { ...DRIBBLE_LAP, turn: -1 }, "dribble_run", 0.2 * DRIBBLE_LAP.radius, 1),
      new ShotRoutine(a3, b2, 1.8, 4.7, 2, hooks),
      new LapRoutine(a4, null, { ...RUN_LAP, turn: 1 }, "run", halfLap, RUN_RATE),
      new LapRoutine(a5, b3, { ...DRIBBLE_LAP, turn: -1 }, "dribble_run", (0.2 + Math.PI) * DRIBBLE_LAP.radius, 1),
    );

    this.shot = SHOTS[options.camera] ?? SHOTS[0]!;
    this.active = this.athletes.length;
    this.setAthletes(options.athletes);
    this.setCrowd(options.crowd ?? this.crowdCapacity);
    this.setCamera(options.camera);
    this.resize();
  }

  setCamera(index: number): void {
    this.shot = SHOTS[index] ?? SHOTS[0]!;
    this.camera.fov = this.shot.fov;
    this.camera.updateProjectionMatrix();
  }

  /** Shows the first `n` of the cast. The rest stop costing anything. */
  setAthletes(n: number): void {
    this.active = Math.max(0, Math.min(this.athletes.length, n));
    this.athletes.forEach((a, i) => {
      a.root.visible = i < this.active;
      const slot = this.routines[i]?.slot;
      if (slot && i >= this.active) slot.shown = false;
    });
  }

  setCrowd(n: number): void {
    this.crowd?.setCount(n);
  }

  update(dt: number): void {
    for (let i = 0; i < this.active; i++) this.routines[i]!.update(dt);
    let near = (this.balls.slots[0] as BallSlot).at;
    for (const { at } of this.balls.slots) if (fromRing(at) < fromRing(near)) near = at;
    this.hoop.update(dt, near.x, near.y, near.z);
    this.crowd?.update(dt);
    this.balls.sync();
    this.turned += dt * CLOSE_TURN;
    this.aim();
    for (let i = 0; i < this.active; i++) {
      const a = this.athletes[i]!;
      a.detail(a.hips(hips).distanceToSquared(this.camera.position) < CLOSE_MESH_WITHIN * CLOSE_MESH_WITHIN);
    }
  }

  private aim(): void {
    const s = this.shot;
    const cam = this.camera;
    const target = s.follow < this.active ? this.athletes[s.follow] : undefined;
    if (!target) {
      // A close camera with nobody to follow falls back to the wide view.
      const wide = s.follow < 0 ? s : SHOTS[0]!;
      cam.position.set(wide.from[0], wide.from[1], wide.from[2]);
      cam.lookAt(lookAt.set(wide.at[0], wide.at[1], wide.at[2]));
      return;
    }
    const o = this.options.orbit;
    const angle = o.angle ?? this.turned;
    const distance = o.distance ?? CLOSE_DISTANCE;
    // Follow across the floor but not up and down, so a jump reads as a jump.
    target.hips(hips);
    cam.position.set(hips.x + Math.sin(angle) * distance, o.height ?? CLOSE_HEIGHT, hips.z + Math.cos(angle) * distance);
    cam.lookAt(lookAt.set(hips.x, CLOSE_LOOK_AT, hips.z));
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
    const info = this.renderer.info.render;
    this.stats.calls = info.calls;
    this.stats.triangles = info.triangles;
  }

  resize(): void {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const ratio = this.renderer.getPixelRatio();
    this.stats.width = Math.round(w * ratio);
    this.stats.height = Math.round(h * ratio);
  }

  setPixelRatio(ratio: number): void {
    this.renderer.setPixelRatio(ratio);
    this.resize();
  }

  /** Debug only: forces a context loss so the rebuild path can be tested. */
  simulateContextLoss(): void {
    const ext = this.renderer.getContext().getExtension("WEBGL_lose_context");
    if (!ext) return;
    ext.loseContext();
    window.setTimeout(() => ext.restoreContext(), 1000);
  }

  dispose(): void {
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onRestored);
    for (const a of this.athletes) a.dispose();
    if (this.contextLost) {
      // GPU objects died with the old context. Dropping the canvas lets the rest go.
      this.canvas.remove();
      return;
    }
    disposeScene(this.scene);
    this.renderer.dispose();
    this.canvas.remove();
  }
}
