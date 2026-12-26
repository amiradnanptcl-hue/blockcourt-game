// What the page of the Demo offers, worked out from where the tour is: whose turn it is, what its two buttons
// say, how what is said is lit, and the one word beside the control there is something to do with. tourHud.ts
// draws it. Whatever is only shown is violet and quiet. Whatever is theirs to do is gold.
import { Does, type Lean, NOWHERE, Point, type Words, wordsFor } from "../tour/script";
import { Part } from "../tour/steps";
import { Shout, type Tour, Turn } from "../tour/tour";
import { DOES, LABELS } from "./labels";

/** How what is said is lit: watch this, now you, why it did not come off, or well done. */
export const Tone = { Watch: 0, Yours: 1, Tip: 2, Done: 3 } as const;
export type Tone = (typeof Tone)[keyof typeof Tone];

/** Whose turn it is, over the name of the lesson. After a miss it is still theirs. */
export const MODES: Readonly<Record<Tone, string>> = { [Tone.Watch]: LABELS.watch, [Tone.Yours]: LABELS.yourTurn, [Tone.Tip]: LABELS.yourTurn, [Tone.Done]: LABELS.done };
/** The same in big letters, for a moment. */
export const SHOUTS: Readonly<Record<Shout, string>> = { [Shout.None]: "", [Shout.Watch]: LABELS.watch, [Shout.Yours]: LABELS.yourTurn };

export interface Offer {
  tone: Tone;
  /** What the button on the right says, or nothing for no button. It is loud when it is the thing to do next. */
  next: string;
  loud: boolean;
  /** What the one on the left says, or nothing for no button. */
  back: string;
}

export function createOffer(): Offer {
  return { tone: Tone.Watch, next: "", loud: true, back: "" };
}

export function offer(tour: Tour, out: Offer): void {
  const { coming } = tour;
  out.next = out.back = "";
  out.loud = false;
  if (coming === Turn.Watch) {
    out.tone = Tone.Watch;
    // What is told waits for them. What is shown is soon over, and only somebody who has seen enough wants out of it.
    const told = !tour.step?.next;
    out.next = told ? LABELS.next : LABELS.skipStep;
    out.loud = told;
    if (told) out.back = LABELS.back;
  } else if (coming === Turn.Done) out.tone = Tone.Done;
  else if (tour.missed && !tour.rewinding) out.tone = Tone.Tip;
  else {
    // Their thumbs are busy right beside these, and they are not what there is to do.
    out.tone = Tone.Yours;
    out.next = LABELS.skipStep;
    out.back = LABELS.showMe;
  }
}

/** What the colour of the word beside the control says: there is only to wait or to watch, it is what to do, time stands still for it, or they are doing it right. */
export const Mood = { Wait: 0, Go: 1, Now: 2, Good: 3 } as const;
export type Mood = (typeof Mood)[keyof typeof Mood];

export interface Call {
  /** What to do, or nothing. */
  word: string;
  /** The control it is done with. */
  at: Point | typeof NOWHERE;
  mood: Mood;
}

export function createCall(): Call {
  return { word: "", at: NOWHERE, mood: Mood.Wait };
}

export function tell(tour: Tour, touch: boolean, out: Call): void {
  const cue = tour.step?.watched ? null : tour.cue;
  out.word = cue ? wordsFor(DOES[cue.does], touch) : "";
  out.at = cue ? cue.at : NOWHERE;
  // Nobody is asked for anything while it is shown, and to wait is not to do anything.
  const quiet = !cue || tour.turn === Turn.Watch || cue.does === Does.Wait;
  out.mood = quiet ? Mood.Wait : tour.busy ? Mood.Good : cue.waits ? Mood.Now : Mood.Go;
}

type Names = readonly (readonly [Point, Words])[];
const NOBODY: Names = [];
const ONLY_ME: Names = [[Point.Me, LABELS.you]];

/** The names on the court right now: until the first thing has been done, and out of the way of the ball after that. */
export function namesOn(tour: Tour): Names {
  const { cue, step } = tour;
  // Who they are stays there for as long as there is a whole match to follow. Where to score is added once the ball is theirs.
  if (step?.watched) return tour.match.state.offence === 0 ? (step.tags ?? NOBODY) : ONLY_ME;
  return cue && step?.tags && cue.at === step.uses[0] ? step.tags : NOBODY;
}

/** The page with the list of lessons: in the middle of the Demo, once somebody can play, once they know the whole game, at the end of it, and after the one lesson they came for. */
export const Page = { List: 0, Enough: 1, Over: 2, Whole: 3, Learnt: 4 } as const;
export type Page = (typeof Page)[keyof typeof Page];

/** The page it stops at, where it stops by itself. */
export function restPage(tour: Tour): Page {
  if (tour.alone) return Page.Learnt;
  if (tour.over) return Page.Over;
  return tour.step?.part === Part.Moves ? Page.Whole : Page.Enough;
}

/** Where a button on it leads: on with the Demo, to a match, or to the home screen. */
export const Leads = { On: 0, Match: 1, Home: 2 } as const;
export type Leads = (typeof Leads)[keyof typeof Leads];

interface Leaf {
  head: string;
  note: string;
  /** The loud button and the quiet one, and where they lead. */
  go: string;
  goes: Leads;
  out: string;
  leaves: Leads;
}

export const PAGES: Readonly<Record<Page, Leaf>> = {
  [Page.List]: { head: LABELS.lessons, note: "", go: LABELS.carryOn, goes: Leads.On, out: LABELS.leaveTour, leaves: Leads.Home },
  [Page.Enough]: { head: LABELS.enough, note: "That is all a match needs. The rest makes you better", go: LABELS.play, goes: Leads.Match, out: LABELS.more, leaves: Leads.On },
  [Page.Whole]: { head: LABELS.ready, note: "That is the whole game. More moves open as you play. Try them here first", go: LABELS.play, goes: Leads.Match, out: LABELS.tryNew, leaves: Leads.On },
  [Page.Learnt]: { head: LABELS.yours, note: "Use it in your next match", go: LABELS.play, goes: Leads.Match, out: LABELS.toMenu, leaves: Leads.Home },
  [Page.Over]: { head: LABELS.ready, note: "That is the whole game. Go over anything again, or play a match", go: LABELS.play, goes: Leads.Match, out: LABELS.toMenu, leaves: Leads.Home },
};

/** A key is down for a way within three eighths of a turn of its own. */
const HELD = 0.38;

/** Which of up, left, down and right are held to send somebody the way `lean` says. */
export function keysFor(lean: Readonly<Lean>, out: boolean[]): void {
  const least = Math.hypot(lean.right, lean.up) * HELD;
  out[0] = lean.up > least;
  out[1] = lean.right < -least;
  out[2] = lean.up < -least;
  out[3] = lean.right > least;
}
