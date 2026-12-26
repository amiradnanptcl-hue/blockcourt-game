// Draws a match: the full court, both baskets, the players, the ball and the timing meter.
// Like the drill's view it holds no game state, so after a lost WebGL context it can be
// thrown away and rebuilt from the simulation.
import {
  ACESFilmicToneMapping,
  MathUtils,
  Mesh,
  PCFShadowMap,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Texture,
  Vector3,
  WebGLRenderer,
} from "three";
import type { Ear } from "../audio/matchSound";
import type { Look } from "../goals/looks";
import { bannersFor, type Clubs, type Dress, UNDRESSED } from "../levels/matchUp";
import type { LevelConfig } from "../levels/types";
import { SIM_HZ } from "../sim/constants";
import { EventType, type SimEvent } from "../sim/events";
import { DUNK_DROP, DUNK_GRAB, finishes, Kind, rise, timing } from "../sim/finish";
import { HOOP_Z } from "../sim/match/court";
import { Act, type MatchState } from "../sim/match/state";
import { hoopDistance, shotScale } from "../sim/match/step";
import { Grade, goodTicks, perfectTicks, tooFar } from "../sim/shot";
import { Arena, ArenaModel } from "./arena";
import type { AthleteModel } from "./athlete";
import { BallPath } from "./ballPath";
import { Beach, BeachModel } from "./beach";
import { ballMaterial, ballShape, markMask } from "./ballSkin";
import type { Basket } from "./basket";
import { Cast } from "./cast";
import type { CrowdMood } from "./crowdMood";
import { Director } from "./director";
import { picture, uncounted } from "./downloads";
import { Effects } from "./effects";
import { buildEnvironment } from "./environment";
import { Figures, type Kit } from "./figures";
import { type Aim, Markers } from "./markers";
import { MatchCamera } from "./matchCamera";
import { Meter, meterReach, wordAt } from "./meter";
import { type Moment, moment } from "./moment";
import { type Lineups, lineupsOf } from "./people";
import type { Highlight } from "./replay";
import { hue } from "./shirt";
import { spin } from "./spin";
import { Squash } from "./squash";
import { Street, StreetModel } from "./street";
import { Trophy } from "./trophy";
import type { Venue } from "./venue";
import { disposeScene, disposeTree, type FrameStats, readGpu, type ViewHandlers } from "./view";
import { send, settled } from "./warm";

/** What a venue is made from, once it has downloaded. */
export type CourtModel = StreetModel | BeachModel | ArenaModel;

/** The skin of each of the ten men, by head. */
const SKINS: readonly string[] = ["#a87156", "#7a4f3c", "#a26b4f", "#b98261", "#c08a72", "#c58f73", "#855842", "#815440", "#c28e6f", "#ae795b"];

/** The same men in the same colours, for the plain figures that stand in until the athletes are here. */
function plainKits(sides: Lineups): Kit[] {
  return sides.flatMap(({ kit, men }) =>
    men.map((man) => ({ shirt: kit.cloth, shorts: kit.cloth, shoes: hue(man.shoes, kit), skin: SKINS[man.head] ?? "#a87156" })),
  );
}
/** The boards face away from a sun that stands to the side, so their faces carry a little light of their own. */
const BOARD_GLOW = 0.3;
/** How fast the drawn ball takes up a new spin, as a share of what is left a second. */
const SPIN_UP = 28;
/** How fast a dribble comes down, in metres a second. */
const DRIBBLED = 6.4;
/** The meter is drawn this much larger than in the drill, where the camera stood closer. */
const METER_SIZE = 1.9;
/** The camera's usual distance from the person, in metres, at which the meter is its plain size. */
const METER_FROM = 12.3;
/** Metres to the right of the camera's line at which the meter moves to the shooter's left. */
const METER_SWAP = 0.9;
/** From the middle of its picture to the outside of the arc, as a share of its size, and the space between that and the word for a release, in metres. */
const METER_EDGE = 0.26;
const WORD_OFF = 0.12;
/** The word stands level with the shooter's chest, this far below the top of the head, and clear of the arms. */
const WORD_DROP = 0.4;
const ARMS_OUT = 0.42;
/** Where a team's name is on somebody who stands, in metres. */
const CHEST = 1.42;
/** Seconds the meter stays after a release, long enough to read. */
const METER_LINGER = 0.6;

