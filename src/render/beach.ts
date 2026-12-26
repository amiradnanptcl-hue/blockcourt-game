// The beach court: a painted slab on the sand, with the sea behind one basket and the promenade
// behind the other, a few minutes before the sun goes down. Its measurements are in beachPlan.ts,
// its sky in beachSky.ts, the sea in beachSea.ts and the ground in beachSand.ts. What stands round
// it is laid out in beachPlaces.ts, and who is watching in beachCrowd.ts. This puts them together and
// keeps them going. The sky, the sea and the court are there from the first frame, and the rest
// appears when it has been downloaded.
import {
  type BufferGeometry,
  Color,
  DataTexture,
  Group,
  type IUniform,
  LinearFilter,
  Mesh,
  NoColorSpace,
  RepeatWrapping,
  RGFormat,
  SRGBColorSpace,
  type Texture,
  Vector3,
} from "three";
import type { Banner } from "../levels/matchUp";
import type { LevelConfig } from "../levels/types";
import type { SimEvent } from "../sim/events";
import { HOOP_Z } from "../sim/match/court";
import type { MatchState } from "../sim/match/state";
import { ArenaCrowd } from "./arenaCrowd";
import { buildBulbs } from "./beachBulbs";
import { BEACH_LIFE, planBeachCrowd } from "./beachCrowd";
import { buildFar, type FarUniforms } from "./beachFar";
import { buildFlags } from "./beachFlags";
import { SUN, wayTo } from "./beachPlan";
import { AIR_CHUNK, WALL_SKY, WALL_SUN } from "./beachLight";
import { buildSand, buildSlab, type GroundUniforms, SHADE_CHUNK } from "./beachSand";
import { buildSea, seaPatterns } from "./beachSea";
import { buildSet, type SetUniforms } from "./beachSet";
import { buildSky, hazeOf, plainSky, SKY_CHUNK, softly } from "./beachSky";
import { CrowdMood } from "./crowdMood";
import { model, picture, uncounted } from "./downloads";
import { buildBirds, GULLS } from "./gulls";
import { Hoop } from "./hoop";
import { buildPalms, type PalmUniforms } from "./palms";
import type { Venue } from "./venue";
import { Walkers } from "./walkers";

const PICTURES = {
  sky: "beach_sky.webp",
  sand: "beach_sand.webp",
  marks: "arena_marks.webp",
  /** The light on the ground, and on all that stands on it. */
  shade: "beach_shade.webp",
  light: "beach_light.webp",
  /** What it is all covered in. */
  sheet: "beach_sheet.webp",
  planks: "beach_planks.webp",
  palm: "beach_palm.webp",
  /** The wheel, the pier and the boats. */
  far: "beach_far.webp",
  /** The people who watch are the arena's, and those who walk past have pictures of their own. */
  crowd: "arena_crowd.webp",
  walkers: "beach_walkers.webp",
} as const;
type Picture = keyof typeof PICTURES;
/** The seats, the bar and the rest in one file, and the three palms in another. */
const SET = "beach_set.glb";
const PALMS = "beach_palms.glb";
/** Pictures that are numbers and not colours. */
const NUMBERS: readonly Picture[] = ["marks", "shade", "light"];
/** What there is to download for the beach: every file that begins with one of these. */
export const BEACH_FILES = ["beach_", "arena_marks", "arena_crowd"] as const;
/** What the evening makes of the people, whose pictures were taken in white light. */
const EVENING = [1.12, 0.86, 0.74] as const;
/** The light on whoever walks past, with the sun behind those by the water. */
const ON_WALKERS = /* glsl */ `
uniform vec3 uSun;
${SHADE_CHUNK}
vec3 lightOn( vec2 at, vec2 way ) {
	vec2 open = openTo( at );
	return ${WALL_SUN} * ( 0.36 + 0.20 * dot( way, normalize( uSun.xz ) ) ) * open.x + ${WALL_SKY} * 0.80 * open.y + vec3( 0.08, 0.05, 0.05 )
		+ vec3( 0.42, 0.28, 0.20 ) * smoothstep( 20.0, 22.0, at.y ); // the lamps and the lit signs along the boardwalk
}`;

/** The shapes in a file, by name. */
async function shapes(file: string, more: (bytes: number) => void): Promise<Map<string, BufferGeometry>> {
  const all = new Map<string, BufferGeometry>();
  (await model(file, more)).scene.traverse((o) => {
    if (o instanceof Mesh) all.set(o.name, o.geometry as BufferGeometry);
  });
  return all;
}

/** What is downloaded for the beach. Kept across a lost graphics context, and sent to the chip afresh. */
export class BeachModel {
  private constructor(
    readonly pictures: Record<Picture, Texture>,
    readonly set: ReadonlyMap<string, BufferGeometry>,
    readonly palms: readonly BufferGeometry[],
  ) {}

