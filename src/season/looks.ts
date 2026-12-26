// What the track opens, as it is worn: the paint of its balls, the colour of its shoes, its kits, and what
// whoever scores does about it. A look changes nothing in play. Three of the four are worn at once, one of
// each kind, and pressed again it comes off. The ball is kept with the balls that stars open (ui/store.ts).
import type { Look } from "../goals/looks";
import type { Dress } from "../levels/matchUp";
import { type Kit, type Team, TEAMS } from "../levels/teams";
import type { TeamId } from "../sim/match/teams";
import { isLook, NOTHING, PARTS, type Wear } from "../sim/season/wear";
import type { Stop } from "./track";

export { NOTHING, type Wear } from "../sim/season/wear";

const PLAIN = { blend: 0, seams: 0, cracks: 0, stars: 0, polish: 0 } as const;

/** No stars open these: the track does. */
export const SEASON_BALLS: readonly Look[] = [
  {
    id: "mint", name: "Mint", stars: 0,
    paint: { ...PLAIN, hide: ["#6fe9bd", "#eafff6", "#6fe9bd"], seam: "#0c5747", light: ["#e6fff5", "#35e0a4"], seams: 0.06 },
    trail: { core: "#ffffff", hot: "#c4ffe6", edge: "#2fdc9e", tail: "#0b6f78" },
  },
  {
    id: "candy", name: "Candy", stars: 0,
    paint: { ...PLAIN, hide: ["#ff4f9d", "#fff0f7", "#ff4f9d"], seam: "#7a0f52", light: ["#ffe0f0", "#ff4f9d"], seams: 0.06 },
    trail: { core: "#ffffff", hot: "#ffc9e2", edge: "#ff4f9d", tail: "#8a1a8e" },
  },
  {
    id: "aurora", name: "Aurora", stars: 0,
    paint: { ...PLAIN, hide: ["#3dffa8", "#1fb2ff", "#7a2bff"], blend: 1, seam: "#06183a", light: ["#7affd0", "#b47aff"], seams: 0.5 },
    trail: { core: "#f4fffb", hot: "#74ffc8", edge: "#27b4ff", tail: "#6a22e0" },
  },
  {
    id: "plasma", name: "Plasma", stars: 0,
    paint: { ...PLAIN, hide: ["#170a3c", "#230f58", "#170a3c"], seam: "#090318", light: ["#9af6ff", "#7a3cff"], cracks: 1 },
    trail: { core: "#ffffff", hot: "#a8f2ff", edge: "#6a4bff", tail: "#260a92" },
  },
];

export const ballOf = (id: string): Look | null => SEASON_BALLS.find((b) => b.id === id) ?? null;

const SHOES: ReadonlyMap<string, `#${string}`> = new Map([
  ["cherry", "#e0123c"],
  ["ice", "#a6ecff"],
  ["volt", "#c6ff1a"],
  ["flamingo", "#ff2f92"],
  ["goldrush", "#ffb52e"],
]);

const KITS: ReadonlyMap<string, (team: Team) => Kit> = new Map([
  // Black, and lit in the colour of the team.
  ["blackout", ({ glow: [{ light }] }: Team): Kit => ({ cloth: "#15131e", trim: light, ink: "#f6f2ff", weave: "#262333", number: "trim", name: "trim" })],
  // The colours of the game's own name.
  ["showtime", (): Kit => ({ cloth: "#4a17dc", trim: "#ff2a86", ink: "#ffe04a", weave: "#3a0fbd", number: "ink", name: "ink" })],
  // Ivory and gold, for the end of the road.
  ["champion", (): Kit => ({ cloth: "#fbf3df", trim: "#c07d12", ink: "#3a1d08", weave: "#efdfb8", number: "trim", name: "trim" })],
]);

/** The same for the picture, for somebody who plays for this team. */
export const dressFor = (team: TeamId, { kit, shoes, joy }: Wear): Dress => ({ kit: KITS.get(kit)?.(TEAMS[team]) ?? null, shoes: SHOES.get(shoes) ?? null, joy });

/** Whether they have this on. A ball is asked for elsewhere. */
export const wearing = (wear: Wear, { kind, id }: Stop): boolean => kind !== "ball" && wear[kind] === id;

/** This one has been pressed: it is put on, or taken off again. */
export const putOn = (wear: Wear, stop: Stop): Wear => (stop.kind === "ball" ? wear : { ...wear, [stop.kind]: wearing(wear, stop) ? "" : stop.id });

/** What was kept of it. Only what is open to them, and only as what it is. */
export function readWear(text: string, owned: readonly string[]): Wear {
  let kept: unknown = null;
  try {
    kept = JSON.parse(text);
  } catch {
    return NOTHING;
  }
  if (typeof kept !== "object" || kept === null) return NOTHING;
  const wear: Record<(typeof PARTS)[number], string> = { ...NOTHING };
  for (const kind of PARTS) {
    const id = (kept as Record<string, unknown>)[kind];
    if (isLook(kind, id) && owned.includes(id)) wear[kind] = id;
  }
  return wear;
}

export const writeWear = (wear: Wear): string => JSON.stringify(wear);
