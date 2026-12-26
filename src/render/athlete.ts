// The motion-captured athlete, as tools/art builds it: one skeleton and three meshes on it, with
// the heads of all ten players. The camera sees a close one or a far one, never both. The third is
// the lightest, and only a shadow or a reflection is made from it. There is one drawing of a kit for
// all the teams, with a map of what is dyed how, one of how the surface lies, a sheet of names and
// numbers, two pictures a head, and a ball bone that every clip with a ball in it moves. One draw
// call an athlete.
import {
  type AnimationAction,
  type AnimationClip,
  AnimationMixer,
  type Bone,
  type BufferGeometry,
  DoubleSide,
  type Group,
  LoopOnce,
  LoopRepeat,
  MeshBasicMaterial,
  MeshDepthMaterial,
  MeshLambertMaterial,
  type Object3D,
  Quaternion,
  type SkinnedMesh,
  Sphere,
  SRGBColorSpace,
  type Texture,
  Vector3,
  type Vector4,
} from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { model, type More, picture, uncounted } from "./downloads";
import { SHADOW_ONLY } from "./environment";
import { bodyOf } from "./look";
import { mirrorClip, mirrorInfo } from "./mirror";
import { DEFAULT_CLUBS, TEAMS } from "../levels/teams";
import { type Person, PLAIN } from "./people";
import { reach, setWorldTurn, worldTurn } from "./rig";
import { settle, tell } from "./settle";
import { type Head, type Look, type Placing, type Prints, Shirt } from "./shirt";

export type Hand = "l" | "r";

export interface Bounce {
  /** Seconds into the clip: the ball leaves the hand, meets the floor, is met by a hand again. */
  release: number;
  floor: number;
  catch: number;
  /** Speed down at release and up off the floor, in m/s. */
  down: number;
  up: number;
  hand: Hand;
  to_hand: Hand | "both";
}

/** Times are seconds into the clip. Places are in the athlete's own space: x to its left, y up, z the way it faces. */
export interface ClipInfo {
  /** The motion capture take it was cut from. */
  take: string;
  /** A loop runs on the spot and repeats. Anything else plays through once and keeps its own travel. */
  kind: "once" | "loop";
  duration: number;
  /** When each foot is planted. */
  feet: Record<Hand, [number, number][]>;
  /** Loops: the ground speed the clip was captured at, and its direction as [x, z]. */
  speed?: number;
  velocity?: [number, number];
  /** Once clips: where the hips end up from where they began, as [x, z]. */
  travel?: [number, number];
  jump?: { dip: number; lowest: number; takeoff: number; apex: number; land: number };
  /** A spin has its turn taken out: how far round the body had got at each key, from 0 to 1, and how many degrees it was in all. */
  turn?: number[];
  turned?: number;
  ball?: {
    /** Who has the ball when: one hand or both. Outside these it is in the air. */
    held: [number, number, Hand | "both"][];
    bounces: Bounce[];
    /** Shots: when the ball leaves, from which hand, and where it is at that moment. */
    release?: { time: number; hand: Hand; from: [number, number, number] };
  };
}

export interface AthleteInfo {
  height: number;
  /** Where a ball sits in each hand, from the hand bone's pivot. */
  grips: Record<Hand, [number, number, number]>;
  /** The close mesh, then the far one, then the one for shadows and reflections. */
  lods: [string, string, string];
  /** The ten heads: how the body's painted skin is turned into the skin of each face. */
  heads: { tone: [number, number, number] }[];
  /** Where a player's number goes on the vest, and how the strip of digits is laid out. */
  number: Omit<Placing, "feels">;
  /** How far, in metres, the whole of each thing a face does takes a point: a shout, a smile, a let-down and a blink. */
  feels: number[];
  clips: Record<string, ClipInfo>;
}

/** The clips that are also wanted the other way round. Each gets a twin with this on the end of its name. */
export const MIRROR = "_mirror";
const MIRRORED = ["guard", "slide", "dribble_run", "dribble_stand", "cross", "legs", "spin", "layup", "dunk"];

/** One clip that goes into a blended pose: which, how far into it, and how much of it. */
export interface Layer {
  clip: string;
  /** Seconds in. A loop wraps round; anything else holds its last pose. */
  time: number;
  /** How much of it goes into the hips and legs, and how much into all above the waist. */
  weight: number;
  trunk: number;
  /** A turn about upright that the clip is given before it is mixed in, in radians to its left. */
  yaw: number;
  /** Keep the hips over the athlete's own spot, however the clip carries them across the floor. */
  pin: boolean;
}

/** A clip unpacked for blending: every joint's turn at every key, the keys evenly spaced in time. */
interface Motion {
  loop: boolean;
  duration: number;
  keys: number;
  /** Seconds between keys. */
  step: number;
  /** For each of the model's joints, four numbers a key, or null where the clip leaves it at rest. */
  turns: (Float32Array | null)[];
  /** The hips, three numbers a key, in their parent's space. */
  hips: Float32Array | null;
}