  static async load(more = uncounted): Promise<BeachModel> {
    const names = Object.keys(PICTURES) as Picture[];
    const [set, palms, ...loaded] = await Promise.all([shapes(SET, more), shapes(PALMS, more), ...names.map((name) => picture(PICTURES[name], more))]);
    const pictures = {} as Record<Picture, Texture>;
    names.forEach((name, i) => {
      const one = loaded[i]!;
      one.colorSpace = NUMBERS.includes(name) ? NoColorSpace : SRGBColorSpace;
      if (name === "sky") softly(one);
      else if (name === "marks") one.format = RGFormat;
      else if (name === "sand" || name === "planks") one.wrapS = one.wrapT = RepeatWrapping;
      else if (name === "light") {
        // Every face has its own patch of it, side by side. A smaller copy would run one patch into the next.
        one.generateMipmaps = false;
        one.minFilter = LinearFilter;
      }
      pictures[name] = one;
    });
    return new BeachModel(pictures, set, [...palms.keys()].sort().map((name) => palms.get(name)!));
  }
}

/** One dot of one colour, to stand in for a picture that has not come yet. */
function dot(colour: string, solid: number): DataTexture {
  const c = new Color(colour);
  const byte = (v: number): number => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
  const t = new DataTexture(new Uint8Array([byte(c.r), byte(c.g), byte(c.b), solid]), 1, 1);
  t.colorSpace = SRGBColorSpace;
  t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

export class Beach implements Venue {
  readonly group = new Group();
  readonly hoops: readonly [Hoop, Hoop];
  readonly mood = new CrowdMood();
  private readonly crowd = new ArenaCrowd(planBeachCrowd(), EVENING);
  private readonly walkers: Walkers;
  private readonly sky: IUniform<Texture | null>;
  private readonly shared: GroundUniforms & SetUniforms & PalmUniforms & FarUniforms;

  constructor(
    look: LevelConfig,
    private readonly sharp: number,
    model: BeachModel | null,
    glow: number,
  ) {
    this.group.name = "beach";
    const plain = plainSky(look.light.skyTop, look.light.skyHorizon);
    this.sky = { value: plain };
    this.shared = {
      uTime: { value: 0 },
      uSun: { value: new Vector3(...wayTo(SUN)) },
      uTurn: { value: 1 },
      uHaze: { value: plain },
      uSand: { value: dot("#dcbb92", 128) },
      uField: { value: seaPatterns() },
      uMarks: { value: dot("#000000", 0) },
      uShade: { value: dot("#ffffff", 255) },
      uLight: { value: null },
      uSheet: { value: null },
      uPlanks: { value: null },
      uPalm: { value: null },
      uFar: { value: null },
    };
    const far = new Hoop(look.court, glow, false);
    far.group.position.z = -HOOP_Z;
    const near = new Hoop(look.court, glow, false);
    near.group.position.z = HOOP_Z;
    near.group.rotation.y = Math.PI;
    this.hoops = [far, near];
    const s = this.shared;
    this.walkers = new Walkers(BEACH_LIFE, { uniforms: { uSun: s.uSun, uShade: s.uShade, uHaze: s.uHaze }, light: ON_WALKERS, air: `${SKY_CHUNK}\n${AIR_CHUNK}` });
    this.group.add(buildSky(this.sky, s.uSun), buildSea(s), buildSand(s), buildSlab(s), buildBirds(s.uTime, GULLS), this.crowd.group, far.group, near.group);
    if (model) this.use(model);
  }

  /** It has all come: the pictures, and what stands round the court. */
  use(model: BeachModel): void {
    const { sky, sand, marks, shade, light, sheet, planks, palm, far, crowd, walkers } = model.pictures;
    const s = this.shared;
    this.sky.value?.dispose();
    this.sky.value = sky;
    s.uHaze.value = hazeOf(sky);
    const sharp = Math.min(8, this.sharp);
    for (const [slot, one, across] of [
      [s.uSand, sand, sharp],
      [s.uMarks, marks, sharp],
      [s.uShade, shade, 1],
      [s.uLight, light, 1],
      [s.uSheet, sheet, Math.min(4, sharp)],
      [s.uPlanks, planks, sharp],
      [s.uPalm, palm, 1],
      [s.uFar, far, 1],
    ] as const) {
      one.anisotropy = across;
      slot.value?.dispose();
      slot.value = one;
    }
    this.crowd.use(crowd);
    this.walkers.use(walkers);
    this.group.add(...buildSet(model.set, s), ...buildPalms(model.palms, s), buildFar(s), buildBulbs(s.uTime), buildFlags(model.set.get("flags")!, s), ...this.walkers.meshes);
  }

  textures(): Texture[] {
    const s = this.shared;
    const slots = [this.sky, s.uHaze, s.uSand, s.uField, s.uMarks, s.uShade, s.uLight, s.uSheet, s.uPlanks, s.uPalm, s.uFar];
    return [...slots.map((slot) => slot.value), this.crowd.picture, ...this.walkers.textures].filter((one) => one !== null);
  }

  dress(mine: Banner, theirs: Banner): void {
    this.crowd.dress(mine.fans, theirs.fans);
  }

  onEvent(e: SimEvent, s: MatchState, home: number): void {
    this.onReplay(e, s, home);
  }

  onReplay(e: SimEvent, s: MatchState, home: number): void {
    this.mood.saw(e, s, home);
  }

  hail(side: number): void {
    this.mood.scored(side, 3);
  }

  update(s: MatchState, dt: number, home: number): void {
    const u = this.shared;
    u.uTime.value = (u.uTime.value + dt) % 3600;
    // The logo in the middle is the right way up when the person attacks.
    u.uTurn.value = home === 0 ? 1 : -1;
    this.mood.follow(s, dt, home);
    this.crowd.update(this.mood, dt, home);
    this.walkers.update(dt);
  }
}
