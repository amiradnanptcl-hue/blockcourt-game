import {
  ACESFilmicToneMapping,
  type BufferGeometry,
  Group,
  type Material,
  Mesh,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  Texture,
  Vector3,
  WebGLRenderer,
} from "three";
import type { Look } from "../goals/looks";
import type { LevelConfig } from "../levels/types";
import { EventType, type SimEvent } from "../sim/events";
import { RIM_HEIGHT } from "../sim/constants";
import { HOOP_Z } from "../sim/match/court";
import { Grade } from "../sim/shot";
import { type GameState, Mode } from "../sim/state";
import type { AthleteModel } from "./athlete";
import { buildEnvironment } from "./environment";
import { Balls } from "./balls";
import { CameraRig } from "./cameraRig";
import { Cast } from "./cast";
import { DrillStory } from "./drillStory";
import { Effects } from "./effects";
import { Hoop } from "./hoop";
import { Meter } from "./meter";
import type { Lineups } from "./people";
import { Shooter } from "./shooter";
import { type StreetModel, StreetPlace } from "./street";
import { warm } from "./warm";

export interface ViewHandlers {
  onContextLost(): void;
  onContextRestored(): void;
}

export interface FrameStats {
  calls: number;
  triangles: number;
  width: number;
  height: number;
}

/** The board faces away from a sun that stands to the side, so its face carries a little light of its own. */
const BOARD_GLOW = 0.3;
/** The meter stands this far to the shooter's right, in metres: clear of the arm and of the dribble. */
const METER_OUT = 0.34;

const right = new Vector3();
const meterAt = new Vector3();
const ballAt = new Vector3();
const flying = new Vector3();

/**
 * The shooting drill. It owns the canvas, renderer and scene. Holds no game state, so after a lost
 * WebGL context it can be thrown away and rebuilt from the level and the sim.
 *
 * The drill's own world has its basket at the origin. It is drawn at the far end of the court that
 * matches are played on, so that both can use the same court and the same athlete.
 */