const HIPS = "pelvis";
/** The first bone above the hips. Everything on it can follow a different clip from the legs. */
const WAIST = "spine_01";

function unpack(clip: AnimationClip, info: ClipInfo, joints: readonly string[]): Motion {
  const turns: (Float32Array | null)[] = joints.map(() => null);
  let hips: Float32Array | null = null;
  let keys = 0;
  let last = 0;
  for (const track of clip.tracks) {
    const dot = track.name.lastIndexOf(".");
    const bone = track.name.slice(0, dot);
    const what = track.name.slice(dot + 1);
    const even = (): void => {
      const n = track.times.length;
      const end = track.times[n - 1] ?? 0;
      for (let k = 0; k < n; k++) {
        if (Math.abs((track.times[k] ?? 0) - (end * k) / Math.max(1, n - 1)) > 1e-3) throw new Error(`Clip ${clip.name} is not keyed at even steps`);
      }
      if (keys !== 0 && n !== keys) throw new Error(`Clip ${clip.name} keys its bones at different times`);
      keys = n;
      last = end;
    };
    if (what === "quaternion") {
      const j = joints.indexOf(bone);
      if (j < 0) continue;
      even();
      turns[j] = Float32Array.from(track.values);
    } else if (what === "position" && bone === HIPS) {
      even();
      hips = Float32Array.from(track.values);
    }
  }
  if (keys < 2) throw new Error(`Clip ${clip.name} has nothing in it`);
  return { loop: info.kind === "loop", duration: last, keys, step: last / (keys - 1), turns, hips };
}

/** The two pictures of a head: its colours, and how its surface lies. */
type Pictures = Pick<Head, "map" | "lie">;
const pictureOf = (head: number): string => `head_${head}.webp`;
const lieOf = (head: number): string => `head_${head}_lie.webp`;

/** The files that come with these heads, for whoever counts what is still to come. */
export function headFiles(heads: readonly number[]): string[] {
  return heads.flatMap((head) => [pictureOf(head), lieOf(head)]);
}

/** A picture that is wrapped round the athlete. */
async function worn(file: string, more: More): Promise<Texture> {
  const map = await picture(file, more, false);
  map.anisotropy = 4;
  return map;
}

async function faceOf(head: number, more: More): Promise<Pictures> {
  const [map, lie] = await Promise.all([worn(pictureOf(head), more), worn(lieOf(head), more)]);
  map.colorSpace = SRGBColorSpace;
  return { map, lie };
}

/** The loaded files. Make as many athletes from them as needed; they share geometry and textures. */
export class AthleteModel {
  /** The bones the clips turn, in the order every blended pose lists them. */
  readonly joints: string[];
  /** Each joint's turn at rest, four numbers each, and where the hips rest. */
  readonly rest: Float32Array;
  readonly restHips = new Vector3();
  /** Which way is up, in the space the hips are placed in. */
  readonly hipsUp = new Vector3();
  /** For each joint, 1 if it is above the waist. And which of them are the hips and the waist. */
  readonly above: Uint8Array;
  readonly hipsJoint: number;
  readonly waistJoint: number;
  /** Which way is up in the hips' own terms, when the body is at rest. */
  readonly upright = new Vector3();
  /** For each leg, which way the knee points, in the thigh's own terms. */
  readonly knees: Readonly<Record<Hand, Vector3>>;
  /** The back at rest, in the hips' own terms: how each of its three bones is turned, where the middle between the two hip joints is, and the way from the right one to the left. */
  readonly back: { turns: readonly [Quaternion, Quaternion, Quaternion]; seat: Vector3; across: Vector3 };
  private readonly motions = new Map<string, Motion>();
  /** Each of the three meshes with one head on it, made the first time someone has that head. */
  private readonly bodies = new Map<string, BufferGeometry>();
  /** The shirt an athlete is given until somebody says whose it is: number 7, skin as baked. */
  private readonly plain: Shirt;
  private readonly placing: Placing;
  /** The heads that are on their way. */
  private readonly coming = new Map<number, Promise<void>>();

