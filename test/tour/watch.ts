// Sits at the Demo as somebody would, frame by frame, and notes down what happens on the court.
import { Pad } from "../../src/input/pad";
import { eventTick } from "../../src/input/timing";
import { advanceClock, createClock } from "../../src/sim/clock";
import { SIM_HZ } from "../../src/sim/constants";
import { EventType } from "../../src/sim/events";
import { Move, NEUTRAL, STICK_MAX } from "../../src/sim/match/command";
import { attackSign } from "../../src/sim/match/court";
import { Act, type MatchState } from "../../src/sim/match/state";
import { type Cue, Does, Point, Way } from "../../src/tour/script";
import { STEPS, type StepId } from "../../src/tour/steps";
import { Tour, Turn } from "../../src/tour/tour";
import { Main, mainAction } from "../../src/ui/actions";

export interface Seen {
  type: number;
  by: number;
  strength: number;
  /** The step of the match. */
  at: number;
}

export interface Notes {
  events: Seen[];
  /** Everything the button said, in order, each time it changed. */
  buttons: Main[];
  /** How long it took, in seconds on a watch and not in the match. */
  seconds: number;
  /** The match as it stood just before the floor was set for whatever comes next. */
  end: MatchState;
  /** How many of the lights were run to. */
  lights: number;
}

/** One picture on the screen. */
export const FRAME = 1 / 60;
/** The lessons somebody has a go at themselves. The others are only seen, or told. */
export const TRIED = STEPS.filter((step) => step.next && !step.watched);
/** Longer than this and nobody is still there. */
const PATIENCE = 90;
/** What somebody sees is a little behind, and a shot of theirs is let go that much earlier to make up for it (src/match.ts). In steps, and more than most phones need. */
const PHONE_LAGS = 0.04 * SIM_HZ;

/** Whoever has their thumbs on the glass: one frame of it, and what that comes to for the match. */
export interface Thumbs {
  down: boolean;
  leaning: boolean;
  look(tour: Tour, clockMs: number): void;
  command(tick: number): number;
}

/** Nobody at all. */
export const nobody: Thumbs = { down: false, leaning: false, look: () => undefined, command: () => NEUTRAL };

/** Somebody who does the same thing at every step of the match, whatever there is on the screen. */
export function doing(own: (s: MatchState) => number, down = false, leaning = false): Thumbs {
  let s: MatchState | null = null;
  return {
    down,
    leaning,
    look: (tour) => void (s = tour.match.state),
    command: () => (s ? own(s) : NEUTRAL),
  };
}

/**
 * Somebody who has never seen the game. They read what there is to do off the screen, and it takes them `slow`
 * seconds to do it. Through the same pad as a real pair of thumbs.
 */
export class Newcomer implements Thumbs {
  private readonly pad = new Pad();
  private does: number = -1;
  private at: number = -1;
  private t = 0;
  private done = false;

  /** A tap of theirs is down for `taps` seconds. */
  constructor(
    readonly slow: number,
    readonly taps = 0.13,
  ) {}

  get down(): boolean {
    return this.pad.down;
  }

  get leaning(): boolean {
    return this.pad.stickX !== 0 || this.pad.stickZ !== 0;
  }

  look(tour: Tour, bankedMs: number): void {
    const { pad } = this;
    // While it is being shown they sit and watch.
    const cue: Cue | null = tour.turn === Turn.Yours && !tour.rewinding ? tour.cue : null;
    if (!cue) {
      this.does = this.at = -1;
      pad.setStick(0, 0);
      if (pad.down) pad.release(tour.match.state.tick, 0);
      return;
    }
    if (cue.does !== this.does || cue.at !== this.at) {
      // A thumb that is down stays down for as long as it takes to see that it should not be.
      this.does = cue.does;
      this.at = cue.at;
      this.t = 0;
      this.done = false;
    } else this.t += FRAME;
    if (this.t < this.slow) return;
    const now = eventTick(tour.match.state.tick, bankedMs, 0, 0, 0, tour.pace);
    const way = attackSign(tour.match.state.offence);
    if (cue.does === Does.Drag) pad.setStick(-way * tour.lean.right, way * tour.lean.up);
    else if (cue.does === Does.Hold) {
      pad.press(now);
      pad.setStick(0, 0);
    } else if (cue.does === Does.LetGo) pad.release(now, tour.match.state.players[0]?.act === Act.Shoot ? PHONE_LAGS * tour.pace : 0);
    else if (cue.does === Does.Flick || cue.does === Does.Slide) {
      if (!this.done) {
        if (cue.way === Way.Up || cue.way === Way.Down) pad.swipe(1, cue.way === Way.Up ? Move.Spin : Move.Back);
        else pad.swipe(cue.way === Way.Left ? way : -way);
      }
      this.done = true;
    } else if (cue.does === Does.Tap) {
      if (cue.at === Point.Second) {
        if (!this.done) pad.pass();
        this.done = true;
      } else if (this.t >= this.slow + this.taps) {
        pad.release(now, 0);
        this.done = true;
      } else if (!this.done) pad.press(now);
    }
  }

