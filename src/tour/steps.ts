// The Demo, lesson by lesson. Each sets a scene and says, at every moment of it, the one thing there is to
// do: which control, what a thumb does with it, and how fast time goes by until it has been done. The hands
// that show it, the few words of it that are ticked off, and the person's own go all go by that, so they
// cannot disagree.
// Data only: tour.ts plays it, and src/ui/tourHud.ts draws it.
import { EventType } from "../sim/events";
import { dunks, finishes, Kind, timing } from "../sim/finish";
import { attackSign, HOOP_Z } from "../sim/match/court";
import { Open } from "../sim/match/rules";
import { Act, BallMode, MatchPhase, type MatchState } from "../sim/match/state";
import { shotScale } from "../sim/match/step";
import { lobOffered, LOB_IDEAL, Trick } from "../sim/match/tricks";
import { DRIBBLE_TICKS, EURO_LAST, OFFER_TICKS, ROUND_LAST, SPIN_FROM } from "../sim/match/tuning";
import { lerp } from "../sim/math";
import { goodTicks, HOT_STREAK, perfectTicks, TAKEOFF_TICK } from "../sim/shot";
import { type Beat, type Cue, Does, EVER, type Lean, Point, TOLD, Way, type Words } from "./script";
import type { Stands } from "./stage";

export type StepId =
  | "game"
  | "move"
  | "shoot"
  | "dunk"
  | "pass"
  | "steal"
  | "block"
  | "layup"
  | "slam"
  | "three"
  | "cross"
  | "fake"
  | "guard"
  | "switch"
  | "rebound"
  | "score"
  | "foul"
  | "free"
  | "stepback"
  | "alleyoop"
  | "fire"
  | "spin"
  | "round"
  | "euro"
  | "fade";

/** The first few are enough to play a match with. The rest is for whoever would like more, and the last of it opens in matches in time. */
export const Part = { First: 0, Attack: 1, Defence: 2, Rules: 3, Moves: 4 } as const;
export type Part = (typeof Part)[keyof typeof Part];

/** What has happened since the scene was set. */
export interface Tally {
  /** Steps gone by. */
  steps: number;
  /** By kind of event: how often the person's side did it, and how often the other. */
  readonly mine: Int32Array;
  readonly theirs: Int32Array;
  /** How often the person's side has done each `Trick`. */
  readonly tricks: Int32Array;
  /** Points the person's side has scored, how it last put the ball up, and the lights it has run to. */
  points: number;
  kind: number;
  lights: number;
  /** How often it has not come off before this. */
  misses: number;
}

/** One of the few things a move is made of, in a few words, and what a thumb is doing meanwhile. */
export interface Row {
  say: Words;
  does: readonly Does[];
}

export interface Step {
  id: StepId;
  part: Part;
  title: string;
  /** What there is to do, one thing after another. They are ticked off as they are done. */
  rows: readonly Row[];
  /** Which of those it is at, where what the thumb does is not enough to tell. */
  row?(s: MatchState, tally: Tally): number | undefined;
  /** It is only seen: how a match goes, before there is anything to learn. Everybody on the floor plays. */
  watched?: true;
  /** Said on the band before it, where the game changes. */
  sign?: string;
  /** It goes on from the lesson before on the same spot, with no change of scene. */
  follows?: boolean;
  /** Who stands where. The first has the ball. Everybody else is where a match would have them. */
  places: readonly Stands[];
  /** Who the person steers, and who the other side does. */
  mine: number;
  theirs: number;
  /** The controls it is about, the one to start with first. The rest are put away and do nothing. */
  uses: readonly Point[];
  /** Names on the court, for whoever does not know yet who is who. */
  tags?: readonly (readonly [Point, Words])[];
  /** The one thing to do as things stand, or nothing while there is only something to see. Fills in which way to lean the stick. */
  next?(s: MatchState, tally: Tally, lean: Lean): Cue | null;
  /** What is told and shown, where there is nothing to do. */
  show?: readonly Beat[];
  /** What the other side does meanwhile, over and over. */
  rival?: readonly Beat[];
  won?(s: MatchState, tally: Tally): boolean;
  /** Said once they have done it. */
  praise?: Words;
  /** Something to say in passing. Nothing is lost by it, and they go on from where they are. */
  nudge?(s: MatchState, tally: Tally): Words | null;
  /** Why it did not come off, once it is clear that it has not. */
  lost?(s: MatchState, tally: Tally): Words | null;
  /** Places to run to, one after another, given as the players' are. */
  lights?: readonly (readonly [right: number, out: number])[];
  /** A tap counts as down for at least so many steps, so that there is something of it to see. */
  tap?: number;
  /** It is about the line: everybody is in their places for a free throw. */
  line?: boolean;
  /** The clocks run and the board is up, because they are what it is about. */
  board?: boolean;
  /** A person's feet are helped in defence, as they are in a match. */
  helped?: boolean;
  /** The move it is about, of those that open in time: a bit of `Open`. */
  open?: number;
  /** Baskets they have scored in a row as it begins. */
  run?: number;
}

/** The two it is all about: the person's own player, and whoever stands across from them. */
const ME = 0;
const THEM = 5;

/** How near a light counts as having run to it, in metres. */
export const AT_LIGHT = 0.55;