  private constructor(
    readonly scene: Group,
    readonly clips: Map<string, AnimationClip>,
    readonly info: AthleteInfo,
    /** The drawing every kit is made from. */
    private readonly cloth: MeshLambertMaterial,
    private readonly prints: Prints,
    /** By number, for the heads that were asked for. */
    private readonly faces: Map<number, Pictures>,
  ) {
    this.placing = { ...info.number, feels: info.feels };
    const [club] = DEFAULT_CLUBS;
    this.plain = this.shirt({ club, kit: TEAMS[club].kits[0], who: PLAIN });
    // The other side of the one-sided moves, made here rather than downloaded.
    for (const name of MIRRORED) {
      const clip = clips.get(name);
      const notes = info.clips[name];
      if (!clip || !notes) continue;
      clips.set(name + MIRROR, mirrorClip(clip, scene, name + MIRROR));
      info.clips[name + MIRROR] = mirrorInfo(notes);
    }
    const seen = new Set<string>();
    for (const clip of clips.values()) {
      for (const track of clip.tracks) if (track.name.endsWith(".quaternion")) seen.add(track.name.slice(0, -".quaternion".length));
    }
    this.joints = [...seen].sort();
    this.rest = new Float32Array(this.joints.length * 4);
    this.joints.forEach((name, j) => {
      const bone = scene.getObjectByName(name);
      if (!bone) throw new Error(`Athlete has no ${name}`);
      bone.quaternion.toArray(this.rest, j * 4);
    });
    this.hipsJoint = this.joints.indexOf(HIPS);
    this.waistJoint = this.joints.indexOf(WAIST);
    if (this.hipsJoint < 0 || this.waistJoint < 0) throw new Error("The athlete's clips have to turn the hips and the waist");
    this.above = Uint8Array.from(this.joints, (name) => {
      for (let o = scene.getObjectByName(name) ?? null; o; o = o.parent) if (o.name === WAIST) return 1;
      return 0;
    });
    const hips = scene.getObjectByName(HIPS);
    if (!hips?.parent) throw new Error(`Athlete has no ${HIPS}`);
    this.restHips.copy(hips.position);
    const [low, mid, high, left, right] = ["spine_01", "spine_02", "spine_03", "thigh_l", "thigh_r"].map((name) => scene.getObjectByName(name));
    if (low?.parent !== hips || mid?.parent !== low || high?.parent !== mid || left?.parent !== hips || right?.parent !== hips) throw new Error("The athlete's back and legs have to start at the hips");
    const lower = mid.quaternion.clone().premultiply(low.quaternion);
    this.back = {
      turns: [low.quaternion.clone(), lower, lower.clone().multiply(high.quaternion)],
      seat: left.position.clone().add(right.position).multiplyScalar(0.5),
      across: left.position.clone().sub(right.position).normalize(),
    };
    scene.updateMatrixWorld(true);
    const ahead = (thigh: Object3D): Vector3 => new Vector3(0, 0, 1).applyQuaternion(thigh.getWorldQuaternion(turn).invert());
    this.knees = { l: ahead(left), r: ahead(right) };
    hips.parent.matrixWorld.decompose(new Vector3(), turn, new Vector3());
    this.hipsUp.set(0, 1, 0).applyQuaternion(turn.invert());
    this.upright.copy(this.hipsUp).applyQuaternion(turn.copy(hips.quaternion).invert());
    for (const [name, clip] of clips) this.motions.set(name, unpack(clip, this.clip(name), this.joints));
  }

  /** From a parsed file, the drawing of the kit, what is printed on it, and the pictures of the heads. */
  static from(
    gltf: { scene: Group; animations: AnimationClip[]; asset: { extras?: unknown } },
    cloth: MeshLambertMaterial,
    prints: Prints = { dye: null, marks: null },
    faces: Map<number, Pictures> = new Map(),
  ): AthleteModel {
    const clips = new Map(gltf.animations.map((c) => [c.name, c] as const));
    return new AthleteModel(gltf.scene, clips, gltf.asset.extras as AthleteInfo, cloth, prints, faces);
  }

  /** `heads` says whose faces are wanted: see `headsOf`. */
  static async load(heads: readonly number[], more = uncounted): Promise<AthleteModel> {
    const [gltf, map, dye, lie, marks, faces] = await Promise.all([
      model("athlete3.glb", more),
      worn("athlete.webp", more),
      worn("athlete_kit.webp", more),
      worn("athlete_lie.webp", more),
      picture("athlete_marks.webp", more),
      Promise.all(heads.map(async (head) => [head, await faceOf(head, more)] as const)),
    ]);
    marks.anisotropy = 4;
    map.colorSpace = SRGBColorSpace;
    // Both sides are drawn so the inside of a hem or an armhole is cloth, not a hole. The
    // picture of how the surface lies was painted with its first row at the bottom, and is read
    // with it at the top.
    const cloth = new MeshLambertMaterial({ map, normalMap: lie, alphaTest: 0.5, side: DoubleSide });
    cloth.normalScale.set(1, -1);
    cloth.alphaToCoverage = true;
    return AthleteModel.from(gltf, cloth, { dye, marks }, new Map(faces));
  }

  /**
   * Fetches the faces of any of these heads that are not here yet. Whoever is about to put them on
   * court waits for it. What comes back is what has just come in, to be handed to the graphics chip.
   */
  async meet(heads: readonly number[]): Promise<Texture[]> {
    const fresh = heads.filter((head) => !this.faces.has(head));
    await Promise.all(
      fresh.map((head) => {
        let way = this.coming.get(head);
        if (!way) {
          way = faceOf(head, uncounted).then((face) => void this.faces.set(head, face));
          this.coming.set(head, way);
          // One that was lost on the way can be asked for again.
          void way.catch(() => {}).finally(() => this.coming.delete(head));
        }
        return way;
      }),
    );
    return fresh.flatMap((head) => {
      const face = this.faces.get(head);
      return [face?.map, face?.lie].filter((t) => t != null);
    });
  }

