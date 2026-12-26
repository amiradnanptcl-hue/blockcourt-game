// The pictures between play. While a match is played the camera is the match camera's
// (matchCamera.ts) and nobody else's. Behind the menu, as the teams are chosen, as a match opens, at
// half time and once it is won, a director takes it: courtside, before the two captains, up under the
// roof, in front of whoever won. The match goes on underneath whatever is shown, and nothing here can
// change it.
import { MathUtils, Matrix4, type PerspectiveCamera, Quaternion, Vector3 } from "three";
import { BACKBOARD_FACE_Z, RIM_HEIGHT, SIM_HZ } from "../sim/constants";
import { attackSign, HOOP_Z } from "../sim/match/court";
import { MatchPhase, type MatchState, Play } from "../sim/match/state";
import { START_TICKS, WALK_MOST, WALK_SETTLE, WALK_STROLL } from "../sim/match/tuning";
import type { Clear } from "../ui/clear";
import { CUBE } from "./arenaPlan";
import { HANGS, SEEN_FROM } from "./ballShow";
import { type Setting, settingFor } from "./faceOff";
import { FACING } from "./podium";
import { type Highlight, Roll } from "./replay";
import { Star } from "./star";

/** What the page is showing: a match being played, the menu, a match about to begin, who won, a replay, the two teams to choose from, the cup being handed over, or the ball to pick. */
export const Take = { Play: 0, Menu: 1, Opening: 2, Winners: 3, Replay: 4, Teams: 5, Crown: 6, Ball: 7 } as const;
export type Take = (typeof Take)[keyof typeof Take];
/** A team or a ball is chosen from the picture of it, the cup is what it was all for, and behind the menu the match camera would have the players under the cards: these are there for somebody who has asked for less motion as well. They stand still for them. */
const FOR_ALL: readonly Take[] = [Take.Menu, Take.Teams, Take.Crown, Take.Ball];

const Shot = { Side: 0, End: 1, Wide: 2 } as const;
type Shot = (typeof Shot)[keyof typeof Shot];
/** Behind the menu, one after another: which kind, and from which side of the court. */
const MENU: readonly { shot: Shot; side: number }[] = [
  { shot: Shot.Side, side: 1 },
  { shot: Shot.End, side: -1 },
  { shot: Shot.Wide, side: 1 },
  { shot: Shot.Side, side: -1 },
  { shot: Shot.End, side: 1 },
  { shot: Shot.Wide, side: -1 },
];
/** Each is held for at least this long, in seconds. After that it goes at the next stop or turn in the play, and at the latest by the second. */
const LEAST = 5.5;
const MOST = 11;

/** For somebody who has asked for less motion it has one seat at the side of the court, and does no more than turn its head: how far out that is, how softly it turns, and how far off everything is taken to be. */
const SEAT = { out: 11.2, follow: 1.5, far: 12.5 };
/** Courtside: how far out and how high it stands, how far it trails the play, and how many metres from top to bottom it shows. */
const SIDE = { out: 11.2, up: 1.5, trail: 1.7, share: 0.8, tall: 3.5 };
/** Behind the baseline, low, off to one side of the basket. */
const END = { out: 4.3, up: 1.2, back: 12.9, tall: 3.3 };
/** Up in the corner, going slowly round. */
const WIDE = { x: 11.4, z: 15, up: 9.2, from: 0.72, turn: 0.016, tall: 4.8 };
/** How fast it follows the ball, and how far up and down it does. */
const FOLLOW = 3.4;
const LOW = 1.05;
const HIGH = 2.7;
/**
 * Under the name of the game there is only a window as low as this, as a share of the picture. The men round the ball
 * fill it: so much less of everything else is shown than there would be room for, and it looks partly at the ball and
 * partly at the middle of those within some metres of it. It looks from as high as their heads are. That way all heads
 * are on one line, however near or far, and that line is under the letters and not behind them.
 */
const WINDOW = 0.25;
const TIGHT = { tall: 0.78, up: 2.02, low: 1.15, high: 1.35, men: 0.45, near: 4.2, corner: { x: 11.2, z: 13.8, tall: 3.6 } };

/** The board under the roof: from how far, how high, and how much closer it moves each second. Its foot is this far down the picture: under it the page says what match this is. */
const BOARD = { back: 15.9, up: 13.4, push: 0.45, foot: 0.45 };
/** The share of the picture's width, and of its height, that the board fills at most. */
const BOARD_WIDE = 0.62;
const BOARD_TALL = 0.32;
/** Out of doors there is no such board. The whole court from above one corner stands in for it. */
const STREET = { x: 8.6, up: 8.8, z: 13.4, push: 0.4, tall: 12 };
/** A match opens on that for this long, and takes this long to come down from it, in seconds. */
const OPEN_HOLD = 0.9;
const CRANE = 2.1;
const OPEN = OPEN_HOLD + CRANE;
/** It is down this long before the ball is in play. */
const SPARE = 0.12;
/** At half time it waits this long, to see the last of the half where it happened. */
const BREAK_AFTER = 0.9;

/** Whoever won it: how far in front, how high, and how many metres from top to bottom. */
const HERO = { far: 4.1, at: 1.5, tall: 1.5, sway: 0.16, every: 13, follow: 6 };
/** From in front of them, so far round to either side, in radians, and so far off: it comes nearer before it goes further round, for their face is to be seen. In a crowd it goes up and looks over the heads. */
const HERO_FROM: readonly number[] = [0.3, -0.3, 0, 0.62, -0.62, 1, -1];
const HERO_FAR: readonly number[] = [4.1, 3.3];
const HERO_UP: readonly number[] = [1.4, 3];
/** It goes to and fro in front of them. The view is to be clear from either end of that and from the middle. */
const TO_AND_FRO: readonly number[] = [-1, 0, 1];
/**
 * Whoever stands in the first part of the way from the lens to what it looks at is a wall in the picture, from top to
 * bottom of it, however little of them is in it. That part is this share of the way, and they reach so far to either
 * side, in metres.
 */
const WALL = { part: 0.6, reach: 0.5 };
/** So much of them in it does no harm, in metres. What there is beyond that counts for so many times as much as how near somebody is to the line of sight. */
const WALL_FREE = 0.1;
const WALL_COUNTS = 5;
/**
 * Whoever is still in this share of the way to the winner is not drawn at all. They would be a giant beside them, and
 * with their arms flung out fill a third of the picture.
 */
const GIANT = 0.7;
/** The same for a scorer. There everybody is on the move, and whoever walks by fills all of it: only those beside and behind the scorer stay, and the face is seen from in front. */
const PASSER = 0.85;
/**
 * Whoever has just scored, from in front and from below as they come back up the court: how far, how
 * high, what height it looks at, and how many metres it shows from top to bottom and across. The page
 * has its say in the lowest part of the picture.
 */