/** What is said to somebody it did not work out for: what went wrong, and what to do about it. */
export const TIPS = {
  hold: "Too quick. Keep holding until the gold",
  early: "A little early. Wait for the gold",
  late: "A little late. Let go in the gold",
  jumper: "Too far out. Run right up to the basket",
  two: "That was worth two. Stay behind the line",
  cut: "They got to it. Pass where it is green",
  round: ["Round them, yes. Now flick first", "Round them, yes. Now tap Q or E first"],
  first: "A quick tap first, to make them jump",
  fakeEarly: "The fake worked. Now wait for the gold",
  fakeLate: "The fake worked. Now let go in the gold",
  open: "Too easy for them. Keep your hands up",
  high: "That was their arm. Wait for the floor",
  missed: "So close. Tap as it hits the floor",
  up: "You held on. Let go as they jump",
  jump: "Not quite. Let go as their feet leave",
  beaten: "They got there first. Run to the light",
  lobEarly: "Too soon. Tap as the ball gets there",
  lobLate: "Too late. Tap as the ball gets there",
  spin: ["Round them, yes. Now flick up on the run", "Round them, yes. Now press V on the run"],
  plain: ["It counts. Now slide sideways on the way up", "It counts. Now press Q or E on the way up"],
  fade: ["It counts. Now pull the stick back as well", "It counts. Now hold S as well"],
  again: "Let us set that up again",
} as const satisfies Record<string, Words>;

// ---------------------------------------------------------------- what there is to do

/** How fast time goes by: while the bar climbs, just before a moment that matters, at one, and in the gold. */
const CLIMBS = 0.65;
const NEARS = 0.3;
const WAITS = 0.05;
/** The first time anybody lets go in the gold, and again for whoever has missed. */
const GOLD_FIRST = 0.03;
const GOLD_THIN = 0.04;
const GOLD = 0.07;
/** Steps before such a moment from which time is on its way down. By then it is too late to begin: the word would be out before it. */
const BEFORE = 14;

const DRAG: Cue = { at: Point.Stick, does: Does.Drag, pace: 1 };
/** To the light before the ball is there: it hangs in the air for them until they are on their way. */
const HURRY: Cue = { at: Point.Stick, does: Does.Drag, pace: 0.25, waits: true };
const HOLD: Cue = { at: Point.Main, does: Does.Hold, pace: 1 };
/** While it is there to be had. */
const HOLD_NOW: Cue = { at: Point.Main, does: Does.Hold, pace: WAITS, waits: true };
const HOLD_ON: Cue = { at: Point.Main, does: Does.Hold, pace: CLIMBS };
const HOLD_NEAR: Cue = { at: Point.Main, does: Does.Hold, pace: NEARS };
const LET_GO_FIRST: Cue = { at: Point.Main, does: Does.LetGo, pace: GOLD_FIRST, waits: true };
const LET_GO_THIN: Cue = { at: Point.Main, does: Does.LetGo, pace: GOLD_THIN, waits: true };
const LET_GO: Cue = { at: Point.Main, does: Does.LetGo, pace: GOLD, waits: true };
const LET_GO_NOW: Cue = { at: Point.Main, does: Does.LetGo, pace: WAITS, waits: true };
const TAP: Cue = { at: Point.Main, does: Does.Tap, pace: 1 };
/** A thumb that is down is as long about it as it likes. */
const TAP_DOWN: Cue = { at: Point.Main, does: Does.Tap, pace: 0.3 };
const TAP_NOW: Cue = { at: Point.Main, does: Does.Tap, pace: WAITS, waits: true };
const WAIT: Cue = { at: Point.Main, does: Does.Wait, pace: 1 };
const WAIT_NEAR: Cue = { at: Point.Main, does: Does.Wait, pace: NEARS };
const PASS_NOW: Cue = { at: Point.Second, does: Does.Tap, pace: WAITS, waits: true };
const CHANGE: Cue = { at: Point.Second, does: Does.Tap, pace: 1 };
/** To the left: the button is at the right edge of the glass, and a hand that goes the other way is gone. Either way will do. */
const FLICK: Cue = { at: Point.Flick, does: Does.Flick, way: Way.Left, pace: 1 };
const FLICK_BACK: Cue = { at: Point.Flick, does: Does.Flick, way: Way.Down, pace: 1 };
const FLICK_ROUND: Cue = { at: Point.Flick, does: Does.Flick, way: Way.Up, pace: WAITS, waits: true };
const DRAG_NEAR: Cue = { at: Point.Stick, does: Does.Drag, pace: NEARS };
/** With the thumb down on the button, and on the way up already. */
const SLIDE: Cue = { at: Point.Flick, does: Does.Slide, way: Way.Left, pace: WAITS, waits: true };
const PULL_NOW: Cue = { at: Point.Stick, does: Does.Drag, held: true, pace: WAITS, waits: true };
const PULL_ON: Cue = { at: Point.Stick, does: Does.Drag, held: true, pace: CLIMBS };

/** Where something is, as whoever watches sees it. */
const rightOf = (s: MatchState, x: number): number => -attackSign(s.offence) * x;
const outOf = (s: MatchState, z: number): number => HOOP_Z - attackSign(s.offence) * z;