  command(tick: number): number {
    return this.pad.command(tick);
  }
}

export function stepOf(id: StepId): number {
  const at = STEPS.findIndex((s) => s.id === id);
  if (at < 0) throw new Error(`No step called ${id}`);
  return at;
}

/** A step as it opens: with whoever is there watching. */
export function open(id: StepId): Tour {
  const tour = new Tour();
  tour.go(stepOf(id));
  return tour;
}

/** The person's own go at a step, for somebody who has passed over the showing of it. */
export function begin(id: StepId): Tour {
  const tour = open(id);
  if (tour.step?.next && !tour.step.watched) {
    tour.on();
    run(tour, () => tour.turn === Turn.Watch);
  }
  return tour;
}

/** Goes on, a picture at a time, for as long as `going` says. A slow phone has fewer pictures in a second: each of them is there for `frame` seconds. */
export function run(tour: Tour, going: (s: MatchState, seconds: number) => boolean, who: Thumbs = nobody, frame = FRAME): Notes {
  const s = tour.match.state;
  const ev = tour.match.events;
  const clock = createClock();
  const notes: Notes = { events: [], buttons: [], seconds: 0, end: tour.match.snapshot(), lights: 0 };
  while (going(s, notes.seconds)) {
    notes.seconds += frame;
    if (notes.seconds > PATIENCE) throw new Error(`Still waiting at ${STEPS[tour.at]?.id}, turn ${tour.turn}, ${tour.cue ? Object.keys(Does)[tour.cue.does] : "nothing to do"}`);
    who.look(tour, clock.acc);
    tour.flow(frame, who.down, who.leaning);
    const steps = advanceClock(clock, frame * 1000 * tour.pace);
    for (let i = 0; i < steps; i++) {
      tour.match.save(notes.end);
      const said = mainAction(s, 0);
      if (said !== Main.None && notes.buttons.at(-1) !== said) notes.buttons.push(said);
      ev.count = 0;
      const { at, turn } = tour;
      tour.run(who.command(s.tick));
      notes.lights = Math.max(notes.lights, tour.reached);
      for (let k = 0; k < ev.count; k++) {
        const e = ev.items[k];
        if (e) notes.events.push({ type: e.type, by: e.by, strength: e.strength, at: s.tick });
      }
      if (tour.at !== at || tour.turn !== turn) break;
    }
    // There is no page here to cover a change of scene.
    if (tour.leaving) tour.change();
  }
  return notes;
}

/** Watches a step being shown, up to where everybody goes back to their places. What is only told is tapped through. `row` is how much of the move has been ticked off by then. */
export function watch(id: StepId): Notes & { tour: Tour; row: number } {
  const tour = open(id);
  const { at } = tour;
  let row = 0;
  const notes = run(tour, () => {
    if (tour.at === at && tour.told) tour.on();
    const going = tour.at === at && tour.turn === Turn.Watch && !tour.rewinding && !tour.leaving;
    if (going) row = tour.row;
    return going;
  });
  return { ...notes, tour, row };
}

/** Has a go at a step as somebody would who has never seen it. */
export function tries(tour: Tour, slow = 0.5): Notes {
  const { at } = tour;
  return run(tour, () => tour.at === at && tour.turn === Turn.Yours, new Newcomer(slow));
}

export const steps = (seconds: number): number => Math.round(seconds * SIM_HZ);
export const stickOf = (right: number, up: number, s: MatchState): [number, number] => {
  const way = attackSign(s.offence);
  return [Math.round(-way * right * STICK_MAX), Math.round(way * up * STICK_MAX)];
};
export const happened = (n: Notes, type: number, by?: number): boolean => n.events.some((e) => e.type === type && (by === undefined || e.by === by));
export const first = (n: Notes, type: number): number => n.events.find((e) => e.type === type)?.at ?? -1;
export { EventType };