const STAR = { at: 1.62, up: 1.2, tall: 1.3, wide: 0.8, bottom: 0.76, sway: 0.09, every: 2.3, turn: 5, leap: 0.85, quick: 16 };
/** From straight in front of them or this far round, in radians, and this far off, wherever nobody comes between, as far as can be told these many seconds ahead. */
const STAR_FROM: readonly number[] = [0.32, -0.32, 0.05, 0.62, -0.62, 0.95, -0.95, 1.25, -1.25];
const STAR_FAR: readonly number[] = [3, 2.3];
const STAR_AHEAD: readonly number[] = [0, 0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4];
/** With somebody in the way for more than this share of the time, from wherever it stands, it does not go. */
const TOO_MANY = 0.3;
/**
 * A cup is handed over: first close to it, then from low down the captain with his whole team. Metres and seconds.
 * `wide` is what has to be in the picture from side to side, and `under` how low it reaches.
 */
const CROWN = {
  near: { far: 2.4, up: 1.22, wide: 0.7, under: 0.84 },
  team: { far: 5.2, up: 0.88, wide: 2.16, under: -0.05 },
  leaves: 1.05,
  there: 2.7,
  /** What is above it all: his head at first, and then the ball of the cup, by how far up that is. */
  head: 2.02,
  cup: 1.62,
  lift: 1.16,
  /** On the way it is nearer to the camera than at either end. */
  round: 0.16,
  sway: 0.06,
  every: 13,
};
/** The two captains: how far in front of them, how high, and how far it goes from side to side, in metres, in how many seconds. */
const PAIR = { far: 4.4, up: 1.42, sway: 0.14, every: 11 };
/** The ball to pick: how far in front of it, how high, how many metres it shows from top to bottom and across, and how far it goes round to either side, in radians, in how many seconds. */
const SHOWN = { far: 1.55, up: 1.24, tall: 0.44, wide: 0.42, sway: 0.035, every: 13 };
/** How high a face is, and the top of a tall head. */
const FACE = 1.8;
const HEADS = 2.05;
/** Nobody this close to the line of sight is in the way, in metres. */
const IN_THE_WAY = 0.7;
/** Somebody this close to it is. After this many seconds of that it goes to a better place. */
const BLOCKED = 0.4;
const BLOCKED_FOR = 0.5;
/** With nobody closer to it than this the view of a winner is clear enough. */
const CLEAR = 0.5;

/**
 * A replay is taken from the floor, close by and looking up. At the ring: how far round from straight
 * in front of it, in radians, how far from it, and what that place has against it. The photographers
 * sit beyond the baseline, and nobody plays there.
 */
const RING_UP = 0.95;
const RING_FROM: readonly (readonly [turn: number, far: number, cost: number])[] = [
  [1.4, 5, 0],
  [1.8, 5, 0.04],
  [2.02, 5.3, 0.06],
  [1.5, 8.3, 0.16],
  [0.96, 5, 0.12],
  [0.55, 5.2, 0.4],
];
/** A block, from any side there is floor on, close by or from further off. */
const SWAT = { up: 1.25, ways: 8, x: 10.8, z: 14.4 };
const SWAT_FROM: readonly (readonly [far: number, cost: number])[] = [
  [4.5, 0],
  [7, 0.14],
];
/**
 * A long shot is taken by two. One is in front of whoever takes it: under the basket, or nearer, round
 * from the way to the ring by so much. This many steps after the ball has left the hand the other takes
 * over, behind their shoulder, with the ring in its picture for as long as the ball is in the air.
 */
const SWAP = 9;
const UNDER = { out: 2.9, behind: 1.75, up: 1.05 };
const FRONT: readonly (readonly [turn: number, far: number, cost: number])[] = [
  [0.7, 5.4, 0.04],
  [1.3, 5, 0.1],
];
const SHOULDER: readonly (readonly [back: number, out: number, up: number, cost: number])[] = [
  [2.9, 0.95, 1.95, 0],
  [3.7, 1.5, 2.9, 0.08],
];
/** If nobody has a better view of them from the front than this, the one behind takes all of it. */
const POOR = 0.4;
/** Until it is let go, the one behind has this much of whoever takes it in the picture: up to here, in metres. */
const HEAD = 2.25;
/** The narrowest lens it uses, in degrees, and the one behind: on a wide screen a ball thrown from far away would be out at the top before the lens had opened. */
const NARROWEST = 16;
const NARROWEST_FLIGHT = 20;
/** The one behind keeps the ball and the ring this far from the edges, as a share of half the picture, up and down and across. */
const WITHIN = 0.74;
const WITHIN_ACROSS = 0.68;
/** Metres from the top of the picture to the bottom: of a player, and of a player and the ring. */
const TALL = 3.3;
const TALL_RING = 4.4;
const TALL_BLOCK = 3.8;
/** On the way to the ring it looks this far ahead of the player at the most, so that they stay in a narrow picture. */
const AHEAD = 0.6;
/** And as if the player were no further from the ring than this by the time it goes in. Some have run off by then. */
const BY_RING = 1.2;
/** How closely it follows, how fast it takes in more and how fast less, and how much nearer and further round it comes meanwhile. */
const HOLD_ON = 14;
const WIDEN = 9;
const NARROW = 3;
const CREEP = 0.35;
const DRIFT = 0.055;
/** Somebody this close to the lens fills the picture, in metres, and counts for this much each time it is looked at. */
const CLOSE = 2.3;
const CLOSE_COST = 0.3;
/** Nobody is above this, so a line of sight that passes higher is clear. */
const OVERHEAD = 2.35;
/** It rather takes the next one from the other side. */
const SAME_SIDE = 0.22;
const WHOLE: Clear = { left: 0, top: 0, right: 1, bottom: 1 };

/** A place takes the whole of a replay, or a long shot up to when it is let go, or from there on. */
const Part = { Whole: 0, Hand: 1, Flight: 2 } as const;
type Part = (typeof Part)[keyof typeof Part];

interface Spot {
  x: number;
  y: number;
  z: number;
  cost: number;
  part: Part;
  /** Which side of the play it is on, 1 or -1. */
  side: number;
}
const SPOTS = 16;
const BOTH_SIDES: readonly number[] = [1, -1];

const BOARD_Z = HOOP_Z - BACKBOARD_FACE_Z;
const UP = new Vector3(0, 1, 0);

const eye = new Vector3();
const aim = new Vector3();
const toBall = new Vector3();
const toRing = new Vector3();
const across = new Vector3();
const way = new Quaternion();
const matrix = new Matrix4();

