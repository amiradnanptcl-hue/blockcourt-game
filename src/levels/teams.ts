// What the eight teams wear and who plays for them. Every one of them is made up, and nothing here
// makes a team play better than another. The names, crests and colours keep clear of real clubs.
// Which of a team's two kits it puts on in a match is worked out in matchUp.ts, and which of the ten
// men play for it in src/render/people.ts.
import type { TeamId } from "../sim/match/teams";

/** A colour that belongs to the kit, so it changes with it, or one that never does. */
export type Shade = "cloth" | "trim" | "ink" | "black" | "white";

export interface Kit {
  /** The shirt and the shorts. */
  cloth: string;
  /** The panels down the sides, the hems and the stripes on the socks. */
  trim: string;
  /** The piping beside them. */
  ink: string;
  /** The pattern in the cloth: a shade beside it, to be seen close up and not from the stands. */
  weave: string;
  /** Which of the two the number is filled with, and which the name. The other makes its outline. */
  number: "trim" | "ink";
  name: "trim" | "ink";
}

/** What a team's men put on over the kit. Who wears a sleeve and who a pair of knee pads is a matter of the man. */
export interface Gear {
  sleeve: Shade;
  band: Shade;
  knee: Shade;
  tights: Shade;
  /** Five pairs of shoes, shared out over the ten men. */
  shoes: readonly [Shade, Shade, Shade, Shade, Shade];
}

/** A team's colour in lights: on the score over the play, on the screens round the hall, and in what flies off the ball. */
export interface Glow {
  /** By itself, for words and thin lines on the dark. */
  light: string;
  /** As a slab, the way everything on the pages is one: the line along the top of it, its face from the top to the foot, and the edge under it. */
  rim: string;
  top: string;
  foot: string;
  edge: string;
}

export interface Team {
  name: string;
  /** The one it is known by, and one to change into when the other side's is too like it. */
  kits: readonly [main: Kit, second: Kit];
  /** Its colour in lights: on the scoreboard, in the calls and round the hall. The second is for when the other side's is too like the first. */
  glow: readonly [main: Glow, second: Glow];
  /** What those who follow it wear to a match: the team's colour, one a little deeper, one a little lighter, a pale and a dark. The men on the bench wear the first. */
  fans: readonly [main: string, deep: string, light: string, pale: string, dark: string];
  /** Who wears the armband, so to speak: the man on the page where a team is chosen, and the one who plays one against one. By the number of his head. */
  captain: number;
  /** Who it would put out, given the choice: a guard, two wings, a forward and a centre. */
  five: readonly [number, number, number, number, number];
  /** The number each of the ten men wears for it, by head. */
  numbers: readonly number[];
  gear: Gear;
}