/** How far out from the ring under attack player `i` is. */
const depth = (s: MatchState, i: number): number => outOf(s, s.players[i]?.z ?? 0);
/** How far into putting the ball up a player is, in steps, or -1. */
function into(s: MatchState, i: number): number {
  const p = s.players[i];
  return p?.act === Act.Shoot ? p.t : -1;
}
const hasIt = (s: MatchState, i: number): boolean => s.ballMode === BallMode.Held && s.holder === i;
/** Whether what has been put up has come down again, or play has stopped. */
const settled = (s: MatchState): boolean => s.ballMode === BallMode.Loose || s.ballMode === BallMode.Dead || (s.phase !== MatchPhase.Live && s.phase !== MatchPhase.FreeThrow);
/** How far player `i` is from a place on the floor, given in the court's own directions. */
function off(s: MatchState, i: number, x: number, z: number): number {
  const p = s.players[i];
  if (!p) return 99;
  const dx = p.x - x;
  const dz = p.z - z;
  return Math.sqrt(dx * dx + dz * dz);
}
const fromBall = (s: MatchState, i: number): number => off(s, i, s.ball.x, s.ball.z);
/** Whether the person's player is on their feet, with their hands up or down. */
const ready = (s: MatchState): boolean => s.players[ME]?.act === Act.Free || s.players[ME]?.act === Act.Up;
/** Whether their hands have been up for longer than a tap takes. */
function handsUp(s: MatchState, steps: number): boolean {
  const p = s.players[ME];
  return p?.act === Act.Up && p.t > steps;
}

/** Flat out towards a place, easing off over the last of the way. */
function towards(s: MatchState, i: number, right: number, out: number, lean: Lean): void {
  const p = s.players[i];
  if (!p) return;
  const across = right - rightOf(s, p.x);
  const up = outOf(s, p.z) - out;
  const d = Math.max(Math.sqrt(across * across + up * up), 0.5);
  lean.right = across / d;
  lean.up = up / d;
}

const toBall = (s: MatchState, lean: Lean, i = ME): void => towards(s, i, rightOf(s, s.ball.x), outOf(s, s.ball.z), lean);

/** How far out of the gold the ball still goes in without a doubt, as a share of the way to where it is only good. A phone takes a release for a step or two earlier than it came. */
const SURE = 0.2;

/**
 * The step of their shot from which letting go scores. They are told to then and not before, for the word must
 * never be wrong, not even for whoever does it the moment that it comes up.
 */
function golden(s: MatchState): number {
  const scale = shotScale(s, ME);
  return timing(s.players[ME]?.kind ?? Kind.Jumper).ideal - lerp(perfectTicks(scale), goodTicks(scale), SURE);
}

/** Holding on until the gold, and letting go in it. Nothing once the ball has gone. */
function climb(s: MatchState, tally: Tally, gold: Cue): Cue | null {
  if (!hasIt(s, ME) || s.sentT >= 0) return null;
  const left = golden(s) - into(s, ME);
  if (left > 0) return left > BEFORE ? HOLD_ON : HOLD_NEAR;
  return tally.misses > 0 ? LET_GO_FIRST : gold;
}

/** A shot from where they stand. */
const stands =
  (gold: Cue) =>
  (s: MatchState, tally: Tally): Cue | null => {
    if (into(s, ME) >= 0) return climb(s, tally, gold);
    return hasIt(s, ME) ? HOLD : null;
  };

/** At the basket until the button says so, and then up with it. */
const drives =
  (offered: (s: MatchState) => number, gold: Cue = LET_GO) =>
  (s: MatchState, tally: Tally, lean: Lean): Cue | null => {
    if (into(s, ME) >= 0) return climb(s, tally, gold);
    if (!hasIt(s, ME)) return null;
    // Still leaning that way, for as long as it takes to press.
    towards(s, ME, 0, 0, lean);
    return s.tick - offered(s) <= OFFER_TICKS - 2 ? HOLD_NOW : DRAG;
  };

/** What the whole game is shown with is a dunk. Somebody who is not let near enough for one lays it up, from right under the ring. */
const NEAR_ENOUGH = 2.2;
const finish = drives((s) => Math.max(s.players[ME]?.dunkAt ?? -99, depth(s, ME) < NEAR_ENOUGH ? (s.players[ME]?.layAt ?? -99) : -99));

/** The same, and a slide to one side on the way up: from so many steps into it, and for as long as it can still be done. */
const adds =
  (drive: NonNullable<Step["next"]>, trick: Trick, from: number, last: number) =>
  (s: MatchState, tally: Tally, lean: Lean): Cue | null => {
    const t = into(s, ME);
    if (t < 0 || t > last - 2 || !hasIt(s, ME) || s.sentT >= 0 || turned(tally, trick)) return drive(s, tally, lean);
    return t < from ? HOLD_NEAR : SLIDE;
  };

/** A tap gets the ball from this many steps into a bounce until this many into the next: down by the floor. */
const COMES_DOWN = DRIBBLE_TICKS - 12;
const COMES_UP = 6;

/** Up to whoever has the ball, and a tap for it as it comes down on the floor. */
function takes(s: MatchState, _: Tally, lean: Lean): Cue | null {
  const p = s.players[ME];
  const q = s.players[THEM];
  if (!p || !q || !hasIt(s, THEM) || !ready(s)) return null;
  // Beside the hand it is bounced with. The ball itself goes up and down, in and out.
  const x = q.x - q.fz * 0.42 * q.side;
  const z = q.z + q.fx * 0.42 * q.side;
  if (p.act === Act.Free && off(s, ME, x, z) > 0.46) {
    towards(s, ME, rightOf(s, x), outOf(s, z), lean);
    return DRAG;
  }
  // A thumb that is down has begun on it, and has a moment to come up again.
  if (p.act === Act.Up || s.bounce >= COMES_DOWN || s.bounce < COMES_UP) return TAP_NOW;
  return s.bounce < COMES_DOWN - BEFORE ? WAIT : WAIT_NEAR;
}

// ---------------------------------------------------------------- what comes of it

/** How often the person's side has done something, or the other side has. */
const did = (tally: Tally, type: number): number => tally.mine[type] ?? 0;
const theyDid = (tally: Tally, type: number): number => tally.theirs[type] ?? 0;

