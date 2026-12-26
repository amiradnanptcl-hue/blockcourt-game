// How somebody gets on against the computer. Each level has five steps, and a win goes one up. A loss
// never takes one away: after two in a row the next match is played a step easier, and a step more
// with every loss after that, until the next win. No page and no storage in here: match.ts asks it
// which rules to play by, and tells it how a match came out.
import type { OneOnOne } from "../levels/oneOnOne";
import type { CourtName } from "../levels/courts";
import { STEPS } from "../levels/steps";
import type { OfLevel } from "../sim/season/played";
import { type NewMove, openAfter, openedAt } from "./moves";

/** How somebody stands on one level. */
export interface Climb {
  /** How many of its steps they have beaten, from none to all of them. */
  up: number;
  /** Matches lost on it since the last win. */
  lost: number;
}

export interface Progress {
  /** Matches played to the end against the computer, won or lost, at any level. */
  played: number;
  /** By the id of a level. */
  climbs: Readonly<Record<string, Climb>>;
  /** For winning and for goals: what they open is in goals/looks.ts. */
  stars: number;
}

/** Somebody who has never been here. */
export const START: Progress = { played: 0, climbs: {}, stars: 0 };
const FRESH: Climb = { up: 0, lost: 0 };

export function climbOf(p: Progress, level: string): Climb {
  return p.climbs[level] ?? FRESH;
}

/** So many losses in a row before the computer holds back. */
const PATIENT = 2;

/** The step they have got to, counted through all the levels of this kind of match. */
function stepOf(p: Progress, levels: readonly OneOnOne[], index: number): number {
  return index * STEPS + Math.min(climbOf(p, levels[index]?.id ?? "").up, STEPS - 1);
}

/** How many steps easier than theirs the next match on this level is. */
export function easierBy(p: Progress, levels: readonly OneOnOne[], index: number): number {
  const { lost } = climbOf(p, levels[index]?.id ?? "");
  return Math.min(Math.max(0, lost - PATIENT + 1), stepOf(p, levels, index));
}

/** The step at which the next match on a level is really played. After losses that can be one of the level before. */
export const stepFor = (p: Progress, levels: readonly OneOnOne[], index: number): number => stepOf(p, levels, index) - easierBy(p, levels, index);

/** A match at that step as this person plays it: with the moves that are open to them. */
export const matchAt = (p: Progress, size: number, step: number, court: CourtName): OfLevel => ({ size, step, open: openAfter(p.played), court });

/** What a match has changed. */
export interface After {
  progress: Progress;
  /** They are a step further up than before. */
  climbed: boolean;
  /** That was the last step of the level. */
  done: boolean;
  /** The computer had held back, and plays at their own step again. */
  back: boolean;
  /** How many steps easier the next one is. */
  easier: number;
  /** The move it has opened. */
  move: NewMove | null;
}

/** A match on a level has been played to the end. */
export function finished(p: Progress, levels: readonly OneOnOne[], index: number, won: boolean): After {
  const id = levels[index]?.id ?? "";
  const { up, lost } = climbOf(p, id);
  const helped = easierBy(p, levels, index) > 0;
  const climbed = won && !helped && up < STEPS;
  const climb: Climb = won ? { up: climbed ? up + 1 : up, lost: 0 } : { up, lost: lost + 1 };
  const progress: Progress = { ...p, played: p.played + 1, climbs: { ...p.climbs, [id]: climb } };
  return {
    progress,
    climbed,
    done: climbed && climb.up === STEPS,
    back: won && helped,
    easier: easierBy(progress, levels, index),
    move: openedAt(progress.played),
  };
}

/** A match that is on none of the levels has been played to the end, as one of a championship is. It opens moves as any other does. */
export function counted(p: Progress): Pick<After, "progress" | "move"> {
  const progress: Progress = { ...p, played: p.played + 1 };
  return { progress, move: openedAt(progress.played) };
}

/** So many stars more: for winning, and for the goals of a match. None is ever taken away or spent. */
export const starred = (p: Progress, more: number): Progress => ({ ...p, stars: p.stars + more });

const whole = (v: unknown, most = Number.MAX_SAFE_INTEGER): number => (typeof v === "number" && Number.isInteger(v) && v > 0 ? Math.min(v, most) : 0);

/** What was kept, from its text. Whatever cannot be read is left out. */
export function readProgress(text: string): Progress {
  let kept: unknown = null;
  try {
    kept = JSON.parse(text);
  } catch {
    return START;
  }
  if (typeof kept !== "object" || kept === null) return START;
  const { played, climbs, stars } = kept as Partial<Record<keyof Progress, unknown>>;
  const out: Record<string, Climb> = {};
  if (typeof climbs === "object" && climbs !== null) {
    for (const [id, c] of Object.entries(climbs as Record<string, Partial<Climb> | null>)) out[id] = { up: whole(c?.up, STEPS), lost: whole(c?.lost) };
  }
  return { played: whole(played), climbs: out, stars: whole(stars) };
}

export function writeProgress(p: Progress): string {
  return JSON.stringify(p);
}