export const TEAMS: Readonly<Record<TeamId, Team>> = {
  dragons: {
    name: "Dragons",
    kits: [
      { cloth: "#e94f06", trim: "#1a1e2d", ink: "#fff1dc", weave: "#cf4500", number: "ink", name: "ink" },
      { cloth: "#f2efe8", trim: "#f8640f", ink: "#16324f", weave: "#e3dccb", number: "ink", name: "trim" },
    ],
    glow: [
      { light: "#ff8f24", rim: "#fff3d0", top: "#ffc545", foot: "#ff6a14", edge: "#a32c05" },
      { light: "#ffe9c9", rim: "#ffffff", top: "#fff4e0", foot: "#ffcb94", edge: "#9c5024" },
    ],
    fans: ["#f06a1c", "#ea5f12", "#f4822f", "#f1ece2", "#1c3f66"],
    captain: 0,
    five: [0, 1, 2, 3, 4],
    numbers: [7, 4, 11, 23, 15, 3, 9, 12, 21, 30],
    gear: { sleeve: "trim", band: "ink", knee: "black", tights: "black", shoes: ["trim", "white", "black", "cloth", "white"] },
  },
  riptide: {
    name: "Riptide",
    kits: [
      { cloth: "#16324f", trim: "#49c5c9", ink: "#f2efe8", weave: "#1f4a70", number: "ink", name: "trim" },
      { cloth: "#e4f3f2", trim: "#128b98", ink: "#16324f", weave: "#c8e4e3", number: "ink", name: "trim" },
    ],
    glow: [
      { light: "#35d6da", rim: "#e2fffb", top: "#7af6e6", foot: "#23a4ea", edge: "#0d4f94" },
      { light: "#6ba3ff", rim: "#e6f0ff", top: "#7fb0ff", foot: "#2f68f2", edge: "#16288a" },
    ],
    fans: ["#2fa9ae", "#279aa0", "#38b6bb", "#e6e2d8", "#16324f"],
    captain: 3,
    five: [5, 6, 7, 3, 9],
    numbers: [1, 5, 17, 10, 33, 2, 25, 8, 44, 20],
    gear: { sleeve: "trim", band: "trim", knee: "black", tights: "trim", shoes: ["trim", "white", "trim", "ink", "white"] },
  },
  cobras: {
    name: "Cobras",
    kits: [
      { cloth: "#0d7a43", trim: "#0e2118", ink: "#c4f542", weave: "#0a6136", number: "ink", name: "ink" },
      { cloth: "#e6f3cc", trim: "#0d7a43", ink: "#10261b", weave: "#d0e6a8", number: "trim", name: "trim" },
    ],
    glow: [
      { light: "#9bea3c", rim: "#f6ffd9", top: "#d4ff5e", foot: "#3fc65a", edge: "#0b6a3c" },
      { light: "#eaffc0", rim: "#ffffff", top: "#f6ffe0", foot: "#c2ec86", edge: "#4c7a2c" },
    ],
    fans: ["#23a45c", "#179150", "#4cb865", "#e4f2cf", "#0e2f20"],
    captain: 7,
    five: [5, 7, 2, 8, 4],
    numbers: [6, 22, 31, 40, 54, 1, 16, 13, 27, 45],
    gear: { sleeve: "trim", band: "ink", knee: "trim", tights: "trim", shoes: ["ink", "trim", "white", "ink", "trim"] },
  },
  voltage: {
    name: "Voltage",
    kits: [
      { cloth: "#ffd829", trim: "#17181c", ink: "#ffffff", weave: "#f3c100", number: "trim", name: "trim" },
      { cloth: "#1b1c22", trim: "#ffd21e", ink: "#f4f1e6", weave: "#32343d", number: "trim", name: "trim" },
    ],
    glow: [
      { light: "#ffe03d", rim: "#fffde8", top: "#fff06a", foot: "#ffc412", edge: "#8a6008" },
      { light: "#ffffff", rim: "#ffffff", top: "#ffffff", foot: "#d9dce4", edge: "#5a5d6b" },
    ],
    fans: ["#ffd829", "#f2c200", "#ffe45e", "#f7f4ea", "#1b1c22"],
    captain: 8,
    five: [0, 6, 1, 8, 9],
    numbers: [2, 12, 19, 28, 36, 11, 5, 20, 0, 41],
    gear: { sleeve: "black", band: "black", knee: "black", tights: "black", shoes: ["trim", "black", "cloth", "black", "white"] },
  },
  rhinos: {
    name: "Rhinos",
    kits: [
      { cloth: "#a30f29", trim: "#c7ccd4", ink: "#ffffff", weave: "#820a1f", number: "ink", name: "ink" },
      { cloth: "#d3d8df", trim: "#a30f29", ink: "#0f1117", weave: "#bcc2cc", number: "trim", name: "trim" },
    ],
    glow: [
      { light: "#ff5a68", rim: "#ffe9e6", top: "#ff9a8f", foot: "#f23a58", edge: "#7c0a2c" },
      { light: "#e6ebf3", rim: "#ffffff", top: "#f4f7fb", foot: "#b3bccb", edge: "#505a70" },
    ],
    fans: ["#dc2f47", "#c21d36", "#e84c60", "#e0e4ea", "#3b404a"],
    captain: 4,
    five: [5, 6, 2, 3, 4],
    numbers: [9, 17, 21, 44, 52, 6, 29, 3, 26, 55],
    gear: { sleeve: "trim", band: "ink", knee: "trim", tights: "black", shoes: ["trim", "black", "white", "trim", "cloth"] },
  },
  frost: {
    name: "Frost",
    kits: [
      { cloth: "#e4f3fc", trim: "#3aa0e8", ink: "#123a7a", weave: "#c2e0f4", number: "ink", name: "ink" },
      { cloth: "#123a7a", trim: "#8fd0f7", ink: "#ffffff", weave: "#1d509e", number: "ink", name: "ink" },
    ],
    glow: [
      { light: "#bfe6ff", rim: "#ffffff", top: "#eaf8ff", foot: "#86c4f7", edge: "#2a62b4" },
      { light: "#5f97ff", rim: "#e8f1ff", top: "#9cc2ff", foot: "#4f80f8", edge: "#1d3c9e" },
    ],
    fans: ["#a9d8f7", "#8cc7f0", "#c4e5fb", "#f3f9fd", "#123a7a"],
    captain: 1,
    five: [0, 1, 7, 8, 9],
    numbers: [8, 32, 10, 19, 43, 4, 22, 15, 37, 51],
    gear: { sleeve: "trim", band: "white", knee: "ink", tights: "ink", shoes: ["trim", "white", "ink", "trim", "white"] },
  },
  flamingos: {
    name: "Flamingos",
    kits: [
      { cloth: "#ff5499", trim: "#4a0f35", ink: "#ffffff", weave: "#ec3b81", number: "ink", name: "ink" },
      { cloth: "#ffeaf2", trim: "#ff3e8a", ink: "#4a0f35", weave: "#fbcddf", number: "ink", name: "trim" },
    ],
    glow: [
      { light: "#ff72b6", rim: "#fff0f8", top: "#ffa8d2", foot: "#f84a9c", edge: "#8a1560" },
      { light: "#ffd6e8", rim: "#ffffff", top: "#fff2f8", foot: "#ffb8d8", edge: "#a8487c" },
    ],
    fans: ["#ff5499", "#f23d86", "#ff78af", "#ffeaf2", "#4a0f35"],
    captain: 9,
    five: [0, 2, 7, 3, 9],
    numbers: [5, 12, 25, 29, 40, 8, 2, 31, 45, 17],
    gear: { sleeve: "trim", band: "ink", knee: "trim", tights: "trim", shoes: ["ink", "cloth", "trim", "ink", "cloth"] },
  },
  ninjas: {
    name: "Ninjas",
    kits: [
      { cloth: "#3f1c96", trim: "#120e22", ink: "#d9c8ff", weave: "#2e1278", number: "ink", name: "ink" },
      { cloth: "#e6defa", trim: "#4a22a8", ink: "#120e22", weave: "#cfc0f2", number: "trim", name: "trim" },
    ],
    glow: [
      { light: "#a184ff", rim: "#f1ebff", top: "#c8b2ff", foot: "#8762f7", edge: "#3b1c9e" },
      { light: "#efe8ff", rim: "#ffffff", top: "#faf7ff", foot: "#cdbdf8", edge: "#5b3fa6" },
    ],
    fans: ["#6f45e6", "#5e35d4", "#8660f2", "#e6defa", "#1f1738"],
    captain: 2,
    five: [5, 2, 6, 8, 4],
    numbers: [5, 16, 9, 27, 47, 1, 20, 11, 35, 42],
    gear: { sleeve: "trim", band: "trim", knee: "trim", tights: "trim", shoes: ["trim", "ink", "trim", "black", "ink"] },
  },
};

/** Who plays when nobody has chosen: the first side's team, and the second's. */
export const DEFAULT_CLUBS: readonly [TeamId, TeamId] = ["dragons", "riptide"];