const right = new Vector3();
const meterAt = new Vector3();
const timed: Moment = { on: false, at: 0, ideal: 1, auto: 1 };
const axis = new Vector3();
const turn = new Quaternion();
const point = new Vector3();

/** How the metals of the cups take the light. */
const METALS = "cup_metal.webp";

export class MatchView {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: WebGLRenderer;
  readonly gpu: string;
  readonly stats: FrameStats = { calls: 0, triangles: 0, width: 0, height: 0 };
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(58, 1, 0.1, 200);
  private readonly rig: MatchCamera;
  /** Has the camera between play. */
  readonly director: Director;
  /** The players: the athletes, or plain figures standing in until the athlete has downloaded. */
  private players: Cast | Figures;
  /** Who is meant to be on court and in what. */
  private sides: Lineups;
  private readonly markers: Markers;
  private readonly skin = ballMaterial(markMask());
  private readonly ball: Mesh;
  private readonly path = new BallPath();
  private readonly squash = new Squash();
  /** How the ball is turning, about which way and how fast. A hand takes a moment to stop it. */
  private readonly turning = new Vector3();
  private readonly meter = new Meter();
  private readonly effects: Effects;
  /** The cup of a championship, from the beginning of its final. */
  private trophy: Trophy | null = null;
  /** Where the match is played: the street, the beach or the arena. Each has a plainer look until its pictures have come. */
  private readonly site: Venue;
  private readonly onLost: (e: Event) => void;
  private readonly onRestored: () => void;
  private contextLost = false;
  private ballFresh = true;
  private lastGrade: number = Grade.None;
  private lastError = 0;
  private lastIdeal = timing(Kind.Jumper).ideal;
  private lastAuto = timing(Kind.Jumper).auto;
  private sinceRelease = 10;
  private perfect = 0;
  private good = 0;
  private meterSide = 1;
  /** From the shooter to the outside of the meter, in metres. */
  private meterOut = 1;
  private wasShooting = false;
  /** The size of the picture in CSS pixels. */
  width = 1;
  height = 1;
  /** Where the match is watched from, for the sound: what is on the left of the picture is heard on the left. */
  readonly ear: Ear = { x: 0, z: 0, rx: 1, rz: 0 };

  constructor(
    private readonly host: HTMLElement,
    look: LevelConfig,
    pixelRatio: number,
    handlers: ViewHandlers,
    /** The two teams, and which side the picture is drawn for. */
    private clubs: Clubs,
    private me: number,
    /** Players a side. */
    private readonly size: number,
    /** What the level's venue is made from, when it has already downloaded. Without it a plain painted court stands in. */
    venue: CourtModel | null = null,
    /** The athlete, when it has already downloaded. Without it plain figures stand in. */
    private athletes: AthleteModel | null = null,
    /** What the person's own side has put on, and what somebody online on the other has. */
    private worn: Dress = UNDRESSED,
    private rival: Dress = UNDRESSED,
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
    // Asking after errors waits for the graphics chip, every time something is drawn that never was before.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = look.light.exposure;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.gpu = readGpu(this.renderer);

    const aniso = this.renderer.capabilities.getMaxAnisotropy();
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const inside = look.venue === "arena";
    const sun = buildEnvironment(this.scene, look);
    // The one shadow map has to cover the whole court now, not half of it.
    const from = new Vector3().subVectors(sun.position, sun.target.position);
    sun.target.position.set(0, 0, 0);
    sun.position.copy(from);
    const cam = sun.shadow.camera;
    const [wide, tall] = look.light.shadowHalf ?? [16, 16];
    cam.right = wide;
    cam.left = -wide;
    cam.top = tall;
    cam.bottom = -tall;
    cam.updateProjectionMatrix();

    if (inside) this.site = new Arena(aniso, venue as ArenaModel | null, calm);
    else if (look.venue === "beach") this.site = new Beach(look, aniso, venue as BeachModel | null, BOARD_GLOW);
    else this.site = new Street(look, aniso, venue as StreetModel | null, BOARD_GLOW);
    if (!inside) {
      // The sky out here is a thing in the scene. Down a long street it is a good way off.
      if (this.scene.background instanceof Texture) this.scene.background.dispose();
      this.scene.background = null;
      this.camera.far = look.venue === "street" ? 460 : 200;
    }
    this.scene.add(this.site.group);

    this.sides = lineupsOf(clubs, size, me, worn, rival);
    this.players = athletes ? new Cast(athletes, this.sides) : new Figures(plainKits(this.sides));
    this.cheer();
    if (this.players instanceof Cast) this.scene.add(this.players.group);
    if (inside && this.players instanceof Cast) this.scene.add(this.players.mirror);
    this.markers = new Markers(size * 2);
    this.ball = new Mesh(ballShape(), this.skin);
    this.ball.castShadow = true;
    // Where it is, how it has turned and how it gives are put together below.
    this.ball.matrixAutoUpdate = false;
    this.scene.add(this.markers.group, this.ball, this.meter.mesh);
    this.effects = new Effects(calm);
    this.hang();
    this.scene.add(this.effects.group);
    this.rig = new MatchCamera(this.camera, me, calm);
    this.director = new Director(this.camera, inside, calm);
    this.resize();
    this.ask();
  }

