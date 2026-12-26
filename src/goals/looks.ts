// What stars open: looks for the ball, each with the trail it leaves behind a shot. A look changes
// nothing in play, is never sold and never drawn by lot: every one says how many stars it takes.
// Two stars or so come of a match, so the first is there after two or three, and the last after some sixty.

/** What the ball is made of. The colours are as they look in white light. */
export interface BallPaint {
  /** The leather: on every other panel, on the panels between, and at the foot of a ball that runs from one into the next. */
  readonly hide: readonly [string, string, string];
  /** 0: each panel in one colour. 1: from the first at the top of the ball through the second to the third. */
  readonly blend: number;
  readonly seam: string;
  /** What shines by itself, at the top of the ball and at its foot. */
  readonly light: readonly [string, string];
  /** How much the seams shine, the cracks and the stars, and how far it is polished metal, all from 0 to 1. */
  readonly seams: number;
  readonly cracks: number;
  readonly stars: number;
  readonly polish: number;
}

/** The colours of a trail, from its heart outwards. */
export interface TrailColours {
  readonly core: string;
  readonly hot: string;
  readonly edge: string;
  readonly tail: string;
}

export interface Look {
  readonly id: string;
  readonly name: string;
  /** How many it takes. They are counted and never spent. */
  readonly stars: number;
  readonly paint: BallPaint;
  /** Without one it is in the lights of the team, as the first ball's is. */
  readonly trail?: TrailColours;
}

const PLAIN = { blend: 0, seams: 0, cracks: 0, stars: 0, polish: 0 } as const;

export const LOOKS: readonly Look[] = [
  { id: "classic", name: "Classic", stars: 0, paint: { ...PLAIN, hide: ["#ce561b", "#ce561b", "#ce561b"], seam: "#1c1a1a", light: ["#000000", "#000000"] } },
  {
    id: "midnight", name: "Midnight", stars: 4,
    paint: { ...PLAIN, hide: ["#23202f", "#3a3550", "#23202f"], seam: "#ffc64a", light: ["#ffb52e", "#ff9a1f"], seams: 0.4 },
    trail: { core: "#fffdf0", hot: "#ffe07a", edge: "#e79a1a", tail: "#4a2a7a" },
  },
  {
    id: "sunset", name: "Sunset", stars: 10,
    paint: { ...PLAIN, hide: ["#ffc02e", "#ff3d77", "#5b22d8"], blend: 1, seam: "#2a0a4a", light: ["#ffd23a", "#c21cc4"] },
    trail: { core: "#fffbe6", hot: "#ffd23a", edge: "#ff2a86", tail: "#5a21ff" },
  },
  {
    id: "glacier", name: "Glacier", stars: 20,
    paint: { ...PLAIN, hide: ["#bfe2f4", "#56aede", "#bfe2f4"], seam: "#0f4f7e", light: ["#dffbff", "#5cd0ff"], seams: 0.12, cracks: 0.34 },
    trail: { core: "#ffffff", hot: "#c9f6ff", edge: "#52c7ff", tail: "#2a56d8" },
  },
  {
    id: "lava", name: "Lava", stars: 35,
    paint: { ...PLAIN, hide: ["#2a1a18", "#38211c", "#2a1a18"], seam: "#120807", light: ["#ffb21c", "#ff3b0a"], cracks: 1 },
    trail: { core: "#fff6c8", hot: "#ffb21c", edge: "#ff3b0a", tail: "#5a0c14" },
  },
  {
    id: "neon", name: "Neon", stars: 55,
    paint: { ...PLAIN, hide: ["#1d0f57", "#2c1478", "#1d0f57"], seam: "#ffffff", light: ["#27f5ff", "#ff2ad4"], seams: 1 },
    trail: { core: "#ffffff", hot: "#4ff6ff", edge: "#ff2ad4", tail: "#5a21ff" },
  },
  {
    id: "gold", name: "Gold", stars: 80,
    paint: { ...PLAIN, hide: ["#ffc845", "#ffb52e", "#ffc845"], seam: "#5a2a02", light: ["#ffe9a0", "#c56a08"], polish: 1 },
    trail: { core: "#ffffff", hot: "#fff0a8", edge: "#ffbe2e", tail: "#a85a08" },
  },
  {
    id: "galaxy", name: "Galaxy", stars: 110,
    paint: { ...PLAIN, hide: ["#0d0830", "#3f1fa8", "#d42aa0"], seam: "#e4d8ff", light: ["#dcecff", "#ffb4ee"], seams: 0.3, stars: 1 },
    trail: { core: "#ffffff", hot: "#c8b8ff", edge: "#a03cff", tail: "#2a1c9e" },
  },
];

const FIRST = LOOKS[0] as Look;

export const isLook = (id: string): boolean => LOOKS.some((l) => l.id === id);
export const lookOf = (id: string): Look => LOOKS.find((l) => l.id === id) ?? FIRST;

/** The look to put on for somebody with so many stars: the one they chose, if it is theirs. */
export function wornLook(id: string, stars: number): Look {
  const look = lookOf(id);
  return look.stars <= stars ? look : FIRST;
}

/** The one that opens next, and how many more stars it takes. Nothing once they are all open. */
export function nextLook(stars: number): { look: Look; left: number } | null {
  const look = LOOKS.find((l) => l.stars > stars);
  return look ? { look, left: look.stars - stars } : null;
}

/** The look that has opened between so many stars and so many, or null. */
export function opened(before: number, after: number): Look | null {
  return LOOKS.filter((l) => l.stars > before && l.stars <= after).at(-1) ?? null;
}