/** Where everybody is, for `clearance`: now, or on their way back to their marks. */
const placeX = new Float64Array(10);
const placeZ = new Float64Array(10);

/** Puts down where everybody will be `soon`, in seconds, if they go straight to their marks at the pace that gets them there in time. */
function place(s: MatchState, soon: number): void {
  const left = Math.max(s.phaseT - WALK_SETTLE, 1) / SIM_HZ;
  for (let i = 0; i < s.players.length; i++) {
    const p = s.players[i];
    if (!p) continue;
    const far = Math.hypot(p.markX - p.x, p.markZ - p.z);
    const share = soon > 0 && far > 0.01 ? Math.min(1, (MathUtils.clamp(far / left, WALK_STROLL, WALK_MOST) * soon) / far) : 0;
    placeX[i] = p.x + (p.markX - p.x) * share;
    placeZ[i] = p.z + (p.markZ - p.z) * share;
  }
}

/** The player nearest to the straight line from the camera to a face, as how far they are from it. Whoever is `at` that end does not count, nor anyone who is left `out`, nor anyone it passes over. `place` first. */
function clearance(s: MatchState, fromX: number, fromY: number, fromZ: number, toX: number, toZ: number, at: number, out = 0): number {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const long = dx * dx + dz * dz;
  let least = 99;
  for (let i = 0; i < s.players.length; i++) {
    if (i === at || (out >> i) & 1) continue;
    const x = placeX[i] ?? 0;
    const z = placeZ[i] ?? 0;
    const k = MathUtils.clamp(((x - fromX) * dx + (z - fromZ) * dz) / long, 0, 1);
    if (fromY + (FACE - fromY) * k > HEADS) continue;
    least = Math.min(least, Math.hypot(x - fromX - dx * k, z - fromZ - dz * k));
  }
  return least;
}

/** Who is more than so many metres `before` somebody at x, z, on the side of a lens that looks at them from that direction, or behind the lens: one bit for each player. `place` first. */
function nearer(s: MatchState, x: number, z: number, angle: number, before: number, at: number): number {
  let all = 0;
  for (let i = 0; i < s.players.length; i++) {
    if (i !== at && ((placeX[i] ?? 0) - x) * Math.sin(angle) + ((placeZ[i] ?? 0) - z) * Math.cos(angle) > before) all |= 1 << i;
  }
  return all;
}

/**
 * How far somebody who stands right by the lens reaches into the picture from its side, in metres: nought when there is
 * nobody. The picture goes `left` and `right` so far, a metre from the lens. The rest is as for `clearance`.
 */
function walled(s: MatchState, fromX: number, fromY: number, fromZ: number, toX: number, toZ: number, left: number, right: number, at: number): number {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const far = Math.max(Math.hypot(dx, dz), 0.01);
  let most = 0;
  for (let i = 0; i < s.players.length; i++) {
    if (i === at) continue;
    const x = (placeX[i] ?? 0) - fromX;
    const z = (placeZ[i] ?? 0) - fromZ;
    const ahead = (x * dx + z * dz) / far;
    if (ahead < 0 || ahead > far * WALL.part || fromY + ((FACE - fromY) * ahead) / far > HEADS) continue;
    const beside = (z * dx - x * dz) / far;
    most = Math.max(most, WALL.reach + Math.min(beside + left * ahead, right * ahead - beside));
  }
  return most;
}

/** How much of a place is hidden from another by the players between: nought for none of it. Whoever is `at` it does not count. */
function hidden(s: MatchState, from: Readonly<Spot>, x: number, y: number, z: number, at: number): number {
  const dx = x - from.x;
  const dz = z - from.z;
  const long = Math.max(dx * dx + dz * dz, 0.01);
  let much = 0;
  for (let i = 0; i < s.players.length; i++) {
    const p = s.players[i];
    if (!p || i === at) continue;
    const k = ((p.x - from.x) * dx + (p.z - from.z) * dz) / long;
    if (k < -0.05 || k > 1.02 || from.y + (y - from.y) * k > OVERHEAD) continue;
    const off = Math.hypot(p.x - from.x - dx * k, p.z - from.z - dz * k);
    // Somebody right in front of the lens hides more than somebody by the ball.
    much += MathUtils.clamp((0.6 - off) / 0.35, 0, 1) * (1.6 - k);
  }
  return much;
}

/** How much of the picture is lost to somebody who stands right by the lens, looking towards x, z. */
function crowded(s: MatchState, from: Readonly<Spot>, x: number, z: number, at: number): number {
  const dx = x - from.x;
  const dz = z - from.z;
  const far = Math.max(Math.hypot(dx, dz), 0.01);
  let much = 0;
  for (let i = 0; i < s.players.length; i++) {
    const p = s.players[i];
    if (!p || i === at) continue;
    const ox = p.x - from.x;
    const oz = p.z - from.z;
    if ((ox * dx + oz * dz) / far > -0.4) much += MathUtils.clamp((CLOSE - Math.hypot(ox, oz)) / 0.6, 0, 1);
  }
  return much;
}

/** Whoever won it: the one who scored last if it was theirs, else the one the person steers. */
export function heroOf(s: MatchState): number {
  const by = s.last.by;
  if (s.last.kind === Play.Make && s.players[by]?.team === s.winner) return by;
  const steered = s.control[s.winner] ?? -1;
  return steered >= 0 ? steered : s.winner * s.size;
}

export class Director {
  /** The page writes here what it leaves clear. */
  readonly clear: Clear = { left: 0, top: 0, right: 1, bottom: 1 };
  /** Whether the last picture was the first of a new shot. */
  cut = false;
  /** Who is not to be drawn, one bit for each player: they are near the lens. Nobody is, but in the pictures of a winner and of a scorer. */
  out = 0;
  /** The player it is showing as the winner, or -1. */
  hero = -1;
  /** A replay is on its way. It would be a pity to go to the board at half time and then away from it again. */
  expecting = false;
  /** Whoever scores a big one is shown close by, if the page wants that. `me` is the person's team. */
  readonly star = new Star();
  closeUps = false;
  me = 0;
  /** How high the top of the scorer's head was in the last picture, in metres. They leap for joy. */
  crown = HEADS;
  /** How far up the cup is that is being handed over: 0 at the captain's chest, 1 over his head. */
  lift = 0;