  /**
   * Resolves once all of it can be drawn without a wait, or the graphics are gone. If the athletes never came the plain
   * figures come on now. Before this nobody would have seen them, and they are not made ready for nothing.
   */
  async ready(): Promise<void> {
    if (this.contextLost) return;
    if (!this.players.group.parent) {
      this.scene.add(this.players.group);
      this.ask();
    }
    await settled(this.renderer);
  }

  /**
   * A final is about to be played, so its cup is fetched and stands by: nothing is to stall when it is
   * handed over. Until the picture of its metals is here each of them is one plain colour.
   */
  bringCup(rank: number): void {
    if (this.contextLost) return;
    if (!this.trophy) {
      const made = (this.trophy = new Trophy(this.director.calm));
      this.scene.add(made.mesh);
      this.renderer.compile(made.mesh, this.camera, this.scene);
      picture(METALS, uncounted).then(
        (metals) => {
          if (this.contextLost || this.trophy !== made) return;
          made.use(metals);
          this.renderer.initTexture(metals);
        },
        (err: unknown) => console.error(err),
      );
    }
    this.trophy.rank = rank;
  }

  /** Whether there is a cup here, and somebody with hands to give it to. */
  get canHandOver(): boolean {
    return this.trophy !== null && this.players instanceof Cast;
  }

  /** Player `slot` has the cup in both hands, `up` of the way from his chest to over his head. With -1 nobody has. */
  hold(slot: number, up: number): void {
    if (!(this.players instanceof Cast)) return;
    this.players.cupBy = slot;
    this.players.cupUp = up;
  }

  /** The basket at z = -HOOP_Z, then the one at z = +HOOP_Z. */
  private get hoops(): readonly [Basket, Basket] {
    return this.site.hoops;
  }

  /** Dresses the place in its pictures, once they have downloaded. */
  useCourt(model: CourtModel): void {
    const { site } = this;
    if (this.contextLost) return;
    if (site instanceof Street && model instanceof StreetModel) site.use(model);
    else if (site instanceof Beach && model instanceof BeachModel) site.use(model);
    else if (site instanceof Arena && model instanceof ArenaModel) site.use(model);
    else return;
    this.ask();
  }

  /** Puts the athletes in place of the plain figures, once they have downloaded. */
  useAthletes(model: AthleteModel): void {
    if (this.contextLost || this.players instanceof Cast) return;
    const old = this.players.group;
    this.scene.remove(old);
    disposeTree(old);
    this.athletes = model;
    this.players = new Cast(model, this.sides);
    this.cheer();
    this.scene.add(this.players.group);
    if (this.site instanceof Arena) this.scene.add(this.players.mirror);
    this.ask();
  }