  /** The pictures of a head and the skin that goes with it. */
  private headOf(head: number): Head {
    const { map = null, lie = null } = this.faces.get(head) ?? {};
    return { map, lie, tone: this.info.heads[head]?.tone ?? [1, 1, 1] };
  }

  /**
   * What one player wears, and all else that makes them theirs. Whoever asks for it throws it away.
   * `sway` is where their loose cloth and hair hang, and `shows` what is on their face: see `Shirt`.
   */
  shirt(look: Look, sway: readonly Vector3[] | null = null, shows: Vector4 | null = null): Shirt {
    return new Shirt(this.cloth, this.prints, this.placing, this.headOf(look.who.head), look, sway, shows);
  }

  /** Makes a shirt that is being worn another's: see `Shirt.dress`. */
  redress(shirt: Shirt, look: Look): void {
    shirt.dress(this.headOf(look.who.head), look);
  }

  /** The close mesh (0), the far one (1) or the lightest (2), with this player's head on it. */
  body(level: 0 | 1 | 2, who: Person): BufferGeometry {
    const key = `${level} ${who.head}`;
    let made = this.bodies.get(key);
    if (!made) {
      const mesh = this.scene.getObjectByName(this.info.lods[level]) as SkinnedMesh | undefined;
      if (!mesh) throw new Error(`Athlete has no ${this.info.lods[level]}`);
      this.bodies.set(key, (made = bodyOf(mesh.geometry, who.head)));
    }
    return made;
  }

  has(name: string): boolean {
    return this.motions.has(name);
  }

  motion(name: string): Motion {
    const found = this.motions.get(name);
    if (!found) throw new Error(`No clip ${name}`);
    return found;
  }

  clip(name: string): ClipInfo {
    const info = this.info.clips[name];
    if (!info) throw new Error(`No clip ${name}`);
    return info;
  }

  spawn(who: Person = PLAIN): Athlete {
    return new Athlete(cloneSkinned(this.scene), this, this.plain, who);
  }
}

/** The bones of one arm or one leg, from the body outwards. */
export interface Limb {
  upper: Bone;
  lower: Bone;
  end: Bone;
}

/** A shadow has no colour. The lamp only asks this which sides of the mesh to look at. */
const SHADE = new MeshBasicMaterial({ side: DoubleSide });
/**
 * And this is what it is made with. Three has one of these for everything that throws a shadow, and
 * looks up its program afresh whenever it goes from something with bones to something without.
 */
const DEPTH = new MeshDepthMaterial();
/**
 * About where a body is, from its own feet. Three wants to know how far away each thing is before it
 * draws it, and unless it is told it goes through every point of the body and the bones that point
 * hangs on, the first time each player comes into the picture: a stumble in the middle of a match.
 */
export const WHOLE = new Sphere(new Vector3(0, 1, 0), 1.4);
/** Nobody asks where a finger is, nor a mesh, until the body is drawn. */
const small = (part: Object3D): boolean => /^(thumb|index|middle|ring|pinky)_/.test(part.name) || (part as SkinnedMesh).isSkinnedMesh === true;

const turn = new Quaternion();
const under = new Quaternion();
// For the back: the chest as the hips see it, how far that is from rest, how far the hips tip, and two of its bones.
const chest = new Quaternion();
const bend = new Quaternion();
const tipped = new Quaternion();
const first = new Quaternion();
const second = new Quaternion();
const seat = new Vector3();
/** How much of a lean is done at the hip joints, and how far up the rest of it the first two bones of the back are. */
const HINGE = 0.66;
const FIRST = 0.34;
const SECOND = 0.68;
/** What hips that go down take with them: how much of it they go back as well, and how far the chest comes over the feet for it, in radians for each metre. A body whose hips are tipped this far already needs no more. */
const SIT = 0.3;
const BOW = 1.7;
const BOWED = 0.5;
/** How much of its own length a leg still reaches, from where it has nothing left to give to where it gives all that is asked. */
const BENT = 0.62;
const LONG = 0.9;
/** A leg as it was, in the space the hips are placed in: how its parts are turned, and where its joints are. */
const leg = () => ({ thigh: new Quaternion(), calf: new Quaternion(), foot: new Quaternion(), hip: new Vector3(), knee: new Vector3(), ankle: new Vector3() });
const was: Record<Hand, ReturnType<typeof leg>> = { l: leg(), r: leg() };
const SIDES: readonly Hand[] = ["l", "r"];
const along = new Vector3();
const out = new Vector3();
const old = new Vector3();
const next = new Vector3();
/** Room to add a pose up in. Grown to the largest skeleton seen, and shared: one pose is worked out at a time. */
let sum = new Float32Array(0);
/** The same for the hips, as the clips above the waist have them. */
const over = new Float32Array(4);