  private take: Take = Take.Play;
  /** Seconds into this take, and into this shot. */
  private time = 0;
  private shotTime = 0;
  /** How much of the picture is its own: 1 is all of it, and at 0 it is the match camera's. */
  private own = 0;
  private fresh = true;
  private index = 0;
  /** The end of the court it is behind: the sign of its z. */
  private end = 1;
  private offence = -1;
  private fov = 60;
  /** How far down the picture what it looks at belongs, or -1 for the middle of what the page leaves clear. */
  private middle = -1;
  /** Seconds since half time began, or since it was over, and how long there is then to come down. */
  private pause = 0;
  private down = 0;
  /** What it is following, and which way the play is going, both smoothed. */
  private readonly track = new Vector3();
  private lean = 0;
  /** Which way the winner faces, smoothed, and how far round from that it stands. */
  private facing = 0;
  private from = 0;
  private far = 3;
  /** How far up it looks after a leap. */
  private rise = 0;
  private up = 1.4;
  private blocked = 0;
  /** What a replay is of, the basket it was at, and the places it could be taken from. */
  private of: Readonly<Highlight> | null = null;
  private sign = 1;
  private readonly spots: Spot[] = [];
  private spotCount = 0;
  private spot = 0;
  /** The one that takes over from it, or -1. */
  private then = -1;
  private side = 0;
  private shifted = false;
  private readonly setting: Setting = { half: 0, tall: 1, at: 1, all: false };

  constructor(
    private readonly camera: PerspectiveCamera,
    /** There is a roof, with a board hanging from it. */
    private readonly indoors: boolean,
    /** For somebody who has asked for less motion the match camera does nearly all of it. */
    readonly calm: boolean,
  ) {
    for (let i = 0; i < SPOTS; i++) this.spots.push({ x: 0, y: 0, z: 0, cost: 0, part: Part.Whole, side: 1 });
  }

  /** Whether any of the picture is its own, and whether all of it is. */
  get on(): boolean {
    return this.own > 0;
  }

  get whole(): boolean {
    return this.own >= 1;
  }

  /** Some of the picture at least is of whoever has just scored. */
  get starring(): boolean {
    return this.own > 0 && this.star.who >= 0;
  }

  /** It is taking a picture of the two captains, and they know it. */
  get posing(): boolean {
    return this.take === Take.Teams;
  }

  /** How far from the middle of the court each of the captains is to stand for that. */
  get apart(): number {
    return settingFor(this.clear, this.camera.aspect, this.setting).half;
  }

  /** The match has not begun and should wait: the picture is still on its way to it. */
  get holding(): boolean {
    return this.take === Take.Opening && !this.calm && this.time < OPEN + SPARE - START_TICKS / SIM_HZ;
  }

  show(take: Take): void {
    if (take === this.take && take !== Take.Opening) return;
    // A replay of the last shot of a half gives way to the board over the court, not to an empty floor.
    this.pause = this.take === Take.Replay && take === Take.Play ? BREAK_AFTER : 0;
    this.take = take;
    this.time = 0;
    this.fresh = true;
    this.down = 0;
    this.hero = -1;
  }

  /** Another match is on the court: whatever it was following is somewhere else now. */
  reset(): void {
    this.fresh = true;
    this.offence = -1;
    this.pause = 0;
    this.down = 0;
    this.star.drop();
  }

  /** A replay is about to begin. `play` is what it is of, by a player of `team`. Follow with `scout`. */
  roll(play: Readonly<Highlight>, team: number): void {
    this.take = Take.Replay;
    this.time = 0;
    this.fresh = true;
    this.of = play;
    this.sign = attackSign(play.kind === Roll.Block ? 1 - team : team);
    this.spotCount = 0;
    const { sign } = this;
    if (play.kind === Roll.Ring) {
      for (const [turn, far, cost] of RING_FROM) {
        for (const side of [1, -1]) this.offer(Part.Whole, side, side * far * Math.sin(turn), RING_UP, sign * (HOOP_Z - far * Math.cos(turn)), cost);
      }
    } else if (play.kind === Roll.Block) {
      for (const [far, cost] of SWAT_FROM) {
        for (let i = 0; i < SWAT.ways; i++) {
          const turn = ((i + 0.5) * 2 * Math.PI) / SWAT.ways;
          const x = play.x + far * Math.sin(turn);
          const z = play.z + far * Math.cos(turn);
          // Out of the seats, and not behind the basket.
          const bad = Math.abs(x) > SWAT.x || Math.abs(z) > SWAT.z || (Math.abs(z) > HOOP_Z && Math.abs(x) < 3);
          this.offer(Part.Whole, Math.sign(x), x, SWAT.up, z, cost + (bad ? 9 : 0));
        }
      }
    } else {
      const { fromX, fromZ } = play;
      const far = Math.max(Math.hypot(fromX, sign * HOOP_Z - fromZ), 0.1);
      // Which way it goes. To one side of that is a quarter turn round from it.
      const wx = -fromX / far;
      const wz = (sign * HOOP_Z - fromZ) / far;
      for (const side of [1, -1]) {
        for (const [back, out, up, cost] of SHOULDER) {
          this.offer(Part.Flight, side, fromX - wx * back + side * wz * out, up, fromZ - wz * back - side * wx * out, cost);
        }
        for (const [turn, away, cost] of FRONT) {
          const ahead = Math.cos(turn) * away;
          const out = side * Math.sin(turn) * away;
          this.offer(Part.Hand, side, fromX + wx * ahead + wz * out, UNDER.up, fromZ + wz * ahead - wx * out, cost);
        }
        const x = side * UNDER.out;
        const z = sign * (HOOP_Z + UNDER.behind);
        this.offer(Part.Hand, wz * (x - fromX) - wx * (z - fromZ) < 0 ? -1 : 1, x, UNDER.up, z, 0);
      }
    }
  }

  private offer(part: Part, side: number, x: number, y: number, z: number, cost: number): void {
    const spot = this.spots[this.spotCount];
    if (!spot) return;
    this.spotCount++;
    spot.part = part;
    spot.side = side;
    spot.x = MathUtils.clamp(x, -SWAT.x, SWAT.x);
    spot.y = y;
    spot.z = MathUtils.clamp(z, -SWAT.z, SWAT.z);
    spot.cost = cost;
    // From right behind the glass there is only the basket to see.
    if (part === Part.Hand && Math.abs(spot.z) > BOARD_Z && Math.abs(spot.x) < 1.6) spot.cost += 9;
  }

  /** The best of the places on one side of the play for this part of it. */
  private best(part: Part, side: number): number {
    let best = 0;
    let least = Infinity;
    for (let i = 0; i < this.spotCount; i++) {
      const o = this.spots[i];
      if (!o || o.part !== part || o.side !== side || o.cost >= least) continue;
      least = o.cost;
      best = i;
    }
    return best;
  }