  /** Asks the chip for every program it draws this place with, and sends it every picture, so that nothing stalls the first time it appears. */
  private ask(): void {
    this.skin.both(() => this.renderer.compile(this.ball, this.camera, this.scene));
    this.renderer.compile(this.scene, this.camera);
    send(this.renderer, this.scene, this.site.textures());
  }

  resize(): void {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    this.rig.resize(w / h);
    this.stats.width = this.canvas.width;
    this.stats.height = this.canvas.height;
  }

  setPixelRatio(ratio: number): void {
    this.renderer.setPixelRatio(ratio);
    this.resize();
  }

  /** The way the camera looks, in radians, for reading the stick against the picture. */
  get heading(): number {
    return this.rig.heading;
  }

  /** What the people watching feel. */
  get mood(): CrowdMood {
    return this.site.mood;
  }

  /**
   * Who plays, which side the person is on, and what they and somebody online have put on: against the computer it is
   * always the first side, online the server says. Somebody whose face has not been fetched yet comes on as soon as it has.
   * Resolves once they are on, or to false when they are not to be: others have been asked for since.
   */
  async setSides(clubs: Clubs, me: number, worn: Dress, rival: Dress): Promise<boolean> {
    const alike = (a: Dress, b: Dress): boolean => a.kit?.cloth === b.kit?.cloth && a.kit?.trim === b.kit?.trim && a.shoes === b.shoes;
    const same = me === this.me && clubs[0] === this.clubs[0] && clubs[1] === this.clubs[1] && alike(this.worn, worn) && alike(this.rival, rival);
    this.clubs = clubs;
    this.me = me;
    this.worn = worn;
    this.rival = rival;
    this.cheer();
    if (same) return true;
    this.rig.me = me;
    this.hang();
    const sides = (this.sides = lineupsOf(clubs, this.size, me, worn, rival));
    if (!(this.players instanceof Cast)) {
      this.players.wear(plainKits(sides));
      return true;
    }
    const cast = this.players;
    try {
      const fresh = await this.athletes?.meet(sides.flatMap(({ men }) => men.map((man) => man.head)));
      if (this.contextLost || this.players !== cast || this.sides !== sides) return false;
      for (const face of fresh ?? []) this.renderer.initTexture(face);
      cast.dress(sides);
      return true;
    } catch (err) {
      // Without a face nobody comes on: the last two stay, and the next change asks again.
      console.error(err);
      return false;
    }
  }

  /** Whoever scores for somebody does what they have put on. The plain figures have no way of their own. */
  private cheer(): void {
    const { joy } = this.worn;
    if (this.players instanceof Cast) this.players.cheers(this.me === 0 ? [joy, this.rival.joy] : [this.rival.joy, joy]);
  }

  /** The team of one side has just been chosen, and its captain stands at (x, z). The place and the lights make something of it. */
  hail(side: 0 | 1, x: number, z: number): void {
    this.site.hail(side);
    this.effects.hail(x, CHEST, z, side === 0);
  }

  /** The ball looks like this from now on, and so does the trail behind what the person's own side throws. */
  wear(look: Look): void {
    this.skin.wear(look.paint);
    this.effects.wear(look.trail ?? null);
  }

  /** A ball that has been put on goes off round, or is back (ballShow.ts). It leaves its trail, and the place makes something of it. */
  showOff(e: SimEvent, s: MatchState): void {
    this.effects.onEvent(e, s);
    if (e.type === EventType.Release) this.site.hail(0);
  }

  /** Puts up everything besides the shirts that says whose side is whose. */
  private hang(): void {
    const [mine, theirs] = bannersFor(this.clubs, this.me, this.worn.kit, this.rival.kit);
    this.site.dress(mine, theirs);
    this.markers.dress(mine.glow, theirs.glow);
    this.effects.dress(this.me, mine.glow, theirs.glow);
  }