/** Adds `w` of a turn to a sum of turns. The same turn can be written two ways round: it goes in the way that agrees with the sum so far. */
function add(to: Float32Array, o: number, x: number, y: number, z: number, s: number, w: number): void {
  const share = (to[o] as number) * x + (to[o + 1] as number) * y + (to[o + 2] as number) * z + (to[o + 3] as number) * s < 0 ? -w : w;
  to[o] = (to[o] as number) + x * share;
  to[o + 1] = (to[o + 1] as number) + y * share;
  to[o + 2] = (to[o + 2] as number) + z * share;
  to[o + 3] = (to[o + 3] as number) + s * share;
}

export class Athlete {
  /** Three's own player, made the first time a clip is played. The match poses by hand and never needs it. */
  private mixer: AnimationMixer | null = null;
  private readonly actions = new Map<string, AnimationAction>();
  private readonly hands: Record<Hand, Bone>;
  readonly pelvis: Bone;
  private readonly ballBone: Bone;
  private readonly close: SkinnedMesh;
  private readonly far: SkinnedMesh;
  private readonly least: SkinnedMesh;
  private current: AnimationAction | null = null;
  /** The bones a blended pose sets, in the model's order. */
  private readonly joints: Bone[];
  readonly arms: Record<Hand, Limb>;
  readonly legs: Record<Hand, Limb>;
  readonly toes: Record<Hand, Bone>;
  /** The middle joint of the middle finger: what goes over the ring. */
  readonly fingers: Record<Hand, Bone>;
  /** From the hips up: the three bones of the back, the neck and the head. */
  readonly spine: readonly Bone[];
  readonly head: Bone;

  /** Place and turn `root`. The clips move the body inside it. */
  constructor(
    readonly root: Object3D,
    private readonly model: AthleteModel,
    material: MeshLambertMaterial,
    who: Person,
  ) {
    const find = (name: string): Object3D => {
      const found = root.getObjectByName(name);
      if (!found) throw new Error(`Athlete has no ${name}`);
      return found;
    };
    this.close = find(model.info.lods[0]) as SkinnedMesh;
    this.far = find(model.info.lods[1]) as SkinnedMesh;
    this.least = find(model.info.lods[2]) as SkinnedMesh;
    this.become(who);
    for (const mesh of [this.close, this.far, this.least]) {
      mesh.material = material;
      // The clips carry the body away from where its bounding sphere was measured.
      mesh.frustumCulled = false;
      mesh.boundingSphere = WHOLE;
      // The meshes hang on the same bones, so one list of bones does for all of them.
      mesh.skeleton = this.close.skeleton;
    }
    this.far.visible = false;
    // A shadow is a dark shape a few pixels across. The lightest mesh throws it, and only that.
    this.least.material = SHADE;
    this.least.castShadow = true;
    this.least.customDepthMaterial = DEPTH;
    this.least.layers.set(SHADOW_ONLY);
    this.hands = { l: find("hand_l") as Bone, r: find("hand_r") as Bone };
    this.pelvis = find(HIPS) as Bone;
    this.ballBone = find("ball") as Bone;
    this.joints = model.joints.map((name) => find(name) as Bone);
    const limb = (upper: string, lower: string, end: string, side: Hand): Limb => ({
      upper: find(`${upper}_${side}`) as Bone,
      lower: find(`${lower}_${side}`) as Bone,
      end: find(`${end}_${side}`) as Bone,
    });
    this.arms = { l: limb("upperarm", "lowerarm", "hand", "l"), r: limb("upperarm", "lowerarm", "hand", "r") };
    this.legs = { l: limb("thigh", "calf", "foot", "l"), r: limb("thigh", "calf", "foot", "r") };
    this.toes = { l: find("ball_l") as Bone, r: find("ball_r") as Bone };
    this.fingers = { l: find("middle_02_l") as Bone, r: find("middle_02_r") as Bone };
    this.spine = [find("spine_01") as Bone, find("spine_02") as Bone, find("spine_03") as Bone, find("neck_01") as Bone, find("head") as Bone];
    this.head = find("head") as Bone;
    if (sum.length < this.joints.length * 4) sum = new Float32Array(this.joints.length * 4);
    tell(root, small);
  }

