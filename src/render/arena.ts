// The arena: the home of five a side. Its measurements are in arenaPlan.ts, its building in
// arenaShell.ts, its floor in arenaFloor.ts and what gives light in arenaScreens.ts. This puts
// them together, and keeps the screens, the clocks and the big scoreboard in step with the match.
// Only four pictures are downloaded. Everything else is worked out here, so the arena is there
// from the first frame and its pictures appear when they arrive.
import {
  Color,
  DataTexture,
  Group,
  type IUniform,
  Mesh,
  NoColorSpace,
  PlaneGeometry,
  RepeatWrapping,
  RGFormat,
  SRGBColorSpace,
  type Texture,
} from "three";
import { SIM_HZ } from "../sim/constants";
import { type Banner, bannersFor } from "../levels/matchUp";
import { DEFAULT_CLUBS } from "../levels/teams";
import { EventType, type SimEvent } from "../sim/events";
import { HOOP_Z } from "../sim/match/court";
import { MatchPhase, type MatchState } from "../sim/match/state";
import { CLOCK } from "../ui/labels";
import { ArenaCrowd } from "./arenaCrowd";
import { ClubStrips } from "./clubStrips";
import { type ArenaUniforms, floorMaterial, mirrorMaterial } from "./arenaFloor";
import { ArenaHoop } from "./arenaHoop";
import { FLOOR_X, FLOOR_Z } from "./arenaPlan";
import { type BoardFacts, BigScreen, buildGlow, buildScreens } from "./arenaScreens";
import { buildShell } from "./arenaShell";
import { ahead, CrowdMood, HOME, isLate } from "./crowdMood";
import { planCrowd } from "./crowdSeats";
import { picture, uncounted } from "./downloads";
import { Flashes } from "./flashes";
import { LedShow, Strip } from "./ledShow";
import type { Venue } from "./venue";

const PICTURES = ["wood", "marks", "led", "crowd"] as const;
type Picture = (typeof PICTURES)[number];

/** Cameras in the stands. */
const CAMERAS = 560;
/** Seconds the light round the glass stays on. */
const BUZZ = 1.6;

/** The arena's downloaded pictures. Kept across a lost graphics context, and sent to the chip afresh. */
export class ArenaModel {
  private constructor(readonly pictures: Record<Picture, Texture>) {}

  static async load(more = uncounted): Promise<ArenaModel> {
    const loaded = await Promise.all(PICTURES.map((name) => picture(`arena_${name}.webp`, more)));
    const pictures = {} as Record<Picture, Texture>;
    PICTURES.forEach((name, i) => {
      const one = loaded[i]!;
      one.colorSpace = SRGBColorSpace;
      if (name === "wood") one.wrapS = one.wrapT = RepeatWrapping;
      if (name === "led") one.wrapS = RepeatWrapping;
      if (name === "marks") {
        // Two masks, not colours: the graphics chip keeps only the two.
        one.colorSpace = NoColorSpace;
        one.format = RGFormat;
      }
      pictures[name] = one;
    });
    return new ArenaModel(pictures);
  }
}

