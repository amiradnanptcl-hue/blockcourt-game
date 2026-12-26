// What the two hands on the screen are doing: the left one at the stick, the right one at everything else.
// While something is shown they are there from start to end, and do what the match is being told. On somebody's
// own go they stay away, and come only to whoever does not begin: then they do what there is to do, on the
// control it is done with, over and over until it is being done.
import { Does, type Lean, NOWHERE, Point, rightOf, Tap, Way } from "./script";
import type { Step } from "./steps";
import { type Tour, Turn } from "./tour";

export interface Pointing {
  /** There is a stick to be seen, with a hand at it or without. */
  stick: boolean;
  /** The left hand is at it, and drags it the way `lean` says. */
  left: boolean;
  drag: boolean;
  readonly lean: Lean;
  /** What the right hand is at, or nothing, and whether it is down on it. */
  right: Point | typeof NOWHERE;
  down: boolean;
  /** It taps right now, or flicks, and which way: 0 is not at all. */
  tap: boolean;
  flick: Way | 0;
  /** Which tap or flick was the last to be drawn, so that each is drawn once. */
  seen: number;
  /** What the right hand was at last, in which scene. */
  last: Point | typeof NOWHERE;
  scene: number;
}

export function createPointing(): Pointing {
  return { stick: false, left: false, drag: false, lean: { right: 0, up: 0 }, right: NOWHERE, down: false, tap: false, flick: 0, seen: 0, last: NOWHERE, scene: -1 };
}

/** Seconds from one time a hand does something to the next, and how long after it has come it begins. */
const DRAG_ROUND = 1.3;
const HOLD_ROUND = 2;
const LET_GO_ROUND = 1;
const TAP_ROUND = 0.7;
const FLICK_ROUND = 1.1;
const LANDS = 0.22;
/** How long it stays down to show that it holds, and how long before it lets go again. */
const HOLDS = 1.5;
const LEAVES = 0.72;

/** The way of each flick. */
const WAYS: Readonly<Record<Tap, Way | 0>> = { [Tap.None]: 0, [Tap.Second]: 0, [Tap.Left]: Way.Left, [Tap.Right]: Way.Right, [Tap.Up]: Way.Up, [Tap.Down]: Way.Down };

/** Works out where the hands belong. */
export function pointAt(tour: Tour, out: Pointing): void {
  const { lean } = out;
  out.stick = out.left = out.drag = out.down = out.tap = false;
  out.right = NOWHERE;
  out.flick = 0;
  lean.right = lean.up = 0;
  if (out.scene !== tour.scene) {
    out.scene = tour.scene;
    out.last = NOWHERE;
  }
  const { cue, step } = tour;
  // Nobody has a hand in what is over, and in what is only seen.
  if (tour.past || step?.watched) return;
  if (tour.turn === Turn.Watch) {
    if (step?.next) shown(tour, step, out);
    else told(tour, out);
    out.stick = out.left;
    // What is over in a moment is drawn once, whatever there is to do by now.
    if (tour.thumbs.taps !== out.seen) {
      out.seen = tour.thumbs.taps;
      out.tap = tour.thumbs.did === Tap.Second;
      out.flick = WAYS[tour.thumbs.did];
    }
    out.last = out.right;
    return;
  }
  if (!cue || tour.turn !== Turn.Yours || tour.leaving) return;
  // The stick is there from the start: it is not to be seen before a thumb comes down, and nobody can know of it.
  out.stick = cue.at === Point.Stick && (!tour.leans || tour.idle >= 0);
  // Whoever is doing it needs no help with it, and may stop for a moment.
  if (tour.idle < 0) return;
  const t = tour.idle;
  if (cue.at === Point.Stick) {
    out.left = true;
    // Down in the middle, out to the way to go, and up again.
    const at = t % DRAG_ROUND;
    const share = at < LANDS || at > DRAG_ROUND - 0.15 ? 0 : Math.min(1, (at - LANDS) / 0.22);
    out.drag = share > 0;
    lean.right = tour.lean.right * share;
    lean.up = tour.lean.up * share;
    // The other thumb stays where it is meanwhile.
    if (cue.held) out.right = Point.Main;
    out.down = cue.held === true;
    return;
  }
  out.right = cue.at;
  if (cue.does === Does.Hold) {
    const at = t % HOLD_ROUND;
    out.down = at >= LANDS && at < LANDS + HOLDS;
  } else if (cue.does === Does.LetGo) out.down = t % LET_GO_ROUND > LEAVES;
  else if (cue.does === Does.Tap) out.tap = once(out, t, TAP_ROUND);
  else if (cue.does === Does.Flick || cue.does === Does.Slide) {
    out.down = cue.does === Does.Slide;
    if (once(out, t, FLICK_ROUND)) out.flick = cue.way ?? Way.Right;
  }
}

/** Whether something that is done every so many seconds is to be drawn now. */
function once(out: Pointing, t: number, every: number): boolean {
  const count = t < LANDS ? 0 : -1 - Math.floor((t - LANDS) / every);
  if (count === out.seen) return false;
  out.seen = count;
  return count < 0;
}

/** The thumbs that show how it is done. They stay over what they are for, whether there is something to do with it or not. */
function shown(tour: Tour, step: Step, out: Pointing): void {
  const { cue, thumbs } = tour;
  out.left = tour.uses(Point.Stick);
  if (cue && cue.at !== Point.Stick) out.right = cue.at;
  else if (cue?.held) out.right = Point.Main;
  else out.right = out.last === NOWHERE ? rightOf(step.uses) : out.last;
  out.drag = thumbs.leans;
  if (thumbs.leans) {
    out.lean.right = tour.lean.right;
    out.lean.up = tour.lean.up;
  }
  out.down = thumbs.down;
}

/** What is only told: something is pointed at, or done for them. */
function told(tour: Tour, out: Pointing): void {
  const { beat, lean } = tour.hand;
  if (!beat) return;
  out.down = beat.hold === true;
  out.left = beat.stick !== undefined;
  out.lean.right = lean.right;
  out.lean.up = lean.up;
  out.drag = lean.right !== 0 || lean.up !== 0;
  if (out.down) out.right = Point.Main;
  else if (beat.point !== undefined) out.right = beat.point;
}