  private player(): AnimationMixer {
    if (this.mixer) return this.mixer;
    const mixer = new AnimationMixer(this.root);
    for (const [name, clip] of this.model.clips) {
      const action = mixer.clipAction(clip);
      if (this.model.clip(name).kind === "loop") action.setLoop(LoopRepeat, Infinity);
      else {
        action.setLoop(LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.actions.set(name, action);
    }
    this.mixer = mixer;
    return mixer;
  }

  get info(): AthleteInfo {
    return this.model.info;
  }

  clip(name: string): ClipInfo {
    return this.model.clip(name);
  }

  /**
   * Starts a clip `at` seconds in, played at `rate` times its captured speed. With `fade`, the
   * body eases into it from whatever it was doing over that many seconds.
   */
  play(name: string, at = 0, rate = 1, fade = 0): void {
    this.player();
    const next = this.actions.get(name);
    if (!next) throw new Error(`No clip ${name}`);
    const last = this.current;
    this.current = next;
    next.reset();
    next.timeScale = rate;
    next.time = at;
    next.play();
    if (last && last !== next) {
      if (fade > 0) next.crossFadeFrom(last, fade, false);
      else last.stop();
    }
  }

  /** Seconds into the current clip. */
  get time(): number {
    return this.current?.time ?? 0;
  }

  update(dt: number): void {
    this.player().update(dt);
    this.root.updateMatrixWorld(true);
  }

  /** The lightest of the meshes, for whatever wants to draw the body again. */
  get coarse(): SkinnedMesh {
    return this.least;
  }

  /** Draws the close mesh or the far one. Call with how far the camera is. */
  detail(near: boolean): void {
    this.close.visible = near;
    this.far.visible = !near;
  }

  /** Another man takes over the body: the same bones, with his own head on them. */
  become(who: Person): void {
    [this.close, this.far, this.least].forEach((mesh, level) => {
      mesh.geometry = this.model.body(level as 0 | 1 | 2, who);
    });
  }

  /** Changes shirts. */
  wear(material: MeshLambertMaterial): void {
    this.close.material = material;
    this.far.material = material;
  }

  /**
   * Sets the body from the first `count` of these clips, mixed by their weights: one set for the
   * hips and legs and another for all above the waist, so somebody can run on one clip and dribble
   * on another. What is above the waist keeps the lean and the turn its own clips give it, whatever
   * the hips below are doing. Whatever a set falls short of 1 by is made up with the pose at rest.
   *
   * This is the match's way of posing: it sets every joint afresh each time, so limbs placed by
   * hand afterwards never carry over. Do not mix it with `play` on one athlete.
   */
  pose(layers: readonly Layer[], count: number): void {
    const model = this.model;
    const n = this.joints.length;
    const rest = model.rest;
    const up = model.hipsUp;
    const home = model.restHips;
    const above = model.above;
    const hips = model.hipsJoint;
    sum.fill(0, 0, n * 4);
    over.fill(0);
    let total = 0;
    let higher = 0;
    let hx = 0;
    let hy = 0;
    let hz = 0;
    for (let l = 0; l < count; l++) {
      const layer = layers[l];
      if (!layer || (layer.weight <= 0 && layer.trunk <= 0)) continue;
      const m = model.motion(layer.clip);
      const w = Math.max(0, layer.weight);
      const wt = Math.max(0, layer.trunk);
      let time = layer.time;
      if (m.loop) time -= Math.floor(time / m.duration) * m.duration;
      const f = Math.min(Math.max(time / m.step, 0), m.keys - 1);
      const k = Math.min(Math.floor(f), m.keys - 2);
      const u = f - k;
      // The turn about upright, as a quaternion.
      const sin = Math.sin(layer.yaw / 2);
      const cos = Math.cos(layer.yaw / 2);
      const ux = up.x * sin;
      const uy = up.y * sin;
      const uz = up.z * sin;
      for (let j = 0; j < n; j++) {
        const share = above[j] ? wt : w;
        if (share <= 0 && j !== hips) continue;
        const t = m.turns[j];
        const o = j * 4;
        let x: number;
        let y: number;
        let z: number;
        let s: number;
        if (t) {
          const a = k * 4;
          const b = a + 4;
          // Keys are a thirtieth of a second apart, so a straight blend between them is as good as the arc.
          const near = (t[a] as number) * (t[b] as number) + (t[a + 1] as number) * (t[b + 1] as number) + (t[a + 2] as number) * (t[b + 2] as number) + (t[a + 3] as number) * (t[b + 3] as number) < 0 ? -u : u;
          x = (t[a] as number) * (1 - u) + (t[b] as number) * near;
          y = (t[a + 1] as number) * (1 - u) + (t[b + 1] as number) * near;
          z = (t[a + 2] as number) * (1 - u) + (t[b + 2] as number) * near;
          s = (t[a + 3] as number) * (1 - u) + (t[b + 3] as number) * near;
        } else {
          x = rest[o] as number;
          y = rest[o + 1] as number;
          z = rest[o + 2] as number;
          s = rest[o + 3] as number;
        }
        if (j === hips) {
          if (sin !== 0) {
            const qx = cos * x + ux * s + uy * z - uz * y;
            const qy = cos * y + uy * s + uz * x - ux * z;
            const qz = cos * z + uz * s + ux * y - uy * x;
            s = cos * s - ux * x - uy * y - uz * z;
            x = qx;
            y = qy;
            z = qz;
          }
          if (wt > 0) add(over, 0, x, y, z, s, wt);
          if (w <= 0) continue;
        }
        add(sum, o, x, y, z, s, share);
      }
      higher += wt;
      if (w <= 0) continue;
      const h = m.hips;
      let px = home.x;
      let py = home.y;
      let pz = home.z;
      if (h) {
        const a = k * 3;
        px = (h[a] as number) * (1 - u) + (h[a + 3] as number) * u;
        py = (h[a + 1] as number) * (1 - u) + (h[a + 4] as number) * u;
        pz = (h[a + 2] as number) * (1 - u) + (h[a + 5] as number) * u;
        if (layer.pin) {
          // Only how high the hips are is kept.
          const rise = (px - home.x) * up.x + (py - home.y) * up.y + (pz - home.z) * up.z;
          px = home.x + up.x * rise;
          py = home.y + up.y * rise;
          pz = home.z + up.z * rise;
        } else if (sin !== 0) {
          const tx = 2 * (uy * pz - uz * py);
          const ty = 2 * (uz * px - ux * pz);
          const tz = 2 * (ux * py - uy * px);
          px += cos * tx + uy * tz - uz * ty;
          py += cos * ty + uz * tx - ux * tz;
          pz += cos * tz + ux * ty - uy * tx;
        }
      }
      hx += px * w;
      hy += py * w;
      hz += pz * w;
      total += w;
    }
    const left = Math.max(0, 1 - total);
    const bare = Math.max(0, 1 - higher);
    const scale = total > 1 ? 1 / total : 1;
    this.pelvis.position.set((hx + home.x * left) * scale, (hy + home.y * left) * scale, (hz + home.z * left) * scale);
    if (bare > 0) {
      const o = hips * 4;
      add(over, 0, rest[o] as number, rest[o + 1] as number, rest[o + 2] as number, rest[o + 3] as number, bare);
    }
    for (let j = 0; j < n; j++) {
      const o = j * 4;
      const short = above[j] ? bare : left;
      if (short > 0) add(sum, o, rest[o] as number, rest[o + 1] as number, rest[o + 2] as number, rest[o + 3] as number, short);
      const x = sum[o] as number;
      const y = sum[o + 1] as number;
      const z = sum[o + 2] as number;
      const s = sum[o + 3] as number;
      const length = Math.sqrt(x * x + y * y + z * z + s * s);
      if (length > 1e-9) (this.joints[j] as Bone).quaternion.set(x / length, y / length, z / length, s / length);
    }
    // The waist's own turn was measured from the hips its clips came with. Measure it from these ones.
    const waist = this.joints[model.waistJoint] as Bone;
    under.set(over[0] as number, over[1] as number, over[2] as number, over[3] as number).normalize();
    waist.quaternion.premultiply(under).premultiply(turn.copy(this.pelvis.quaternion).invert());
  }

  /**
   * Leans the body from its hip joints, with the back nearly straight, as people do. The captured takes hold
   * the hips upright and fold the trunk over at the waist instead: seen from the side the belly was gone, and
   * the chest and the small of the back stuck out. This tips the hips under the chest and spreads what is
   * left evenly up the back. The chest and the legs keep their turn, and the hip joints their place.
   */
  hinge(): void {
    const { turns, seat: middle, across } = this.model.back;
    const [low, mid, high] = this.spine as [Bone, Bone, Bone];
    const { pelvis } = this;
    chest.copy(low.quaternion).multiply(mid.quaternion).multiply(high.quaternion);
    bend.copy(turns[2]).invert().premultiply(chest);
    if (bend.w < 0) bend.set(-bend.x, -bend.y, -bend.z, -bend.w);
    const over = 2 * Math.atan2(bend.x * across.x + bend.y * across.y + bend.z * across.z, bend.w);
    // Somebody arched back keeps the hips where they are.
    const by = HINGE * Math.max(0, over);
    tipped.setFromAxisAngle(across, by);
    seat.copy(middle).applyQuaternion(pelvis.quaternion);
    pelvis.position.add(seat);
    pelvis.quaternion.multiply(tipped);
    pelvis.position.sub(seat.copy(middle).applyQuaternion(pelvis.quaternion));
    tipped.invert();
    this.legs.l.upper.quaternion.premultiply(tipped);
    this.legs.r.upper.quaternion.premultiply(tipped);
    bend.premultiply(tipped);
    first.identity().slerp(bend, FIRST).multiply(turns[0]);
    second.identity().slerp(bend, SECOND).multiply(turns[1]);
    low.quaternion.copy(first);
    mid.quaternion.copy(first.invert()).multiply(second);
    high.quaternion.copy(second.invert()).multiply(tipped).multiply(chest);
  }

  /**
   * Lets the hips down by up to `by` metres over feet that stay where they are, and as they are turned: that is
   * what a body with weight does as it stops, turns on its heel or lands. The knees bend, the hips go back a
   * little and the chest comes over them. Legs that are bent already have less to give. Call it on a fresh pose.
   */
  sink(by: number): void {
    if (by < 0.001) return;
    const { hipsUp: up, upright, knees, back } = this.model;
    const { pelvis } = this;
    let reach = 0;
    for (const side of SIDES) {
      const { upper, lower, end } = this.legs[side];
      const w = was[side];
      w.thigh.copy(pelvis.quaternion).multiply(upper.quaternion);
      w.calf.copy(w.thigh).multiply(lower.quaternion);
      w.foot.copy(w.calf).multiply(end.quaternion);
      w.hip.copy(upper.position).applyQuaternion(pelvis.quaternion).add(pelvis.position);
      w.knee.copy(lower.position).applyQuaternion(w.thigh).add(w.hip);
      w.ankle.copy(end.position).applyQuaternion(w.calf).add(w.knee);
      reach = Math.max(reach, w.hip.distanceTo(w.ankle) / (lower.position.length() + end.position.length()));
    }
    const part = Math.min(Math.max((reach - BENT) / (LONG - BENT), 0), 1);
    const down = by * part * part * (3 - 2 * part);
    // Which way the hips face: from the right one to the left, and upright.
    out.copy(back.across).applyQuaternion(pelvis.quaternion).cross(up).normalize();
    pelvis.position.addScaledVector(up, -down).addScaledVector(out, -down * SIT);
    tipped.copy(pelvis.quaternion).invert();
    for (const side of SIDES) {
      const { upper, lower, end } = this.legs[side];
      const w = was[side];
      const a = lower.position.length();
      const b = end.position.length();
      // From where the hip joint is now to where the ankle stays.
      seat.copy(upper.position).applyQuaternion(pelvis.quaternion).add(pelvis.position);
      along.copy(w.ankle).sub(seat);
      const d = Math.min(along.length(), (a + b) * 0.9999);
      along.normalize();
      // The knee stays in the plane it is bent in. Of a leg that is as good as straight, the thigh says which way that is.
      old.copy(w.knee).sub(w.hip);
      out.copy(knees[side]).applyQuaternion(w.thigh).multiplyScalar(0.02).add(old);
      out.addScaledVector(along, -out.dot(along)).normalize();
      const cos = (a * a + d * d - b * b) / (2 * a * d);
      const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
      next.copy(along).multiplyScalar(cos).addScaledVector(out, sin);
      w.thigh.premultiply(turn.setFromUnitVectors(old.normalize(), next));
      // The knee as it is now, and from there the shin.
      seat.addScaledVector(next, a);
      old.copy(w.ankle).sub(w.knee).normalize();
      next.copy(w.ankle).sub(seat).normalize();
      w.calf.premultiply(turn.setFromUnitVectors(old, next));
      upper.quaternion.copy(tipped).multiply(w.thigh);
      lower.quaternion.copy(w.thigh.invert()).multiply(w.calf);
      end.quaternion.copy(w.calf.invert()).multiply(w.foot);
    }
    out.copy(back.across).applyQuaternion(pelvis.quaternion).cross(up).normalize();
    const tip = Math.asin(Math.min(1, Math.max(0, old.copy(upright).applyQuaternion(pelvis.quaternion).dot(out))));
    const low = this.spine[0] as Bone;
    low.quaternion.premultiply(turn.setFromAxisAngle(back.across, down * BOW * Math.max(0, 1 - tip / BOWED)));
  }

  /** Bends a leg so that its ankle is at this place in the world, with the foot turned as it was and the knee the way it points. Call it on a body that is in its place. */
  stand(side: Hand, ankle: Vector3): void {
    const { upper, lower, end } = this.legs[side];
    worldTurn(end, under);
    out.copy(this.model.knees[side]).applyQuaternion(worldTurn(upper, turn));
    reach(upper, lower, end, ankle, out);
    setWorldTurn(end, under);
    settle(end);
  }

  /** Where a ball held in this hand would be, in world space. Call after `update`. */
  grip(hand: Hand, out: Vector3): Vector3 {
    const g = this.model.info.grips[hand];
    return out.set(g[0], g[1], g[2]).applyMatrix4(this.hands[hand].matrixWorld);
  }

  /** Where the current clip puts the ball, in world space. Only clips with a ball move it. Call after `update`. */
  ball(out: Vector3): Vector3 {
    return out.setFromMatrixPosition(this.ballBone.matrixWorld);
  }

  /** Where the hips are, in world space. Call after `update`. */
  hips(out: Vector3): Vector3 {
    return out.setFromMatrixPosition(this.pelvis.matrixWorld);
  }

  /** Frees what this one athlete holds on the graphics chip. The meshes and textures belong to the model. */
  dispose(): void {
    this.mixer?.stopAllAction();
    this.close.skeleton.dispose();
  }
}