  /** Settles where it is taken from. Two that take turns stay on the same side of it, or the ball would seem to turn round in the air. */
  private pick(far: boolean): void {
    let least = Infinity;
    let side = 1;
    for (const one of BOTH_SIDES) {
      const spot = this.best(far ? Part.Flight : Part.Whole, one);
      let cost = (this.spots[spot]?.cost ?? 9) + (one === this.side ? SAME_SIDE : 0);
      const front = far ? this.best(Part.Hand, one) : spot;
      const from = this.spots[front]?.cost ?? 9;
      if (far) cost += Math.min(from, POOR);
      if (cost >= least) continue;
      least = cost;
      side = one;
      const both = far && from < POOR;
      this.spot = both ? front : spot;
      this.then = both ? spot : -1;
    }
    this.side = side;
  }

  /** Looks at one moment of the play to come from each of the places, for who would be in the way. */
  scout(s: MatchState): void {
    const { of } = this;
    if (!of) return;
    const since = s.tick - of.at;
    const p = s.players[of.by];
    if (!p) return;
    const weight = since > -40 && since < 30 ? 0.12 : 0.03;
    for (let i = 0; i < this.spotCount; i++) {
      const spot = this.spots[i];
      if (!spot) continue;
      const shooter = spot.part === Part.Hand;
      if (spot.part !== Part.Whole && shooter !== s.tick < of.let + SWAP) continue;
      const atX = shooter ? p.x : of.kind === Roll.Ring ? p.x * 0.5 : s.ball.x;
      const atZ = shooter ? p.z : of.kind === Roll.Ring ? (p.z + this.sign * HOOP_Z) / 2 : s.ball.z;
      spot.cost += CLOSE_COST * crowded(s, spot, atX, atZ, of.by);
      if (of.kind === Roll.Ring) {
        spot.cost += weight * 0.5 * hidden(s, spot, 0, RIM_HEIGHT, this.sign * HOOP_Z, of.by);
        spot.cost += weight * 0.5 * hidden(s, spot, p.x, 1.4, p.z, of.by);
      } else if (shooter) spot.cost += weight * 2 * (hidden(s, spot, p.x, 1.5, p.z, of.by) + (this.past(spot, p.x, p.z) ? 1 : 0));
      else spot.cost += weight * hidden(s, spot, s.ball.x, s.ball.y, s.ball.z, of.by);
    }
  }

  /** Whether the foot of the basket stands between a place and x, z. */
  private past(from: Readonly<Spot>, x: number, z: number): boolean {
    if (from.x * x >= 0) return false;
    return this.sign * (from.z + ((z - from.z) * from.x) / (from.x - x)) > BOARD_Z + 0.3;
  }

  /** Straight to the match, for somebody who would rather play than watch. */
  skip(): void {
    if (this.take === Take.Opening) this.show(Take.Play);
    this.star.skip();
  }

  /** Whether the basket at z = sign * HOOP_Z stands between it and what it is looking at. */
  inTheWay(sign: number): boolean {
    const at = this.camera.position;
    return sign * at.z > BOARD_Z - 0.4 && Math.abs(at.x) < 1.6;
  }

  /** Called when the match camera has had its turn. Takes the picture over, or leaves it alone. */
  update(s: MatchState, alpha: number, dt: number): void {
    this.cut = false;
    this.time += dt;
    const was = this.own;
    const { star } = this;
    const { who } = star;
    star.update(s, this.me, this.closeUps && this.take === Take.Play && !this.calm);
    if (star.who >= 0 && who < 0) this.fresh = true;
    this.own = this.calm && !FOR_ALL.includes(this.take) ? 0 : this.choose(s, alpha, dt);
    if (this.own <= 0 || (this.take !== Take.Winners && star.who < 0)) this.out = 0;
    if (this.own <= 0) {
      this.cut = was >= 1;
      if (this.shifted) this.camera.clearViewOffset();
      this.shifted = false;
      return;
    }
    if (was <= 0) this.cut = true;
    this.point();
  }

  /** Works out where to be and what to look at, and returns how much of the picture that should be. */
  private choose(s: MatchState, alpha: number, dt: number): number {
    this.middle = -1;
    if (this.take === Take.Menu) {
      this.menu(s, alpha, dt);
      return 1;
    }
    if (this.take === Take.Replay) {
      this.again(s, alpha, dt);
      return 1;
    }
    if (this.take === Take.Teams) {
      this.pair();
      return 1;
    }
    if (this.take === Take.Crown) {
      this.crowning();
      return 1;
    }
    if (this.take === Take.Ball) {
      this.ball();
      return 1;
    }
    if (this.take === Take.Winners && s.winner >= 0) {
      this.winner(s, dt);
      return 1;
    }
    if (this.take === Take.Opening) {
      // A page that was away comes back to a match that has gone on without it, and joins it where it is.
      if (this.time >= OPEN || s.tick > START_TICKS) this.take = Take.Play;
      else {
        this.above(-attackSign(s.offence), this.time);
        return 1 - MathUtils.smootherstep(this.time, OPEN_HOLD, OPEN);
      }
    }
    if (s.phase === MatchPhase.Break) {
      this.pause += dt;
      if (this.expecting) this.pause = Math.min(this.pause, BREAK_AFTER - 0.01);
      this.down = 0;
      if (this.pause < BREAK_AFTER) return 0;
      // The second half begins with the other team's ball, so it waits at their end.
      this.above(-attackSign(1), this.pause - BREAK_AFTER);
      return 1;
    }
    if (this.pause > BREAK_AFTER) {
      // Down again, in time for the ball to come back into play.
      if (this.down === 0) {
        this.down = MathUtils.clamp(s.phaseT / SIM_HZ - 0.1, 0.4, CRANE);
        this.time = 0;
      }
      if (this.time < this.down && s.phase !== MatchPhase.Live) {
        this.above(this.end, this.pause - BREAK_AFTER + this.time);
        return 1 - MathUtils.smootherstep(this.time, 0, this.down);
      }
    }
    this.pause = 0;
    if (this.star.who < 0 || !this.close(s, alpha, dt)) return 0;
    return 1;
  }

