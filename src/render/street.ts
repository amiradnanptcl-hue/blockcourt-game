// The street court: a corner playground in New York, or in a neighbourhood that could be there, an
// hour before the sun goes. Behind one basket an avenue runs off between tall fronts, and behind the
// other a railway crosses over the street. Its measurements are in streetPlan.ts, the ground in
// streetGround.ts, what stands round it in streetSet.ts, and what drives past in streetTraffic.ts.
// This puts them together and keeps them going.
import { type BufferGeometry, Color, DataTexture, Group, type IUniform, LinearFilter, Mesh, NoColorSpace, RepeatWrapping, RGFormat, SRGBColorSpace, type Texture, Vector3 } from "three";
import type { Banner } from "../levels/matchUp";
import type { LevelConfig } from "../levels/types";
import type { SimEvent } from "../sim/events";
import { HOOP_Z } from "../sim/match/court";
import type { MatchState } from "../sim/match/state";
import { ArenaCrowd } from "./arenaCrowd";
import { buildSky, hazeOf, plainSky, SKY_CHUNK, softly } from "./beachSky";
import { CrowdMood } from "./crowdMood";
import { model, picture, uncounted } from "./downloads";
import { buildBirds, PIGEONS } from "./gulls";
import { Hoop } from "./hoop";
import { buildMatchCourt } from "./matchCourt";
import { StreetCars } from "./streetCars";
import { planStreetCrowd, STREET_LIFE } from "./streetCrowd";
import { buildSteam, type LampAt, StreetLights } from "./streetGlow";
import { buildLot, buildPavement, SHADE_CHUNK, type StreetUniforms } from "./streetGround";
import { STREET_AIR, WALL_SKY, WALL_SUN } from "./streetLight";
import { buildStreetSet, type StreetSetUniforms } from "./streetSet";
import type { Venue } from "./venue";
import { disposeTree } from "./view";
import { type Place, Walkers } from "./walkers";

const PICTURES = {
  sky: "street_sky.webp",
  /** The grain of the ground. */
  grain: "street_ground.webp",
  marks: "arena_marks.webp",
  /** The light on the ground, and on all that stands on it. */
  shade: "street_shade.webp",
  light: "street_light.webp",
  /** What it is all covered in, what has holes in it, the painting on the wall and the cage's wire. */
  sheet: "street_sheet.webp",
  cut: "street_cut.webp",
  wall: "street_wall.webp",
  wire: "street_wire.webp",
  /** Those who watch are the arena's people, and those who walk past have pictures of their own. */
  crowd: "arena_crowd.webp",
  walkers: "street_walkers.webp",
} as const;
type Picture = keyof typeof PICTURES;
const SET = "street_set.glb";
/** Pictures that are numbers and not colours. */
const NUMBERS: readonly Picture[] = ["grain", "marks", "shade", "light"];
/** What there is to download for the street: every file that begins with one of these. */
export const STREET_FILES = ["street_", "arena_marks", "arena_crowd"] as const;
/** What the late sun makes of the people who watch, whose pictures were taken in white light. */
const AFTERNOON = [1.16, 0.95, 0.76] as const;
/** The light on whoever walks past: it changes as they come out of the shade of a house. */
const ON_WALKERS = /* glsl */ `
uniform vec3 uSun;
${SHADE_CHUNK}
vec3 lightOn( vec2 at, vec2 way ) {
	vec2 open = openTo( at );
	return ${WALL_SUN} * ( 0.36 + 0.22 * dot( way, normalize( uSun.xz ) ) ) * open.x + ${WALL_SKY} * 0.62 * open.y + vec3( 0.07, 0.06, 0.05 );
}`;

/** What the street's file says about itself. */
interface StreetInfo {
  lamps: LampAt[];
  wires: number[][][];
}

/** What is downloaded for the street. Kept across a lost graphics context, and sent to the chip afresh. */
export class StreetModel {
  private constructor(
    readonly pictures: Record<Picture, Texture>,
    readonly shapes: ReadonlyMap<string, BufferGeometry>,
    readonly info: StreetInfo,
  ) {}