  /** A new match: cut to it, and let nobody slide in from where they last stood. */
  reset(): void {
    this.hold(-1, 0);
    this.rig.cut();
    this.director.reset();
    this.players.reset();
    this.effects.clear();
    this.ballFresh = true;
    this.sinceRelease = 10;
  }

  /** Whether the basket at z = sign * HOOP_Z would stand in front of what the picture is of. */
  private behind(sign: number): boolean {
    return this.director.whole ? this.director.inTheWay(sign) : this.rig.inTheWay(sign);
  }

  private hoopAt(z: number): Basket {
    return z < 0 ? this.hoops[0] : this.hoops[1];
  }

  /** What a hit does to the ball. It is pushed away from what it has hit. */
  private dent(e: SimEvent, s: MatchState): void {
    if (e.type === EventType.Floor) this.squash.hit(0, 1, 0, e.strength);
    else if (e.type === EventType.Dribble) this.squash.hit(0, 1, 0, DRIBBLED);
    else if (e.type === EventType.Board || e.type === EventType.Rim) {
      axis.set(s.ball.x - e.x, s.ball.y - e.y, s.ball.z - e.z).normalize();
      this.squash.hit(axis.x, axis.y, axis.z, e.strength);
    }
  }

  onEvent(e: SimEvent, s: MatchState): void {
    this.site.onEvent(e, s, this.me);
    if (e.type === EventType.Grab) this.rig.thud();
    this.dent(e, s);
    this.effects.onEvent(e, s);
    this.shake(e);
  }

  /** The same thing seen again in a replay. */
  onReplay(e: SimEvent, s: MatchState): void {
    this.site.onReplay(e, s, this.me);
    this.dent(e, s);
    this.effects.onEvent(e, s);
    this.shake(e);
  }

  /** What happens to the baskets. Their nets follow the ball by themselves. */
  private shake(e: SimEvent): void {
    if (e.type === EventType.Grab) {
      this.hoopAt(e.z).hang((DUNK_DROP - DUNK_GRAB) / SIM_HZ);
      return;
    }
    if (e.type !== EventType.Rim) return;
    // The basket hears about it in its own terms: itself at the origin, its court towards +z.
    const sign = e.z < 0 ? -1 : 1;
    this.hoopAt(e.z).hit(e.strength, -sign * e.x, HOOP_Z - sign * e.z);
  }

  /** The person let a shot go, or tapped for a ball at the ring: `error` is in steps from ideal. */
  released(grade: number, error: number): void {
    this.lastGrade = grade;
    this.lastError = error;
    this.sinceRelease = 0;
    this.meter.released(grade);
    if (grade === Grade.Perfect) this.rig.beat();
  }

  /**
   * Where the word for a player's release goes, in CSS pixels, and which side of them that is. `wide`
   * is the room it needs. False if it is out of sight.
   */
  wordSpot(slot: number, wide: number, out: { x: number; y: number; side: number }): boolean {
    right.setFromMatrixColumn(this.camera.matrixWorld, 0);
    if (!this.beside(slot, 1, out)) return false;
    const clear = out.x;
    if (!this.beside(slot, -1, out)) return false;
    wordAt(out.x, clear, wide, this.width, out);
    return true;
  }

  /** A point level with a player's chest, just clear of them and of the meter if that is on this side. */
  private beside(slot: number, side: number, out: { x: number; y: number }): boolean {
    point.copy(this.players.head(slot));
    point.y -= WORD_DROP;
    point.addScaledVector(right, ((side === this.meterSide ? this.meterOut : ARMS_OUT) + WORD_OFF) * side);
    return this.toPage(point, out);
  }

  /** How far the picture reaches across and up, a metre from the eye. */
  get tanX(): number {
    return this.tanY * this.camera.aspect;
  }

  get tanY(): number {
    return Math.tan(MathUtils.degToRad(this.camera.fov / 2));
  }

  /** Where a player's chest is as the camera sees it: metres to its right, above it, and ahead of it. */
  sight(slot: number, out: { right: number; up: number; ahead: number }): void {
    point.copy(this.players.head(slot));
    point.y -= 0.6;
    point.applyMatrix4(this.camera.matrixWorldInverse);
    out.right = point.x;
    out.up = point.y;
    out.ahead = -point.z;
  }