/** Whether they have done one of the moves that open in time. */
const turned = (tally: Tally, trick: Trick): boolean => (tally.tricks[trick] ?? 0) > 0;

const scored = (_: MatchState, tally: Tally): boolean => tally.points > 0;

/** Let go on the floor, the ball is still in their hands. */
const holdOn = (_: MatchState, tally: Tally): Words | null => (did(tally, EventType.Fake) > 0 ? TIPS.hold : null);

/** Why a shot did not go in. */
function wide(s: MatchState, tally: Tally): Words | null {
  if (did(tally, EventType.Release) === 0 || !settled(s)) return null;
  if (tally.points > 0) return TIPS.jumper;
  return s.last.error < 0 ? TIPS.early : TIPS.late;
}

/** Points with the move in it, and what is said of points without. */
const withIt =
  (trick: Trick) =>
  (_: MatchState, tally: Tally): boolean =>
    tally.points > 0 && turned(tally, trick);
const without =
  (trick: Trick, tip: Words) =>
  (s: MatchState, tally: Tally): Words | null =>
    tally.points > 0 && !turned(tally, trick) ? tip : wide(s, tally);

/** What a hand has given away, in a lesson that is about something else. */
const foul = (tally: Tally): Words | null => (did(tally, EventType.Foul) > 0 ? TIPS.high : null);

// ---------------------------------------------------------------- the lessons

/** What most of them are made of: as few words as will do, for they all stand on one line. */
const RUNS: Row = { say: "Run", does: [Does.Drag] };
const HOLDS: Row = { say: "Hold", does: [Does.Hold] };
const LETS_GO: Row = { say: "Let Go on Gold", does: [Does.LetGo] };
/** The same where there is no room to say when: by then they know. */
const LETS_GO_THEN: Row = { say: "Let Go", does: [Does.LetGo] };
const RUNS_PAST: Row = { say: "Run Past", does: [Does.Drag] };
const SLIDES: Row = { say: ["Slide", "Tap Q or E"], does: [Does.Slide] };
/** Which of those it is at, with something to add on the way up. Whoever has not is asked to for as long as the ball is in their hand. */
const adding =
  (trick: Trick, row: number) =>
  (s: MatchState, tally: Tally): number | undefined =>
    turned(tally, trick) ? row + 1 : into(s, ME) >= 0 ? row : undefined;

/**
 * The first run: up the screen, a little to the side so that the player does not stand in front of the light,
 * and then further round to where the first shot is taken from. The picture goes with the player, and what there
 * is to do is called over the stick, at the lower left. So all of it lies to the right: whoever goes on past the
 * first light would otherwise slide the second one down under their own thumb.
 */
const START = [0, 8.4] as const;
const SPOT = [2.45, 4.6] as const;
const LIGHTS = [[0.9, 5.6], SPOT] as const;
/** The team-mate somebody is led to for their first pass. */
const FREE = [3, 4.5] as const;
/** Just behind the line, and how near the ring it is worth only two again. */
const BEHIND = [0, 7.35] as const;
const LINE = 6.95;
/** Where the ball of the lesson on rebounds comes down. */
const DROPS = [0.45, 2.3] as const;

/** The team-mate a ball is thrown up to, and how early a tap throws it down for certain. */
const MATE = 1;
const LOB_SURE = LOB_IDEAL - 5;
/** So near to somebody who is in the way it is time to spin past, and so far to one side of them they are not. */
const SPIN_AT = 1.75;
const ASIDE = 0.9;
/** Steps into a dunk and into a lay-up from which there is something to add. */
const ROUND_AT = 26;
const EURO_AT = 3;