export class View {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: WebGLRenderer;
  readonly gpu: string;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(58, 1, 0.1, 460);
  private readonly rig: CameraRig;
  private readonly hoop: Hoop;
  /** The drill's own world, moved to the far end of the court. */
  private readonly half = new Group();
  /** The floor and what stands round it, plainer until its pictures have come. */
  private readonly place: StreetPlace;
  /** The shooter: the athlete, and plain capsules until that has downloaded. */
  private readonly story: DrillStory;
  private cast: Cast | null = null;
  private readonly shooter = new Shooter();
  private readonly balls: Balls;
  private readonly meter = new Meter();
  private readonly effects = new Effects(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  private readonly onLost: (e: Event) => void;
  private readonly onRestored: () => void;
  private contextLost = false;
  readonly stats: FrameStats = { calls: 0, triangles: 0, width: 0, height: 0 };

  constructor(
    private readonly host: HTMLElement,
    level: LevelConfig,
    pixelRatio: number,
    handlers: ViewHandlers,
    /** The shooter is the first of the first side. */
    private readonly sides: Lineups,
    court: StreetModel | null = null,
    athletes: AthleteModel | null = null,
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
      this.renderer = new WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        powerPreference: "high-performance",
        stencil: false,
      });
    } catch (err) {
      this.canvas.remove();
      throw err;
    }
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = level.light.exposure;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.gpu = readGpu(this.renderer);

    const aniso = this.renderer.capabilities.getMaxAnisotropy();
    const sun = buildEnvironment(this.scene, level);
    // The sky is a thing in the scene.
    if (this.scene.background instanceof Texture) this.scene.background.dispose();
    this.scene.background = null;
    sun.position.z -= HOOP_Z;
    sun.target.position.z -= HOOP_Z;
    this.half.position.z = -HOOP_Z;
    this.scene.add(this.half);
    this.place = new StreetPlace(level, aniso, court);
    this.scene.add(this.place.group);
    this.hoop = new Hoop(level.court, BOARD_GLOW);
    this.balls = new Balls();
    this.half.add(this.hoop.group, this.shooter.group, this.balls.group, this.meter.mesh);
    this.scene.add(this.effects.group);
    this.story = new DrillStory(level.rules);
    if (athletes) this.enter(athletes);
    this.rig = new CameraRig(this.camera);
    this.resize();
    this.warmUp();
  }

  /** The balls look like this from now on, and leave its trail. */
  wear(look: Look): void {
    this.balls.wear(look.paint);
    this.effects.wear(look.trail ?? null);
  }

  /** Dresses the street in its pictures, once they have downloaded. */
  useCourt(court: StreetModel): void {
    if (this.contextLost) return;
    this.place.use(court);
    this.warmUp();
  }

  /** Puts the athlete in place of the capsules, once it has downloaded. */
  useAthletes(model: AthleteModel): void {
    if (this.contextLost || this.cast) return;
    this.enter(model);
    this.warmUp();
  }

  private enter(model: AthleteModel): void {
    this.cast = new Cast(model, this.sides);
    // The cast is told of a match, which has somebody to play against. Here there is nobody.
    this.cast.athlete(1).root.visible = false;
    this.scene.add(this.cast.group);
    this.shooter.group.visible = false;
  }

  /** The shooter's dribble met the floor in the frame just drawn. */
  get bounced(): boolean {
    return this.cast !== null && this.story.bounced;
  }

  /** Gets everything ready now, so nothing stalls the first time it appears. */
  private warmUp(): void {
    warm(this.renderer, this.scene, this.camera, this.place.textures());
  }

  resize(): void {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.rig.resize(w / h);
    this.stats.width = this.canvas.width;
    this.stats.height = this.canvas.height;
  }

  setPixelRatio(ratio: number): void {
    this.renderer.setPixelRatio(ratio);
    this.resize();
  }

  /** A new run: forget the last one's effects and cut to the first spot. */
  reset(): void {
    this.effects.clear();
    this.rig.cut();
  }

  onEvent(e: SimEvent, s: GameState): void {
    if (e.type === EventType.Release) {
      this.meter.released(e.strength);
      if (e.strength === Grade.Perfect) this.rig.beat();
    } else if (e.type === EventType.Rim) this.hoop.hit(e.strength, e.x, e.z);
    this.effects.onEvent(this.story.retell(e, s), this.story.match);
  }

  /** Draws the state `alpha` of the way from the last step to the current one. `dt` is in seconds. */
  render(s: GameState, alpha: number, dt: number): void {
    const { story } = this;
    story.follow(s, alpha);
    if (story.cut) {
      this.rig.cut();
      this.cast?.reset();
      this.effects.clear();
    }
    const at = story.match.players[0];
    const x = at?.x ?? 0;
    const z = (at?.z ?? 0) + HOOP_Z;
    this.rig.update(x, z, s.player.mode === Mode.Follow, dt);
    this.camera.position.z -= HOOP_Z;
    this.camera.updateMatrixWorld();
    // From here on, places on the court are the match's, and whatever is in `half` counts from the basket.
    let held = true;
    if (this.cast) {
      ballAt.set(story.ball.x, story.ball.y, story.ball.z);
      this.cast.update(story.match, alpha, dt, ballAt, this.camera.position);
      held = story.inHand;
    } else {
      this.shooter.update(s, alpha, dt);
      ballAt.copy(this.shooter.ball);
      held = this.shooter.ballVisible;
    }
    const shot = s.balls[s.current];
    if (held || !shot) flying.copy(ballAt);
    else flying.set(shot.px + (shot.x - shot.px) * alpha, shot.py + (shot.y - shot.py) * alpha, shot.pz + (shot.z - shot.pz) * alpha - HOOP_Z);
    ballAt.z += HOOP_Z;
    // The last ball may still be on its way through the net when the next is in hand.
    let near = shot;
    for (const b of s.balls) if (b.live && Math.hypot(b.x, b.y - RIM_HEIGHT, b.z) < 0.7) near = b;
    if (near) this.hoop.update(dt, near.x, near.y, near.z);
    this.place.update(dt);
    this.balls.update(s, alpha, dt, held ? ballAt : null);
    this.effects.update(story.match, dt, flying, this.camera.position);
    right.setFromMatrixColumn(this.camera.matrixWorld, 0);
    // Beside the shooter at chest height. It does not rise with the jump, so the eye can rest on it.
    meterAt.set(x, 1.45, z).addScaledVector(right, METER_OUT);
    this.meter.update(s, alpha, dt, meterAt, right, this.camera.quaternion);
    this.renderer.render(this.scene, this.camera);
    const info = this.renderer.info.render;
    this.stats.calls = info.calls;
    this.stats.triangles = info.triangles;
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
    if (this.contextLost) {
      // GPU objects died with the old context. Freeing them now only produces WebGL warnings;
      // dropping the canvas lets the garbage collector take the rest.
      this.canvas.remove();
      return;
    }
    this.cast?.dispose();
    disposeScene(this.scene);
    this.renderer.dispose();
    this.canvas.remove();
  }
}

/** Frees every geometry, material and texture the scene holds on the graphics chip. */
export function disposeScene(scene: Scene): void {
  disposeTree(scene);
  if (scene.background instanceof Texture) scene.background.dispose();
}

/** The same for one part of a scene, when only that part is being taken out. */
export function disposeTree(root: Object3D): void {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  root.traverse((o) => {
    if (o instanceof Mesh || "geometry" in o) {
      const obj = o as unknown as { geometry?: BufferGeometry; material?: Material | Material[] };
      if (obj.geometry) geometries.add(obj.geometry);
      const m = obj.material;
      if (Array.isArray(m)) m.forEach((x) => materials.add(x));
      else if (m) materials.add(m);
    }
  });
  for (const m of materials) {
    for (const v of Object.values(m)) if (v instanceof Texture) v.dispose();
    m.dispose();
  }
  for (const g of geometries) g.dispose();
}

export function readGpu(renderer: WebGLRenderer): string {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return typeof name === "string" ? name : "unknown";
  } catch {
    return "unknown";
  }
}