  /** Where a place in the world is on the screen, in CSS pixels. False if it is behind whoever looks. */
  place(x: number, y: number, z: number, out: { x: number; y: number }): boolean {
    return this.toPage(point.set(x, y, z), out);
  }

  /** Where a player is on the screen: `drop` metres below the top of their head. */
  spot(slot: number, drop: number, out: { x: number; y: number }): boolean {
    point.copy(this.players.head(slot));
    point.y -= drop;
    return this.toPage(point, out);
  }

  private toPage(at: Vector3, out: { x: number; y: number }): boolean {
    at.project(this.camera);
    if (at.z > 1 || at.z < -1) return false;
    // As it was measured last. To ask the page here would have it lay itself out in the middle of a picture.
    out.x = (at.x * 0.5 + 0.5) * this.width;
    out.y = (0.5 - at.y * 0.5) * this.height;
    return true;
  }

  /** What a lesson of the Demo is about: a light to run to, or none when x is not a number, whether there is a pass to make, and whether all of it is at one end of the court. */
  lesson(x: number, z: number, passes: boolean, stays: boolean): void {
    this.markers.shine(x, z);
    this.markers.passes = passes;
    this.rig.stays = stays;
  }

  /** Who a pass would go to as things stand. */
  get aim(): Readonly<Aim> {
    return this.markers.to;
  }

  /**
   * Draws the state `alpha` of the way from the last step to the current one. `dt` is in
   * seconds. `aimX` and `aimZ` are where the person's stick points. `pace` is how many seconds
   * have gone by in the match, where the Demo slows it down: the camera keeps its own time.
   */
  render(s: MatchState, alpha: number, dt: number, aimX: number, aimZ: number, pace = dt): void {
    this.rig.update(s, alpha, dt);
    this.picture(s, s, alpha, dt, pace, aimX, aimZ);
  }

  /** The picture changes to a replay of `play`, by a player of `team`. Show the director the whole of it next. */
  roll(play: Readonly<Highlight>, team: number): void {
    this.reset();
    this.site.mood.settle();
    this.director.roll(play, team);
  }

  /**
   * Draws a replay: `s` is what is shown, at `rate` of its real speed, and `live` the match that
   * waits for it. The clocks and the score on the boards stay with the match.
   */
  replay(s: MatchState, live: MatchState, alpha: number, dt: number, rate: number): void {
    this.picture(s, live, alpha, dt, dt * rate, 0, 0);
  }