  /** In front of whoever has just scored, near by, going back up the court with them. False if there is no good place for that. */
  private close(s: MatchState, alpha: number, dt: number): boolean {
    const p = s.players[this.star.who];
    if (!p) return false;
    const x = p.px + (p.x - p.px) * alpha;
    const z = p.pz + (p.z - p.pz) * alpha;
    const goesX = p.markX - p.x;
    const goesZ = p.markZ - p.z;
    // The way they are going, and for the last steps the way they went: the match has them look the other way by then, but they turn only once they are there.
    const ahead = goesX * goesX + goesZ * goesZ > 1 ? Math.atan2(goesX, goesZ) : this.fresh ? Math.atan2(p.fx, p.fz) : this.facing;
    if (this.fresh) {
      this.fresh = false;
      this.time = 0;
      this.facing = ahead;
      this.rise = Math.max(0, this.crown - HEADS);
      this.track.set(x, STAR.at, z);
      if (!this.unhidden(s, ahead)) {
        this.star.wait();
        return false;
      }
    }
    const turn = ahead - this.facing;
    this.facing += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-STAR.turn * dt));
    // Step by step with them. What little is smoothed is the way they step round the others.
    const k = 1 - Math.exp(-HOLD_ON * dt);
    this.track.x += (x + p.vx / HOLD_ON - this.track.x) * k;
    this.track.z += (z + p.vz / HOLD_ON - this.track.z) * k;
    const angle = this.facing + this.from + STAR.sway * Math.sin((this.time * 2 * Math.PI) / STAR.every);
    this.rise = MathUtils.damp(this.rise, Math.max(0, this.crown - HEADS), STAR.quick, dt);
    aim.copy(this.track);
    aim.y += this.rise * STAR.leap;
    eye.set(aim.x + Math.sin(angle) * this.far, STAR.up, aim.z + Math.cos(angle) * this.far);
    const down = STAR.bottom - this.clear.top;
    const all = Math.max(STAR.tall / down, STAR.wide / ((this.clear.right - this.clear.left) * this.camera.aspect));
    this.fov = MathUtils.radToDeg(2 * Math.atan(all / (2 * this.far)));
    return true;
  }

  /** Settles how far off and how far round from the way the scorer is going to stand, and who is not drawn, so that nobody comes between all the while. False if there is no such place. */
  private unhidden(s: MatchState, ahead: number): boolean {
    const { who } = this.star;
    let best = -Infinity;
    let hidden = 1;
    for (const far of STAR_FAR) {
      for (const off of STAR_FROM) {
        const angle = ahead + off;
        const outX = Math.sin(angle) * far;
        const outZ = Math.cos(angle) * far;
        // Everybody walks back up the court, and whoever comes near the lens on the way is not there from the first picture on.
        let out = 0;
        for (const soon of STAR_AHEAD) {
          place(s, soon);
          out |= nearer(s, placeX[who] ?? 0, placeZ[who] ?? 0, angle, far * (1 - PASSER), who);
        }
        let least = IN_THE_WAY;
        let bad = 0;
        for (const soon of STAR_AHEAD) {
          place(s, soon);
          const x = placeX[who] ?? 0;
          const z = placeZ[who] ?? 0;
          const clear = clearance(s, x + outX, STAR.up, z + outZ, x, z, who, out);
          least = Math.min(least, clear);
          if (clear < BLOCKED || Math.abs(x + outX) > SWAT.x || Math.abs(z + outZ) > SWAT.z) bad++;
        }
        bad /= STAR_AHEAD.length;
        // From straight ahead and not too near, if there is nothing else in it.
        const worth = least - 3 * bad - 0.4 * Math.abs(off) - 0.1 * (3 - far);
        if (worth <= best) continue;
        best = worth;
        hidden = bad;
        this.out = out;
        this.from = off;
        this.far = far;
      }
    }
    return hidden <= TOO_MANY;
  }

  /** How tall a picture has to be, in degrees, to show this many metres in the part that is clear, `far` metres away, and as many `wide`. */
  private lens(tall: number, far: number, wide = tall * 1.1): number {
    const c = this.clear;
    const down = Math.max(0.12, c.bottom - c.top);
    const across = Math.max(0.12, (c.right - c.left) * this.camera.aspect);
    const all = Math.max(tall / down, wide / across);
    return MathUtils.clamp(MathUtils.radToDeg(2 * Math.atan(all / (2 * far))), 20, 86);
  }

  private menu(s: MatchState, alpha: number, dt: number): void {
    const b = s.ball;
    const tight = this.clear.bottom - this.clear.top < WINDOW;
    let x = b.px + (b.x - b.px) * alpha;
    const y = MathUtils.clamp(b.py + (b.y - b.py) * alpha, tight ? TIGHT.low : LOW, tight ? TIGHT.high : HIGH);
    let z = b.pz + (b.z - b.pz) * alpha;
    if (tight) {
      let mx = 0;
      let mz = 0;
      let all = 0;
      for (const p of s.players) {
        const weight = Math.exp(-((p.x - x) ** 2 + (p.z - z) ** 2) / TIGHT.near ** 2);
        mx += p.x * weight;
        mz += p.z * weight;
        all += weight;
      }
      if (all > 0) {
        x += (mx / all - x) * TIGHT.men;
        z += (mz / all - z) * TIGHT.men;
      }
    }
    const goes = attackSign(s.offence);
    this.shotTime += dt;
    const turned = this.offence >= 0 && s.offence !== this.offence;
    this.offence = s.offence;
    const due = this.shotTime > MOST || (this.shotTime > LEAST && (turned || s.phase !== MatchPhase.Live));
    if (this.fresh || (due && !this.calm)) {
      if (!this.fresh) this.index = (this.index + 1) % MENU.length;
      this.fresh = false;
      this.cut = true;
      this.shotTime = 0;
      this.track.set(x, y, z);
      this.lean = goes;
      this.end = goes;
    } else {
      const k = 1 - Math.exp(-(this.calm ? SEAT.follow : FOLLOW) * dt);
      this.track.x += (x - this.track.x) * k;
      this.track.y += (y - this.track.y) * k * 0.5;
      this.track.z += (z - this.track.z) * k;
      this.lean = MathUtils.damp(this.lean, goes, 0.9, dt);
    }
    const { shot, side } = MENU[this.index] ?? { shot: Shot.Side, side: 1 };
    aim.copy(this.track);
    if (this.calm) {
      eye.set(SEAT.out, tight ? TIGHT.up : SIDE.up, 0);
      this.fov = this.lens(tight ? SIDE.tall * TIGHT.tall : SIDE.tall, SEAT.far);
      return;
    }
    let tall = SIDE.tall;
    if (shot === Shot.Side) eye.set(side * SIDE.out, tight ? TIGHT.up : SIDE.up, this.track.z * SIDE.share - this.lean * SIDE.trail);
    else if (shot === Shot.End) {
      eye.set(side * END.out, tight ? TIGHT.up : END.up, this.end * END.back);
      tall = END.tall;
    } else {
      const from = tight ? TIGHT.corner : WIDE;
      const angle = WIDE.from + WIDE.turn * this.shotTime;
      eye.set(side * Math.sin(angle) * from.x, tight ? TIGHT.up : WIDE.up, -this.end * Math.cos(angle) * from.z);
      tall = from.tall;
    }
    this.fov = this.lens(tight ? tall * TIGHT.tall : tall, eye.distanceTo(aim));
  }

  /** The board over the court, or out of doors the whole court, from the end where play will begin. `t` is seconds into it. */
  private above(end: number, t: number): void {
    this.end = end;
    if (this.fresh) this.cut = true;
    this.fresh = false;
    const { aspect } = this.camera;
    if (this.indoors) {
      const far = BOARD.back - BOARD.push * t;
      const at = (CUBE.low + CUBE.high) / 2;
      eye.set(0, BOARD.up, end * far);
      aim.set(0, at, 0);
      const tall = Math.max((CUBE.high - CUBE.low) / BOARD_TALL, (2 * CUBE.x) / BOARD_WIDE / aspect);
      this.fov = MathUtils.clamp(MathUtils.radToDeg(2 * Math.atan(tall / (2 * BOARD.back))), 20, 80);
      // The foot of the side it sees stays where it is in the picture while the board comes nearer.
      const under = Math.atan2(at - BOARD.up, far) - Math.atan2(CUBE.low - BOARD.up, far - CUBE.z);
      this.middle = BOARD.foot - Math.tan(under) / (2 * Math.tan(MathUtils.degToRad(this.fov / 2)));
    } else {
      eye.set(STREET.x - STREET.push * t, STREET.up, end * STREET.z);
      aim.set(0, 0.6, -end * 1.5);
      this.fov = MathUtils.clamp(MathUtils.radToDeg(2 * Math.atan(Math.max(STREET.tall, STREET.tall / aspect) / (2 * eye.distanceTo(aim)))), 30, 75);
    }
  }

  private again(s: MatchState, alpha: number, dt: number): void {
    const { of, sign } = this;
    const p = of ? s.players[of.by] : undefined;
    if (!of || !p) return;
    const gone = s.tick - 1 + alpha - of.let;
    let fresh = this.fresh;
    if (fresh) this.pick(of.kind === Roll.Far);
    else if (this.then >= 0 && gone >= SWAP) {
      this.spot = this.then;
      this.then = -1;
      fresh = true;
    }
    if (fresh) {
      this.cut = true;
      this.time = 0;
    }
    this.fresh = false;
    const from = this.spots[this.spot];
    if (!from) return;
    const b = s.ball;
    const px = p.px + (p.x - p.px) * alpha;
    const pz = p.pz + (p.z - p.pz) * alpha;
    const bx = b.px + (b.x - b.px) * alpha;
    const by = b.py + (b.y - b.py) * alpha;
    const bz = b.pz + (b.z - b.pz) * alpha;
    // Steps until it goes in, or is blocked, and since.
    const t = s.tick - 1 + alpha - of.at;
    // It comes a little nearer and a little further round all the while.
    const crept = MathUtils.smoothstep(this.time, 0, 6);
    const hand = from.part === Part.Hand;
    const midX = of.kind === Roll.Ring ? 0 : hand ? of.fromX : of.x;
    const midZ = of.kind === Roll.Ring ? sign * HOOP_Z : hand ? of.fromZ : of.z;
    const turn = -this.side * DRIFT * crept;
    const near = 1 - (CREEP * crept) / Math.max(Math.hypot(from.x - midX, from.z - midZ), 1);
    const ox = (from.x - midX) * near;
    const oz = (from.z - midZ) * near;
    eye.set(midX + ox * Math.cos(turn) - oz * Math.sin(turn), from.y, midZ + ox * Math.sin(turn) + oz * Math.cos(turn));
    let tall = TALL;
    if (of.kind === Roll.Ring) {
      // From the player on the way there to the two of them together.
      const k = MathUtils.smootherstep(t, -85, -28);
      const dx = -px;
      const dz = sign * HOOP_Z - pz;
      const far = Math.max(Math.hypot(dx, dz), 0.01);
      const off = far - Math.max(far - BY_RING, 0) * k;
      const lead = (far - off + Math.min(off * 0.65, AHEAD) * k) / far;
      aim.set(px + dx * lead, 1.35 + 0.75 * k, pz + dz * lead);
      tall += (TALL_RING - TALL) * k;
    } else if (of.kind === Roll.Block) {
      // The two of them, and then whoever blocked it: the ball is off somewhere else.
      const k = MathUtils.smootherstep(t, -70, -10);
      const stay = 0.5 + 0.5 * MathUtils.smootherstep(t, 6, 40);
      aim.set(bx + (px - bx) * stay, 1.5 + 0.5 * k, bz + (pz - bz) * stay);
      tall += (TALL_BLOCK - TALL) * k;
    } else if (hand) aim.set(px, 1.75, pz);
    else {
      // Whoever takes it and the ring, and from there on the ball and the ring, until it has gone in.
      const go = MathUtils.smootherstep(gone, -4, 12);
      const drop = MathUtils.smootherstep(t, -3, 16);
      toBall.set(of.fromX + (bx - of.fromX) * go, HEAD + (by - HEAD) * go, of.fromZ + (bz - of.fromZ) * go);
      toRing.set(0, RIM_HEIGHT - 0.2, sign * HOOP_Z);
      tall = this.both(toBall.lerp(toRing, drop), toRing);
    }
    if (fresh) this.track.copy(aim);
    else this.track.lerp(aim, 1 - Math.exp(-HOLD_ON * dt));
    aim.copy(this.track);
    const fov = MathUtils.clamp(MathUtils.radToDeg(2 * Math.atan(tall / (2 * eye.distanceTo(aim)))), from.part === Part.Flight ? NARROWEST_FLIGHT : NARROWEST, 74);
    this.fov = fresh ? fov : MathUtils.damp(this.fov, fov, fov > this.fov ? WIDEN : NARROW, dt);
  }

  /** Aims between two places, as seen from where it is, and says how many metres from top to bottom, at the second, it takes to have both. */
  private both(one: Vector3, other: Vector3): number {
    one.sub(eye);
    other.sub(eye);
    const far = other.length();
    aim.copy(other).multiplyScalar(1 / far).add(across.copy(one).normalize()).normalize();
    across.crossVectors(aim, UP).normalize();
    // How far each is from the middle of the picture, for one metre ahead. The two are as far as each other.
    const deep = one.dot(aim);
    const side = Math.abs(one.dot(across) / deep);
    const up = Math.sqrt(Math.max(0, one.lengthSq() / (deep * deep) - 1 - side * side));
    aim.multiplyScalar(far).add(eye);
    return Math.max(TALL_RING, 2 * far * Math.max(up / WITHIN, side / (WITHIN_ACROSS * this.camera.aspect)));
  }

  /** The two captains at the middle of the court, with the page under them or between them. */
  private pair(): void {
    if (this.fresh) this.cut = true;
    this.fresh = false;
    const { setting, clear } = this;
    settingFor(clear, this.camera.aspect, setting);
    eye.set(this.calm ? 0 : PAIR.sway * Math.sin((this.time * 2 * Math.PI) / PAIR.every), PAIR.up, PAIR.far);
    aim.set(0, setting.at, 0);
    const down = setting.all ? 1 : clear.bottom - clear.top;
    this.fov = MathUtils.radToDeg(2 * Math.atan(setting.tall / down / (2 * PAIR.far)));
  }

  /** The ball to pick, from a little below. */
  private ball(): void {
    if (this.fresh) this.cut = true;
    this.fresh = false;
    const angle = SEEN_FROM + (this.calm ? 0 : SHOWN.sway * Math.sin((this.time * 2 * Math.PI) / SHOWN.every));
    eye.set(Math.sin(angle) * SHOWN.far, SHOWN.up, Math.cos(angle) * SHOWN.far);
    aim.set(0, HANGS, 0);
    this.fov = this.lens(SHOWN.tall, SHOWN.far, SHOWN.wide);
  }

  /** A cup is handed over (podium.ts): close to it while he has it at his chest, and away as it goes up, until the whole team is in the picture. */
  private crowning(): void {
    if (this.fresh) {
      this.cut = true;
      this.up = 0;
    }
    this.fresh = false;
    const { near, team } = CROWN;
    // He shakes it at the hall, and the camera does not shake with it.
    this.up = Math.max(this.up, Math.min(1, this.lift));
    const t = this.calm ? 1 : MathUtils.smoothstep(this.time, CROWN.leaves, CROWN.there);
    const far = MathUtils.lerp(near.far, team.far, t);
    const angle = FACING + (this.calm ? 0 : CROWN.sway * Math.sin((this.time * 2 * Math.PI) / CROWN.every));
    const over = Math.max(CROWN.head, CROWN.cup + CROWN.lift * this.up + CROWN.round * Math.sin(Math.PI * this.up));
    const under = MathUtils.lerp(near.under, team.under, t);
    eye.set(Math.sin(angle) * far, MathUtils.lerp(near.up, team.up, t), Math.cos(angle) * far);
    aim.set(0, (over + under) / 2, 0);
    this.fov = this.lens(over - under, far, MathUtils.lerp(near.wide, team.wide, t));
  }

  private winner(s: MatchState, dt: number): void {
    if (this.hero < 0) this.hero = heroOf(s);
    const p = s.players[this.hero];
    if (!p) return;
    if (this.fresh) {
      this.fresh = false;
      this.cut = true;
      this.time = 0;
      this.blocked = 0;
      // The first place from which nobody is in the way, nor right beside it, or else the clearest there is.
      this.facing = Math.atan2(p.fx, p.fz);
      place(s, 0);
      let best = -Infinity;
      for (const up of HERO_UP) {
        if (best >= BLOCKED) break;
        for (const off of HERO_FROM) {
          for (const far of HERO_FAR) {
            if (best >= CLEAR) break;
            let room = IN_THE_WAY;
            for (const end of TO_AND_FRO) room = Math.min(room, this.view(s, p.x, p.z, this.facing + off + end * HERO.sway, up, far));
            if (room <= best + 0.01) continue;
            best = room;
            this.from = off;
            this.far = far;
            this.up = up;
          }
        }
      }
      this.track.set(p.x, HERO.at, p.z);
      this.leave(s);
    }
    const k = 1 - Math.exp(-HERO.follow * dt);
    this.track.x += (p.x - this.track.x) * k;
    this.track.z += (p.z - this.track.z) * k;
    // It comes round with them if they turn.
    const turn = Math.atan2(p.fx, p.fz) - this.facing;
    this.facing += Math.atan2(Math.sin(turn), Math.cos(turn)) * k * 0.5;
    const angle = this.facing + this.from + HERO.sway * Math.sin((this.time * 2 * Math.PI) / HERO.every);
    aim.copy(this.track);
    eye.set(aim.x + Math.sin(angle) * this.far, this.up, aim.z + Math.cos(angle) * this.far);
    place(s, 0);
    this.blocked = this.view(s, p.x, p.z, angle, this.up, this.far) < BLOCKED ? this.blocked + dt : 0;
    if (this.blocked > BLOCKED_FOR) this.fresh = true;
    this.fov = this.lens(HERO.tall, this.far);
  }

  /** Settles who is not to be drawn: whoever is near the lens, or will be as it goes to and fro. The match is over and nobody goes anywhere, so that holds until the next cut. */
  private leave(s: MatchState): void {
    this.out = 0;
    for (const end of TO_AND_FRO) this.out |= nearer(s, this.track.x, this.track.z, this.facing + this.from + end * HERO.sway, this.far * (1 - GIANT), this.hero);
  }

  /** How clear the view of the winner at x, z is from there: how far the nearest of the others is from the line of sight, and less by what somebody beside the lens takes of the picture. */
  private view(s: MatchState, x: number, z: number, angle: number, up: number, far: number): number {
    const fromX = x + Math.sin(angle) * far;
    const fromZ = z + Math.cos(angle) * far;
    const { left, right } = this.clear;
    const wide = 2 * Math.tan(MathUtils.degToRad(this.lens(HERO.tall, far) / 2)) * this.camera.aspect;
    const middle = (left + right) / 2;
    const wall = walled(s, fromX, up, fromZ, x, z, middle * wide, (1 - middle) * wide, this.hero);
    return clearance(s, fromX, up, fromZ, x, z, this.hero) - WALL_COUNTS * Math.max(0, wall - WALL_FREE);
  }

  /** Puts the camera there, or as far from the match camera's place towards it as is its share. */
  private point(): void {
    const { camera, own } = this;
    const clear = this.take === Take.Replay || (this.take === Take.Teams && this.setting.all) ? WHOLE : this.clear;
    const bottom = this.star.who >= 0 && this.take === Take.Play ? STAR.bottom : clear.bottom;
    way.setFromRotationMatrix(matrix.lookAt(eye, aim, UP));
    camera.position.lerp(eye, own);
    camera.quaternion.slerp(way, own);
    camera.fov += (this.fov - camera.fov) * own;
    // What it looks at belongs in the middle of what the page leaves clear, not in the middle of the picture.
    const across = 0.5 - (clear.left + clear.right) / 2;
    const down = 0.5 - (this.middle >= 0 ? this.middle : (clear.top + bottom) / 2);
    const { aspect } = camera;
    camera.setViewOffset(aspect, 1, across * own * aspect, down * own, aspect, 1);
    this.shifted = true;
    camera.updateMatrixWorld();
  }
}