  static async load(more = uncounted): Promise<StreetModel> {
    const names = Object.keys(PICTURES) as Picture[];
    const [set, ...loaded] = await Promise.all([model(SET, more), ...names.map((name) => picture(PICTURES[name], more))]);
    const shapes = new Map<string, BufferGeometry>();
    set.scene.traverse((o) => {
      if (o instanceof Mesh) shapes.set(o.name, o.geometry as BufferGeometry);
    });
    const pictures = {} as Record<Picture, Texture>;
    names.forEach((name, i) => {
      const one = loaded[i]!;
      one.colorSpace = NUMBERS.includes(name) ? NoColorSpace : SRGBColorSpace;
      if (name === "sky") softly(one);
      else if (name === "marks") one.format = RGFormat;
      else if (name === "grain" || name === "wire") one.wrapS = one.wrapT = RepeatWrapping;
      else if (name === "light") {
        // Every face has its own patch of it, side by side. A smaller copy would run one patch into the next.
        one.generateMipmaps = false;
        one.minFilter = LinearFilter;
      }
      pictures[name] = one;
    });
    return new StreetModel(pictures, shapes, (set.asset as { extras: StreetInfo }).extras);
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

/** The street itself, without the baskets and the people: also what the shooting drill and the proof page stand in. */
export class StreetPlace {
  readonly group = new Group();
  private readonly sky: IUniform<Texture | null>;
  private readonly shared: StreetUniforms & StreetSetUniforms;
  private cars: StreetCars | null = null;
  private lights: StreetLights | null = null;
  private readonly walkers: Walkers;
  /** A painted court to stand on until the street has come. */
  private plain: Group | null;

  constructor(
    look: LevelConfig,
    private readonly sharp: number,
    model: StreetModel | null,
  ) {
    this.group.name = "street";
    const plain = plainSky(look.light.skyTop, look.light.skyHorizon);
    this.sky = { value: plain };
    this.shared = {
      uTime: { value: 0 },
      uSun: { value: new Vector3(...look.light.sunFrom).normalize() },
      uTurn: { value: 1 },
      uHaze: { value: plain },
      uGrain: { value: dot("#808080", 255) },
      uMarks: { value: dot("#000000", 0) },
      uShade: { value: dot("#ffffff", 255) },
      uSheet: { value: null },
      uCut: { value: null },
      uWall: { value: null },
      uWire: { value: null },
      uLight: { value: null },
    };
    const where: Place = { uniforms: { uSun: this.shared.uSun, uShade: this.shared.uShade, uHaze: this.shared.uHaze }, light: ON_WALKERS, air: `${SKY_CHUNK}\n${STREET_AIR}` };
    this.walkers = new Walkers(STREET_LIFE, where);
    this.plain = model ? null : buildMatchCourt(look.court, sharp);
    this.group.add(buildSky(this.sky, this.shared.uSun));
    if (this.plain) this.group.add(this.plain);
    if (model) this.use(model);
  }

  /** It has all come. */
  use(model: StreetModel): void {
    const { sky, grain, marks, shade, light, sheet, cut, wall, wire } = model.pictures;
    const s = this.shared;
    this.sky.value?.dispose();
    this.sky.value = sky;
    s.uHaze.value = hazeOf(sky);
    const sharp = Math.min(8, this.sharp);
    for (const [slot, one, across] of [
      [s.uGrain, grain, sharp],
      [s.uMarks, marks, sharp],
      [s.uShade, shade, 1],
      [s.uLight, light, 1],
      [s.uSheet, sheet, Math.min(4, sharp)],
      [s.uCut, cut, Math.min(2, sharp)],
      [s.uWall, wall, Math.min(4, sharp)],
      [s.uWire, wire, sharp],
    ] as const) {
      one.anisotropy = across;
      slot.value?.dispose();
      slot.value = one;
    }
    if (this.plain) {
      this.group.remove(this.plain);
      disposeTree(this.plain);
      this.plain = null;
    }
    this.walkers.use(model.pictures.walkers);
    this.cars = new StreetCars(model.shapes, s);
    this.lights = new StreetLights(model.info.lamps);
    this.group.add(
      buildLot(model.shapes.get("lot")!, s),
      buildPavement(model.shapes.get("ground")!, s),
      ...buildStreetSet(model.shapes, model.info.wires, s),
      ...this.cars.meshes,
      ...this.walkers.meshes,
      this.lights.mesh,
      buildSteam(s.uTime, s.uGrain),
      buildBirds(s.uTime, PIGEONS),
    );
    this.lights.update(0);
  }

  textures(): Texture[] {
    const s = this.shared;
    const slots = [this.sky, s.uHaze, s.uGrain, s.uMarks, s.uShade, s.uLight, s.uSheet, s.uCut, s.uWall, s.uWire];
    return [...slots.map((slot) => slot.value), ...this.walkers.textures].filter((one) => one !== null);
  }

  /** `turn` is 1, or -1 when the logo in the middle is to be the right way up for somebody who plays the other way. */
  update(dt: number, turn = 1): void {
    const u = this.shared;
    u.uTime.value = (u.uTime.value + dt) % 3600;
    u.uTurn.value = turn;
    if (!this.cars) return;
    this.cars.update(dt);
    this.lights?.update(this.cars.traffic.time);
    this.walkers.update(dt);
  }
}

export class Street implements Venue {
  readonly group = new Group();
  readonly hoops: readonly [Hoop, Hoop];
  readonly mood = new CrowdMood();
  private readonly place: StreetPlace;
  private readonly crowd = new ArenaCrowd(planStreetCrowd(), AFTERNOON);

  constructor(look: LevelConfig, sharp: number, model: StreetModel | null, glow: number) {
    this.group.name = "street court";
    this.place = new StreetPlace(look, sharp, model);
    const far = new Hoop(look.court, glow);
    far.group.position.z = -HOOP_Z;
    const near = new Hoop(look.court, glow);
    near.group.position.z = HOOP_Z;
    near.group.rotation.y = Math.PI;
    this.hoops = [far, near];
    this.group.add(this.place.group, this.crowd.group, far.group, near.group);
    if (model) this.crowd.use(model.pictures.crowd);
  }

  use(model: StreetModel): void {
    this.place.use(model);
    this.crowd.use(model.pictures.crowd);
  }

  textures(): Texture[] {
    const people = this.crowd.picture;
    return people ? [...this.place.textures(), people] : this.place.textures();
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
    // The logo in the middle is the right way up when the person attacks.
    this.place.update(dt, home === 0 ? 1 : -1);
    this.mood.follow(s, dt, home);
    this.crowd.update(this.mood, dt, home);
  }
}
