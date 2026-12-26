// The words the Demo is written in: something to point at, something a thumb does with it, and how fast
// time goes by meanwhile. And two thumbs that go through a list of things beat by beat, for the side
// nobody plays and for the few things that are only told.
import { Move, NEUTRAL, packCommand, PASS, STICK_MAX } from "../sim/match/command";
import { attackSign } from "../sim/match/court";
import type { MatchState } from "../sim/match/state";

/** Something on the screen or on the court for the finger to point at. */
export const Point = {
  Stick: 0,
  Main: 1,
  Second: 2,
  /** Where a thumb flicks from, on the right. */
  Flick: 3,
  Me: 4,
  Rival: 5,
  /** The ring the side with the ball attacks. */
  Ring: 6,
  Light: 7,
  Ours: 8,
  Theirs: 9,
  Clock: 10,
  ShotClock: 11,
  Fouls: 12,
} as const;
export type Point = (typeof Point)[keyof typeof Point];
/** There is nothing to point at. */
export const NOWHERE = -1;

/** Of the controls a lesson has a use for, the first that is the right hand's. */
export function rightOf(uses: readonly Point[]): Point | typeof NOWHERE {
  for (let i = 0; i < uses.length; i++) {
    const point = uses[i];
    if (point !== undefined && point !== Point.Stick) return point;
  }
  return NOWHERE;
}

/** What a thumb does with a control. The word for it stands beside the control. To slide is to flick with the thumb down on the button. */
export const Does = { Drag: 0, Hold: 1, LetGo: 2, Tap: 3, Flick: 4, Wait: 5, Slide: 6 } as const;
export type Does = (typeof Does)[keyof typeof Does];

/** Which way a flick or a slide goes, on the screen. */
export const Way = { Right: 1, Left: 2, Up: 3, Down: 4 } as const;
export type Way = (typeof Way)[keyof typeof Way];

/** The one thing there is to do right now. */
export interface Cue {
  at: Point;
  does: Does;
  /** How fast time goes by for as long as this is what there is to do: 1 is a match's own pace. */
  pace: number;
  /** Time is only held back until somebody has begun on it. */
  waits?: true;
  /** Which way, where it is a flick or a slide. */
  way?: Way;
  /** The button stays down meanwhile. */
  held?: true;
}

/** Something done once, as a beat begins: the second button, or a flick across the screen. */
export const Tap = { None: 0, Second: 1, Left: 2, Right: 3, Up: 4, Down: 5 } as const;
export type Tap = (typeof Tap)[keyof typeof Tap];

/** The flick that goes a way. */
export const FLICKS: Readonly<Record<Way, Tap>> = { [Way.Right]: Tap.Right, [Way.Left]: Tap.Left, [Way.Up]: Tap.Up, [Way.Down]: Tap.Down };

/** What is said, for thumbs and, where it differs, for keys. */
export type Words = string | readonly [touch: string, keys: string];

/** A stick as the screen has it: to the right, and up. Flat out is 1. */
export interface Lean {
  right: number;
  up: number;
}

/** A beat that lasts until somebody taps to go on. */
export const TOLD = -1;
/** A beat that goes on for as long as there is nothing else to do. */
export const EVER = Number.POSITIVE_INFINITY;

/** What is said to somebody with thumbs on the glass, or to somebody with a keyboard. */
export function wordsFor(words: Words, touch: boolean): string {
  return typeof words === "string" ? words : words[touch ? 0 : 1];
}

export interface Beat {
  /** How long it lasts: so many steps, until something is so, or until it is tapped away. */
  until: number | ((s: MatchState) => boolean);
  /** The most steps it waits for something to be so. Nothing here may wait for ever, but for what waits for a person. */
  most?: number;
  /** Where the left thumb holds the stick. Left out, it is off the screen. */
  stick?: readonly [right: number, up: number] | ((s: MatchState, out: Lean) => void);
  /** The right thumb is down on the button. */
  hold?: boolean;
  tap?: Tap;
  pace?: number;
  /** What a hand is at when it is not pressing anything, or on its way to before it does. */
  point?: Point;
  /** What is said from here on. */
  say?: Words;
}

const MOST = 600;
const NOTHING: readonly Beat[] = [];

/** Two thumbs that do as they are told. */
export class Hand {
  /** Which beat it is at, and how many steps into it. */
  at = 0;
  t = 0;
  /** Where the stick is. */
  readonly lean: Lean = { right: 0, up: 0 };
  private beats: readonly Beat[] = NOTHING;
  private round = false;

  /** Starts on `beats`. With `round` it begins again at the end. */
  play(beats: readonly Beat[], round = false): void {
    this.beats = beats;
    this.at = 0;
    this.t = 0;
    this.lean.right = this.lean.up = 0;
    this.round = round && beats.length > 0;
  }

  get beat(): Beat | undefined {
    return this.beats[this.at];
  }

  get over(): boolean {
    return this.at >= this.beats.length;
  }

  /** It waits for somebody who has read what it says. */
  get told(): boolean {
    return this.beat?.until === TOLD;
  }

  /** The last thing said, up to the beat it is at. */
  get said(): Words {
    for (let i = Math.min(this.at, this.beats.length - 1); i >= 0; i--) {
      const say = this.beats[i]?.say;
      if (say !== undefined) return say;
    }
    return "";
  }

  /** Goes on to the next beat, whatever this one was waiting for. */
  on(): void {
    this.at++;
    this.t = 0;
    if (this.round && this.at >= this.beats.length) this.at = 0;
  }

  /** For somebody who has seen enough: to the end of what is being shown, and from there to the next thing said. */
  skip(): void {
    if (this.told) this.on();
    else while (!this.over && !this.told) this.on();
  }

  private finished(b: Beat, s: MatchState): boolean {
    if (typeof b.until === "function") return b.until(s) || this.t >= (b.most ?? MOST);
    return b.until !== TOLD && this.t >= b.until;
  }

  /** What the thumbs come to for the step about to run. */
  command(s: MatchState): number {
    // Each beat is looked at once at the most, so a round of beats that are all over cannot spin here.
    for (let i = this.beats.length; i > 0; i--) {
      const b = this.beat;
      if (!b || !this.finished(b, s)) break;
      this.on();
    }
    const b = this.beat;
    const lean = this.lean;
    lean.right = lean.up = 0;
    if (!b) return NEUTRAL;
    if (typeof b.stick === "function") b.stick(s, lean);
    else if (b.stick) {
      lean.right = b.stick[0];
      lean.up = b.stick[1];
    }
    const tap = this.t === 0 ? (b.tap ?? Tap.None) : Tap.None;
    this.t++;
    return command(lean, b.hold === true, tap, attackSign(s.offence));
  }
}

/** One command for the match, from thumbs as the screen has them. `way` is the sign of the z the side with the ball attacks: up the screen. */
export function command(lean: Readonly<Lean>, held: boolean, tap: Tap, way: number): number {
  const along = tap === Tap.Up || tap === Tap.Down;
  const flick = tap === Tap.Second ? PASS : tap === Tap.Left ? way : tap === Tap.Right ? -way : along ? 1 : 0;
  const move = tap === Tap.Up ? Move.Spin : tap === Tap.Down ? Move.Back : Move.Cross;
  return packCommand(sevenths(-way * lean.right), sevenths(way * lean.up), held, flick, move);
}

function sevenths(share: number): number {
  return Math.max(-STICK_MAX, Math.min(STICK_MAX, Math.round(share * STICK_MAX))) + 0;
}
