// What every scene of the guide is made of: how a part is placed in the picture, and the few ways in which one
// comes in. The scenes are in storyScenes.ts and storyPlay.ts.
import type { TeamId } from "../sim/match/teams";
import type { Season } from "../season/season";
import type { RewardRow } from "../season/words";
import type { Cues } from "./cues";

export type StorySound = "tick" | "land" | "open" | "stamp" | "coin" | "whoosh" | "swish" | "cheer";

/** What the scenes are drawn from. */
export interface StoryView {
  readonly season: Season;
  /** The team this person plays for. */
  readonly own: TeamId;
  /** Whether a word may be said of what the Atoshi app is to give, and what it is. */
  readonly told: boolean;
  /** It is given, as a test: that is what the stamp on it says. */
  readonly test?: boolean;
  readonly rows: readonly RewardRow[];
}

export type Heard = (sound: StorySound, step?: number) => void;
export type Draw = (cues: Cues, view: StoryView, heard: Heard) => void;

/** Where something is in the picture, and how large. */
export const at = (x: number, y: number, w: number, h = w): string => `--x:${x};--y:${y};--w:${w};--h:${h}`;
/** Moved on by so much of the picture's measure, for something `w` wide and `h` high. */
export const by = (x: number, y: number, w: number, h = w): string => `translate(${((100 * x) / w).toFixed(2)}%, ${((100 * y) / h).toFixed(2)}%)`;

export const img = (file: string, cls = ""): string => `<img${cls === "" ? "" : ` class="${cls}"`} src="${file}" alt="" draggable="false" />`;

export const UP = [{ opacity: 0, transform: "translateY(46%)" }, { opacity: 1, transform: "none" }];
export const ACROSS = [{ opacity: 0, transform: "translateX(-64%)" }, { opacity: 1, transform: "none" }];
export const GROW = [{ opacity: 0, transform: "scale(0.2)" }, { opacity: 1, transform: "none" }];
export const STAMP = [
  { opacity: 0, transform: "scale(2.6) rotate(-9deg)" },
  { opacity: 1, transform: "none" },
];
export const SHAKE = [0, 5, -4, 3, -1.5, 0].map((x) => ({ transform: `translateX(${x * 0.35}%)` }));
export const SHOWN = [{ opacity: 0 }, { opacity: 1 }];