  /** `pace` is the seconds that have gone by for everything in the picture, and `dt` for the camera. */
  private picture(s: MatchState, live: MatchState, alpha: number, dt: number, pace: number, aimX: number, aimZ: number): void {
    const star = this.director.star.who;
    if (star >= 0) this.director.crown = this.players.head(star).y;
    if (this.players instanceof Cast) this.director.lift = this.players.cupUp;
    this.director.update(s, alpha, dt);
    // On a cut the baskets are where they should be at once.
    const fade = this.ballFresh || this.director.cut ? 10 : dt;
    this.hoops[0].show(!this.behind(-1), fade);
    this.hoops[1].show(!this.behind(1), fade);

    if (this.ballFresh) {
      this.path.reset();
      this.squash.reset();
    }
    const drawn = this.path.update(s, alpha, pace);
    this.ball.position.copy(drawn);
    this.turning.lerp(spin(s, axis), this.ballFresh ? 1 : 1 - Math.exp(-SPIN_UP * pace));
    this.ballFresh = false;
    const speed = this.turning.length();
    if (speed > 1e-4) this.ball.quaternion.premultiply(turn.setFromAxisAngle(axis.copy(this.turning).multiplyScalar(1 / speed), speed * pace)).normalize();
    this.squash.update(pace);
    this.squash.shape(this.ball.matrix, this.ball.quaternion);
    this.ball.matrix.setPosition(drawn);
    this.ball.matrixWorldNeedsUpdate = true;

    if (this.players instanceof Cast) {
      for (const end of [0, 1] as const) {
        const { bent, sunk, leant } = this.hoops[end];
        this.players.iron[end].set(bent, sunk, leant);
      }
      this.players.posing = this.director.posing;
      this.players.without = this.director.out;
      this.players.update(s, alpha, pace, drawn, this.camera.position);
      const { cup, cupBy } = this.players;
      this.trophy?.show(cupBy < 0 ? null : cup, pace);
      this.ball.visible = cupBy < 0;
    } else this.players.update(s, alpha, pace, drawn);
    this.effects.update(s, pace, drawn, this.camera.position);
    this.markers.update(s, alpha, this.me, this.players, aimX, aimZ);
    this.markers.group.visible = !this.director.whole;
    // Each basket sees the ball from its own side: itself at the origin, its court towards +z.
    this.hoops[0].update(pace, drawn.x, drawn.y, HOOP_Z + drawn.z);
    this.hoops[1].update(pace, -drawn.x, drawn.y, HOOP_Z - drawn.z);
    this.site.update(live, pace, this.me, this.director.cut);

    // The meter shows the real windows for the shot as it stands, defender and all. It
    // belongs to whichever player the person is steering.
    const mine = s.control[this.me] ?? -1;
    const p = s.players[mine];
    if (!p || s !== live) this.meter.mesh.visible = false;
    else {
      // A dunk is let go before the ball leaves the hand. From then on the meter shows where.
      const { on: shooting, at, ideal, auto } = moment(s, mine, alpha, timed);
      this.sinceRelease += dt;
      right.setFromMatrixColumn(this.camera.matrixWorld, 0);
      // It goes up with a lay-up or a dunk, and stays at the height of the chest.
      const up = p.act === Act.Shoot && finishes(p.kind) ? rise(p.kind, p.t - 1 + alpha) : 0;
      meterAt.set(p.px + (p.x - p.px) * alpha, 1.5 + up, p.pz + (p.z - p.pz) * alpha);
      // Out by the right-hand line there is no room beside the shooter, so it swaps sides.
      // It is chosen as the shot starts and then left alone.
      if (shooting && !this.wasShooting) this.meterSide = meterAt.dot(right) > right.dot(this.camera.position) + METER_SWAP ? -1 : 1;
      this.wasShooting = shooting;
      const fill = shooting ? Math.min(1, Math.max(0, at) / auto) : (this.lastIdeal + this.lastError) / this.lastAuto;
      if (shooting) {
        this.lastIdeal = ideal;
        this.lastAuto = auto;
        const scale = shotScale(s, mine);
        // Where nobody could score from there is no right moment to show.
        const reach = tooFar(hoopDistance(p)) ? 0 : 1 / auto;
        this.perfect = perfectTicks(scale) * reach;
        this.good = goodTicks(scale) * reach;
      }
      // It keeps its size on the screen when the camera draws back or comes in close.
      const size = METER_SIZE * MathUtils.clamp(this.camera.position.distanceTo(meterAt) / METER_FROM, 0.4, 2);
      // After the release it stays for a moment, showing where the finger came off.
      const on = shooting || this.sinceRelease < METER_LINGER;
      this.meterOut = meterReach(size) + METER_EDGE * size;
      this.meter.show(fill, this.lastIdeal / this.lastAuto, this.perfect, this.good, on, shooting ? Grade.None : this.lastGrade, dt, meterAt, right, this.camera.quaternion, size, this.meterSide);
    }

    this.renderer.render(this.scene, this.camera);
    const eye = this.camera.matrixWorld.elements;
    this.ear.x = eye[12];
    this.ear.z = eye[14];
    this.ear.rx = eye[0];
    this.ear.rz = eye[2];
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
      this.canvas.remove();
      return;
    }
    if (this.players instanceof Cast) this.players.dispose();
    this.trophy?.dispose();
    disposeScene(this.scene);
    this.renderer.dispose();
    this.canvas.remove();
  }
}