/** One dot of one colour, to stand in for a picture that has not come yet. */
function dot(colour: string, solid: number): DataTexture {
  const c = new Color(colour);
  const byte = (v: number): number => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
  const t = new DataTexture(new Uint8Array([byte(c.r), byte(c.g), byte(c.b), solid]), 1, 1);
  t.colorSpace = SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export class Arena implements Venue {
  readonly group = new Group();
  /** The basket at z = -HOOP_Z, then the one at z = +HOOP_Z. */
  readonly hoops: readonly [ArenaHoop, ArenaHoop];
  private readonly shared: ArenaUniforms;
  /** What the people in the stands feel: they are drawn from it, and heard from it. */
  readonly mood = new CrowdMood(true);
  private readonly crowd: ArenaCrowd;
  private readonly flashes: Flashes;
  private wasOver = false;
  private readonly show = new LedShow();
  private readonly strips = new ClubStrips();
  private readonly screen = new BigScreen();
  private readonly shot: IUniform<number> = { value: 24 };
  private readonly game: IUniform<number> = { value: 0 };
  private readonly buzz: IUniform<number> = { value: 0 };
  private sinceBuzz = 99;
  private readonly facts: BoardFacts;

  constructor(
    private readonly sharp: number,
    model: ArenaModel | null,
    /** For somebody who has asked for less motion nothing flashes. */
    calm = false,
  ) {
    this.group.name = "arena";
    const [mine, theirs] = bannersFor(DEFAULT_CLUBS, 0);
    this.facts = { home: mine, away: theirs, homeScore: 0, awayScore: 0, seconds: 0, period: "" };
    this.strips.show(mine, theirs);
    const people = planCrowd();
    this.crowd = new ArenaCrowd(people);
    this.flashes = new Flashes(people, CAMERAS);
    this.flashes.mesh.visible = !calm;
    this.shared = {
      uTime: { value: 0 },
      uShow: { value: Strip.Brand },
      uNext: { value: Strip.Brand },
      uWipe: { value: 0 },
      uRibbon: { value: Strip.Ribbon },
      uGlow: { value: 1 },
      uTurn: { value: 1 },
      uLed: { value: dot("#0a1626", 255) },
      uClubs: { value: this.strips.texture },
      uWood: { value: dot("#c89058", 255) },
      uMarks: { value: dot("#000000", 0) },
    };
    const flat = new PlaneGeometry(2 * FLOOR_X, 2 * FLOOR_Z).rotateX(-Math.PI / 2);
    const mirror = new Mesh(flat, mirrorMaterial(this.shared));
    mirror.renderOrder = -3;
    const floor = new Mesh(flat, floorMaterial(this.shared));
    floor.renderOrder = -1;
    floor.receiveShadow = true;
    floor.name = "arena floor";
    this.group.add(buildShell(), buildScreens(this.shared), this.crowd.group, this.flashes.mesh, this.screen.group, mirror, floor);

    const clock = { shot: this.shot, game: this.game, buzz: this.buzz };
    const far = new ArenaHoop(clock, this.shared.uMarks);
    const near = new ArenaHoop(clock, this.shared.uMarks);
    [far, near].forEach((hoop, i) => {
      const z = i === 0 ? -HOOP_Z : HOOP_Z;
      const turn = i === 0 ? 0 : Math.PI;
      for (const part of [hoop.group, hoop.mirror]) {
        part.position.z = z;
        part.rotation.y = turn;
      }
      hoop.mirror.renderOrder = -2;
      this.group.add(hoop.group, hoop.mirror);
    });
    this.hoops = [far, near];
    const glow = buildGlow();
    glow.renderOrder = 3;
    this.group.add(glow);
    if (model) this.use(model);
  }

  /** The pictures have come. */
  use(model: ArenaModel): void {
    const slots = { wood: this.shared.uWood, marks: this.shared.uMarks, led: this.shared.uLed };
    for (const name of ["wood", "marks", "led"] as const) {
      const picture = model.pictures[name];
      picture.anisotropy = Math.min(name === "led" ? 4 : 8, this.sharp);
      slots[name].value?.dispose();
      slots[name].value = picture;
    }
    this.crowd.use(model.pictures.crowd);
  }

  /** What the renderer has to be given ahead of time, so that nothing stalls when it is first drawn. */
  textures(): Texture[] {
    const all = [this.shared.uWood.value, this.shared.uMarks.value, this.shared.uLed.value, this.strips.texture, this.crowd.picture];
    return all.flatMap((picture) => (picture ? [picture] : []));
  }

  dress(mine: Banner, theirs: Banner): void {
    this.facts.home = mine;
    this.facts.away = theirs;
    this.screen.due();
    this.strips.show(mine, theirs);
    this.crowd.dress(mine.fans, theirs.fans);
  }

  onEvent(e: SimEvent, s: MatchState, home: number): void {
    if (e.type === EventType.Score) this.show.scored(s.last.team === home ? Strip.Ours : Strip.Theirs, e.strength === 3);
    this.onReplay(e, s, home);
  }

  /** What a replay does over again: the people in the stands, and the light round the glass. */
  onReplay(e: SimEvent, s: MatchState, home: number): void {
    this.mood.saw(e, s, home);
    if (e.type === EventType.Buzzer) this.sinceBuzz = 0;
  }

  hail(side: number): void {
    this.show.scored(side === HOME ? Strip.Ours : Strip.Theirs, false);
    this.mood.scored(side, 3);
  }

  /** `cut` says that this is the first picture from a new place. */
  update(s: MatchState, dt: number, home: number, cut: boolean): void {
    if (cut) this.screen.due();
    const u = this.shared;
    u.uTime.value = (u.uTime.value + dt) % 1000;
    const seconds = Math.ceil(s.clock / SIM_HZ);
    // In the last seconds of a half the screens turn red.
    this.show.update(dt, isLate(s));
    const over = s.phase === MatchPhase.Over;
    if (over && !this.wasOver) {
      const winner = ahead(s, home);
      if (winner >= 0) this.show.won(winner === HOME ? Strip.Ours : Strip.Theirs);
    } else if (!over && this.wasOver) this.show.reset();
    this.wasOver = over;
    this.mood.follow(s, dt, home);
    this.crowd.update(this.mood, dt, home);
    this.flashes.update(this.mood.flash, dt);
    u.uShow.value = this.show.now;
    u.uNext.value = this.show.next;
    u.uWipe.value = this.show.wipe;
    u.uGlow.value = this.show.glow;
    // The logo in the middle is the right way up when the person attacks.
    u.uTurn.value = home === 0 ? 1 : -1;

    const shot = Math.ceil(s.shotClock / SIM_HZ);
    if (shot === 0 && this.shot.value > 0 && s.phase !== MatchPhase.Over) this.sinceBuzz = 0;
    // Nobody has to shoot any more.
    this.shot.value = over ? 0 : shot;
    this.game.value = seconds;
    this.sinceBuzz += dt;
    this.buzz.value = this.sinceBuzz < BUZZ ? 1 : 0;

    const f = this.facts;
    f.homeScore = s.score[home] ?? 0;
    f.awayScore = s.score[1 - home] ?? 0;
    f.seconds = seconds;
    f.period = s.phase === MatchPhase.Over ? CLOCK.over : s.phase === MatchPhase.Break ? CLOCK.half : s.half === 1 ? CLOCK.first : s.half === 2 ? CLOCK.second : CLOCK.extra;
    this.screen.show(f, dt);
  }
}