export const STEPS: readonly Step[] = [
  {
    id: "game",
    part: Part.First,
    title: "The Game",
    watched: true,
    // The whole of it in a few seconds: they come at one basket, somebody takes the ball off them, and scores at the other.
    rows: [
      { say: "Take the Ball", does: [] },
      { say: "Run", does: [] },
      { say: "Score", does: [] },
    ],
    row: (s) => (s.offence !== 0 ? 0 : into(s, ME) < 0 && hasIt(s, ME) ? 1 : 2),
    places: [
      [THEM, 0.4, 11],
      [ME, 0.3, 7.6],
    ],
    mine: ME,
    theirs: THEM,
    uses: [],
    // The second of them once the ball is theirs.
    tags: [
      [Point.Me, "You"],
      [Point.Ring, "Score Here"],
    ],
    next: (s, tally, lean) => (s.offence !== 0 ? takes(s, tally, lean) : finish(s, tally, lean)),
    // They come up the floor with it. Once it is gone they go back after it, like everybody else, but to one side: right behind the ball they would hide who has it.
    rival: [
      { until: (s) => s.offence === 0, stick: [0.1, 0.45], most: EVER },
      { until: EVER, stick: (s, lean) => towards(s, THEM, rightOf(s, s.ball.x) + 2.4, outOf(s, s.ball.z) + 0.8, lean) },
    ],
    won: scored,
  },
  {
    id: "move",
    part: Part.First,
    title: "Run",
    rows: [{ say: ["Drag to Run", "Hold to Run"], does: [Does.Drag] }],
    places: [[ME, ...START]],
    mine: ME,
    theirs: THEM,
    uses: [Point.Stick],
    tags: [[Point.Me, "You"]],
    lights: LIGHTS,
    next(s, tally, lean) {
      const at = LIGHTS[tally.lights];
      if (at) towards(s, ME, at[0], at[1], lean);
      return DRAG;
    },
    won: (_, tally) => tally.lights >= LIGHTS.length,
    praise: "That is running",
  },
  {
    id: "shoot",
    part: Part.First,
    title: "Shoot",
    rows: [HOLDS, LETS_GO],
    follows: true,
    places: [[ME, ...SPOT]],
    mine: ME,
    theirs: THEM,
    uses: [Point.Main],
    tags: [[Point.Ring, "Score Here"]],
    next: stands(LET_GO_FIRST),
    nudge: holdOn,
    won: scored,
    praise: "Two points",
    lost: wide,
  },
  {
    id: "dunk",
    part: Part.First,
    title: "Dunk",
    rows: [RUNS, HOLDS, LETS_GO],
    places: [[ME, 0.9, 7.6]],
    mine: ME,
    theirs: THEM,
    uses: [Point.Stick, Point.Main],
    next: drives((s) => s.players[ME]?.dunkAt ?? -99),
    nudge: holdOn,
    won: (_, tally) => tally.points > 0 && dunks(tally.kind),
    praise: "What a dunk",
    lost: wide,
  },
  {
    id: "pass",
    part: Part.First,
    title: "Pass",
    rows: [
      { say: "Aim at a Team-Mate", does: [Does.Drag] },
      { say: "Tap", does: [Does.Tap] },
    ],
    // Where the two of them can be seen: on a small phone the button takes the side of the picture lower down.
    places: [
      [ME, 0, 8],
      [1, -3.2, 4.7],
      [2, ...FREE],
      [THEM, -0.3, 6.4],
    ],
    mine: ME,
    theirs: THEM,
    uses: [Point.Stick, Point.Second],
    next(s, _, lean) {
      if (!hasIt(s, ME) || s.throwT > 0) return null;
      towards(s, ME, FREE[0], FREE[1], lean);
      // On the way to somebody, whoever it is: now they have only to let it go.
      return off(s, ME, 0, attackSign(s.offence) * (HOOP_Z - 8)) > 0.45 ? PASS_NOW : DRAG;
    },
    won: (_, tally) => did(tally, EventType.Catch) > 0,
    praise: "Now you have the ball",
    lost: (s) => (s.offence !== 0 || s.phase !== MatchPhase.Live ? TIPS.cut : null),
  },
  {
    id: "steal",
    part: Part.First,
    title: "Steal",
    rows: [
      { say: "Get Close", does: [Does.Drag] },
      { say: "Tap as It Bounces", does: [Does.Wait, Does.Tap] },
    ],
    sign: "Now Defend",
    places: [
      [THEM, 0, 6.6],
      [ME, 0.2, 5.1],
    ],
    mine: ME,
    theirs: THEM,
    uses: [Point.Stick, Point.Main],
    tags: [
      [Point.Me, "You"],
      [Point.Rival, "Rival"],
    ],
    next: takes,
    won: (_, tally) => did(tally, EventType.Steal) > 0,
    praise: "Your ball",
    lost: (s, tally) => foul(tally) ?? (did(tally, EventType.Reach) > 0 && s.players[ME]?.act === Act.Stun ? TIPS.missed : null),
  },
  {
    id: "block",
    part: Part.First,
    title: "Block",
    rows: [HOLDS, { say: "Let Go as They Jump", does: [Does.LetGo] }],
    places: [
      [THEM, 0, 5.2],
      [ME, 0, 4.25],
    ],
    mine: ME,
    theirs: THEM,
    uses: [Point.Main],
    next(s) {
      if (!hasIt(s, THEM) || !ready(s)) return null;
      if (s.players[ME]?.act === Act.Free) return HOLD;
      return into(s, THEM) < TAKEOFF_TICK - 9 ? HOLD_ON : LET_GO_NOW;
    },
    // They go up once somebody's hands are up, and not before.
    rival: [{ until: (s) => handsUp(s, 26), most: EVER }, { until: (s) => into(s, THEM) >= timing(Kind.Jumper).ideal, hold: true }, { until: EVER }],
    won: (_, tally) => did(tally, EventType.Block) > 0,
    praise: "Blocked",
    lost(s, tally) {
      const gave = foul(tally);
      if (gave) return gave;
      if (theyDid(tally, EventType.Release) === 0 || !settled(s)) return null;
      return did(tally, EventType.Leap) === 0 ? TIPS.up : TIPS.jump;
    },
  },
  {
    id: "layup",
    part: Part.Attack,
    title: "Lay-up",
    rows: [RUNS, HOLDS, LETS_GO],
    sign: "Attack",
    // Somebody just off the way to the ring: near enough that there is no room for a dunk.
    places: [
      [ME, 1.5, 6.4],
      [THEM, 0.35, 1.5],
    ],
    mine: ME,
    theirs: THEM,
    uses: [Point.Stick, Point.Main],
    next: drives((s) => s.players[ME]?.layAt ?? -99),
    nudge: holdOn,
    won: (_, tally) => tally.points > 0 && finishes(tally.kind),
    praise: "Two points, nice and easy",
    lost: wide,
  },
  {
    id: "slam",
    part: Part.Attack,
    title: "Slam",
    rows: [HOLDS, LETS_GO],
    places: [[ME, 0.3, 1.15]],
    mine: ME,
    theirs: THEM,
    uses: [Point.Main],
    next: stands(LET_GO),
    nudge: holdOn,
    won: (_, tally) => tally.points > 0 && dunks(tally.kind),
    praise: "Nobody stops that one",
    lost: wide,
  },
  {
    id: "three",
    part: Part.Attack,
    title: "Three Points",
    rows: [{ say: "Stop at the Line", does: [Does.Drag] }, HOLDS, LETS_GO_THEN],
    places: [[ME, 0, 11.7]],
    mine: ME,
    theirs: THEM,
    uses: [Point.Stick, Point.Main],
    lights: [BEHIND],
    next(s, tally, lean) {
      if (into(s, ME) >= 0) return climb(s, tally, LET_GO_THIN);
      if (!hasIt(s, ME)) return null;
      towards(s, ME, BEHIND[0], BEHIND[1], lean);
      return tally.lights > 0 && depth(s, ME) > LINE ? HOLD_NOW : DRAG;
    },
    nudge: holdOn,
    won: (_, tally) => tally.points >= 3,
    praise: "Three points",
    lost: (s, tally) => (tally.points > 0 ? TIPS.two : wide(s, tally)),
  },
  {
    id: "cross",
    part: Part.Attack,
    title: "Step Past",
    rows: [{ say: ["Flick Sideways", "Tap Q or E"], does: [Does.Flick] }, RUNS_PAST],
    places: [
      [ME, 0, 7.6],
      [THEM, 0, 6.3],
    ],
    mine: ME,
    theirs: THEM,
    uses: [Point.Flick, Point.Stick],
    next(s, tally, lean) {
      if (!hasIt(s, ME)) return null;
      if (did(tally, EventType.Cross) === 0) return FLICK;
      // Round them on the side they are on already, and on to the basket.
      const right = rightOf(s, s.players[THEM]?.x ?? 0);
      const side = rightOf(s, s.players[ME]?.x ?? 0) < right ? -1 : 1;
      towards(s, ME, right + side * 1.1, depth(s, THEM) - 1, lean);
      return DRAG;
    },
    won: (s, tally) => did(tally, EventType.Cross) > 0 && depth(s, ME) < depth(s, THEM) - 0.3,
    praise: "They are behind you",
    lost: (s, tally) => (did(tally, EventType.Cross) === 0 && depth(s, ME) < depth(s, THEM) - 0.6 ? TIPS.round : null),
  },
  {
    id: "fake",
    part: Part.Attack,
    title: "Fake a Shot",
    rows: [{ say: "Tap", does: [Does.Tap] }, HOLDS, LETS_GO],
    row: (_, tally) => (did(tally, EventType.Fake) === 0 ? 0 : undefined),
    places: [
      [ME, 0, 5.2],
      [THEM, 0, 4.0],
    ],
    mine: ME,
    theirs: THEM,
    uses: [Point.Main],
    tap: 10,
    next(s, tally) {
      const t = into(s, ME);
      if (!hasIt(s, ME)) return null;
      if (did(tally, EventType.Fake) === 0) {
        if (t < 0) return TAP;
        // Any longer than this and it is a shot.
        return t < 22 ? TAP_DOWN : t < TAKEOFF_TICK ? LET_GO_NOW : LET_GO;
      }
      if (t >= 0) return climb(s, tally, LET_GO_THIN);
      const q = s.players[THEM];
      return q?.act === Act.Jump && q.t > 18 ? HOLD_NOW : HOLD;
    },
    // They fall for it once.
    rival: [{ until: (s) => into(s, ME) >= 1, most: EVER }, { until: 2, hold: true }, { until: EVER }],
    won: (_, tally) => did(tally, EventType.Fake) > 0 && tally.points > 0,
    praise: "They fell for it",
    lost(s, tally) {
      if (did(tally, EventType.Release) === 0 || !settled(s)) return null;
      if (did(tally, EventType.Fake) === 0) return TIPS.first;
      return s.last.error < 0 ? TIPS.fakeEarly : TIPS.fakeLate;
    },
  },
  {
    id: "guard",
    part: Part.Defence,
    title: "Guard",
    rows: [{ say: "Hold to Put Hands Up", does: [Does.Hold] }],
    sign: "Defence",
    places: [
      [THEM, -0.8, 6.6],
      [ME, -0.7, 5.4],
    ],
    mine: ME,
    theirs: THEM,
    uses: [Point.Main],
    helped: true,
    next: (s) => (hasIt(s, THEM) && ready(s) ? HOLD : null),
    rival: [{ until: (s) => handsUp(s, 22), most: EVER }, { until: 44, stick: [0.6, 0] }, { until: 12 }, { until: (s) => into(s, THEM) >= 86, hold: true }, { until: EVER }],
    won: (s, tally) => did(tally, EventType.Block) > 0 || (theyDid(tally, EventType.Release) > 0 && s.last.team === 1 && s.last.contest > 0.5),
    praise: "They missed because of you",
    lost: (_, tally) => foul(tally) ?? (theyDid(tally, EventType.Release) > 0 ? TIPS.open : null),
  },
  {
    id: "switch",
    part: Part.Defence,
    title: "Switch",
    rows: [{ say: "Tap to Switch Player", does: [Does.Tap] }],
    // Far from the ball, and still where he can be seen: on a small phone the button takes the whole corner.
    places: [
      [6, -3.6, 6.2],
      [ME, -0.2, 3.1],
      [1, -2.7, 4.8],
    ],
    mine: ME,
    theirs: 6,
    uses: [Point.Second],
    tags: [[Point.Me, "You"]],
    next: (s) => (s.control[0] === ME ? CHANGE : null),
    won: (s) => s.control[0] !== ME,
    praise: "Now you are this one",
  },
  {
    id: "rebound",
    part: Part.Defence,
    title: "Rebound",
    rows: [
      { say: "Run to the Light", does: [Does.Drag] },
      { say: "Tap as It Falls", does: [Does.Wait, Does.Tap] },
    ],
    // From here, let go too soon, the ball comes high off the ring and down again a stride or two away.
    places: [
      [THEM, 2.6, 5.8],
      [ME, -1.3, 4.3],
    ],
    mine: ME,
    theirs: THEM,
    uses: [Point.Stick, Point.Main],
    lights: [DROPS],
    next(s, _, lean) {
      const p = s.players[ME];
      if (!p || !ready(s) || (s.ballMode === BallMode.Held && s.holder !== THEM) || s.ballMode === BallMode.Dead) return null;
      if (p.act === Act.Up) return TAP_NOW;
      // To where it will come down, and once it has, to wherever it is.
      const low = s.ballMode === BallMode.Loose && s.ball.y < 2;
      const way = attackSign(s.offence);
      if (low) toBall(s, lean);
      else towards(s, ME, DROPS[0], DROPS[1], lean);
      if ((low ? fromBall(s, ME) : off(s, ME, -way * DROPS[0], way * (HOOP_Z - DROPS[1]))) > 0.6) return s.ballMode === BallMode.Held ? DRAG : HURRY;
      return s.ball.touchedRim && s.ball.vy < 0 && s.ball.y < 3.45 ? TAP_NOW : WAIT;
    },
    // They are slow to go for it themselves: not before it has come down.
    rival: [
      { until: 12 },
      { until: (s) => into(s, THEM) >= 60, hold: true },
      { until: (s) => s.ballMode === BallMode.Loose && s.ball.y < 0.4, most: EVER },
      { until: (s) => s.holder >= 0, stick: (s, lean) => toBall(s, lean, THEM), most: EVER },
      { until: EVER },
    ],
    won: (_, tally) => did(tally, EventType.Pickup) > 0,
    praise: "The ball is yours",
    lost: (s, tally) => foul(tally) ?? (s.phase !== MatchPhase.Live || theyDid(tally, EventType.Pickup) > 0 ? TIPS.beaten : null),
  },
  {
    id: "score",
    part: Part.Rules,
    title: "Score and Clock",
    rows: [],
    sign: "The Rules",
    places: [
      [ME, 0, 7.6],
      [THEM, 0.3, 6],
    ],
    mine: ME,
    theirs: THEM,
    uses: [],
    board: true,
    show: [
      { until: TOLD, point: Point.Ours, say: "Your points are here, and theirs on the other side" },
      { until: TOLD, point: Point.Clock, say: "Two halves of a minute and a half. Most points wins" },
      { until: TOLD, point: Point.ShotClock, say: "Shoot before this one runs out, or they get the ball" },
    ],
  },
  {
    id: "foul",
    part: Part.Rules,
    title: "Fouls",
    rows: [],
    places: [
      [THEM, 0, 6.6],
      [ME, 0.75, 6.1],
    ],
    mine: ME,
    theirs: THEM,
    uses: [Point.Main],
    board: true,
    show: [
      { until: (s) => s.bounce === 27, point: Point.Main, say: "Reach while the ball is in their hand and it is a foul" },
      { until: 5, hold: true, pace: 0.3 },
      { until: 14, pace: 0.3 },
      { until: TOLD },
      { until: TOLD, point: Point.Rival, say: "So is running into somebody who is shooting" },
      { until: TOLD, point: Point.Fouls, say: "Two a half are free. After that they get free throws" },
    ],
  },
  {
    id: "free",
    part: Part.Rules,
    title: "Free Throws",
    rows: [HOLDS, LETS_GO],
    places: [[ME, 0, 4.2]],
    mine: ME,
    theirs: THEM,
    uses: [Point.Main],
    line: true,
    next: stands(LET_GO),
    nudge: holdOn,
    won: scored,
    praise: "One point",
    lost: wide,
  },
  {
    id: "stepback",
    part: Part.Moves,
    title: "Step-Back",
    rows: [{ say: ["Flick Down", "Tap C"], does: [Does.Flick] }, HOLDS, LETS_GO_THEN],
    sign: "New Moves",
    places: [
      [ME, 0, 4.7],
      [THEM, 0, 3.6],
    ],
    mine: ME,
    theirs: THEM,
    uses: [Point.Flick, Point.Main],
    open: Open.StepBack,
    next: (s, tally) => (turned(tally, Trick.Back) ? stands(LET_GO_THIN)(s, tally) : hasIt(s, ME) ? FLICK_BACK : null),
    nudge: holdOn,
    won: withIt(Trick.Back),
    praise: "They could not reach it",
    lost: wide,
  },
  {
    id: "alleyoop",
    part: Part.Moves,
    title: "Alley-Oop",
    rows: [
      { say: "Tap", does: [] },
      { say: "Tap as It Gets There", does: [] },
    ],
    row: (s) => (hasIt(s, ME) ? 0 : 1),
    places: [
      [ME, -2.2, 7.2],
      [MATE, 2.5, 3.5],
      [THEM, -0.6, 5.4],
      // Whoever guards that team-mate has lost him: the way up to the ring is free.
      [6, 3.2, 4.7],
    ],
    mine: ME,
    theirs: THEM,
    uses: [Point.Second, Point.Main],
    open: Open.AlleyOop,
    next(s) {
      if (hasIt(s, ME)) return s.throwT === 0 && lobOffered(s, ME) >= 0 ? CHANGE : null;
      const q = s.players[MATE];
      if (q?.trick !== Trick.Lob || q.tapped >= 0 || s.sentT >= 0) return null;
      const left = LOB_SURE - Math.max(into(s, MATE), 0);
      return left > BEFORE ? WAIT : left > 0 ? WAIT_NEAR : TAP_NOW;
    },
    won: withIt(Trick.Lob),
    praise: "Over all of them",
    lost: (s, tally) => (did(tally, EventType.Release) > 0 && settled(s) && tally.points === 0 ? (s.last.error < 0 ? TIPS.lobEarly : TIPS.lobLate) : null),
  },
  {
    id: "fire",
    part: Part.Moves,
    title: "On Fire",
    rows: [{ say: "Three in a Row", does: [] }, HOLDS, LETS_GO_THEN],
    places: [[ME, ...BEHIND]],
    mine: ME,
    theirs: THEM,
    uses: [Point.Main],
    open: Open.Fire,
    run: HOT_STREAK,
    next: stands(LET_GO_THIN),
    nudge: holdOn,
    won: scored,
    praise: "Easier until you miss",
    lost: wide,
  },
  {
    id: "spin",
    part: Part.Moves,
    title: "Spin Move",
    rows: [RUNS, { say: ["Flick Up", "Tap V"], does: [Does.Flick] }, RUNS_PAST],
    row: (_, tally) => (turned(tally, Trick.Spin) ? 2 : undefined),
    places: [
      [ME, 0.25, 8.4],
      [THEM, 0, 5.4],
    ],
    mine: ME,
    theirs: THEM,
    uses: [Point.Stick, Point.Flick],
    open: Open.Spin,
    next(s, tally, lean) {
      const p = s.players[ME];
      const q = s.players[THEM];
      if (!p || !q || !hasIt(s, ME)) return null;
      const across = rightOf(s, p.x - q.x);
      if (turned(tally, Trick.Spin)) {
        towards(s, ME, rightOf(s, q.x) + (across < 0 ? -1.1 : 1.1), depth(s, THEM) - 1, lean);
        return DRAG;
      }
      // Right at them, for as long as they are ahead.
      const ahead = depth(s, ME) - depth(s, THEM);
      towards(s, ME, ahead > 0 ? rightOf(s, q.x) : 0, ahead > 0 ? depth(s, THEM) : 0, lean);
      if (ahead < 0.2 || Math.abs(across) > ASIDE || ahead > SPIN_AT + 0.7) return DRAG;
      return ahead < SPIN_AT && p.vx * p.vx + p.vz * p.vz > SPIN_FROM * SPIN_FROM + 1 ? FLICK_ROUND : DRAG_NEAR;
    },
    won: (s, tally) => turned(tally, Trick.Spin) && depth(s, ME) < depth(s, THEM) - 0.3,
    praise: "They have lost you",
    lost: (s, tally) => (!turned(tally, Trick.Spin) && depth(s, ME) < depth(s, THEM) - 0.6 ? TIPS.spin : null),
  },
  {
    id: "round",
    part: Part.Moves,
    title: "360 Dunk",
    rows: [RUNS, HOLDS, SLIDES, LETS_GO_THEN],
    row: adding(Trick.Round, 2),
    places: [[ME, 0.9, 7.6]],
    mine: ME,
    theirs: THEM,
    uses: [Point.Stick, Point.Main, Point.Flick],
    open: Open.Round,
    next: adds(
      drives((s) => s.players[ME]?.dunkAt ?? -99, LET_GO_THIN),
      Trick.Round,
      ROUND_AT,
      ROUND_LAST,
    ),
    nudge: holdOn,
    won: withIt(Trick.Round),
    praise: "All the way round",
    lost: without(Trick.Round, TIPS.plain),
  },
  {
    id: "euro",
    part: Part.Moves,
    title: "Euro Step",
    rows: [RUNS, HOLDS, SLIDES, LETS_GO_THEN],
    row: adding(Trick.Euro, 2),
    places: [
      [ME, 1.5, 6.4],
      [THEM, 0.35, 1.5],
    ],
    mine: ME,
    theirs: THEM,
    uses: [Point.Stick, Point.Main, Point.Flick],
    open: Open.Euro,
    next: adds(
      drives((s) => s.players[ME]?.layAt ?? -99),
      Trick.Euro,
      EURO_AT,
      EURO_LAST,
    ),
    nudge: holdOn,
    won: withIt(Trick.Euro),
    praise: "Right round them",
    lost: without(Trick.Euro, TIPS.plain),
  },
  {
    id: "fade",
    part: Part.Moves,
    title: "Fadeaway",
    rows: [HOLDS, { say: ["Pull Back", "Hold S"], does: [Does.Drag] }, LETS_GO_THEN],
    row: adding(Trick.Fade, 1),
    places: [
      [ME, 0, 4.6],
      [THEM, 0, 3.6],
    ],
    mine: ME,
    theirs: THEM,
    uses: [Point.Main, Point.Stick],
    open: Open.Fade,
    next(s, tally, lean) {
      const t = into(s, ME);
      const fades = turned(tally, Trick.Fade);
      if (t < 0 || t > (fades ? TAKEOFF_TICK + 6 : TAKEOFF_TICK - 2) || !hasIt(s, ME)) return stands(LET_GO_FIRST)(s, tally);
      lean.up = -1;
      return fades ? PULL_ON : PULL_NOW;
    },
    // Their hands are up the whole time.
    rival: [{ until: EVER, hold: true }],
    nudge: holdOn,
    won: withIt(Trick.Fade),
    praise: "Out of their reach",
    lost: without(Trick.Fade, TIPS.fade),
  },
];
