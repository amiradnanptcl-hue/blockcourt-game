// What somebody has put on of the season's looks, by name alone. How each of them looks is in src/season/looks.ts. It is
// here because the match server passes it on to whoever they play, and turns away any name that is not one of the season's.
import { type LookKind, TRACKS } from "./track";

/** What they have put on, by the ids of the track's stops. "" is what they would have without. */
export interface Wear {
  readonly kit: string;
  readonly shoes: string;
  /** What whoever scores for them does: the name of the clip as well (render/reactions.ts). */
  readonly joy: string;
}
export const NOTHING: Wear = { kit: "", shoes: "", joy: "" };
export const PARTS = ["kit", "shoes", "joy"] as const satisfies readonly LookKind[];

/** Whether any season has a look of this kind by this id. */
export const isLook = (kind: LookKind, id: unknown): id is string => typeof id === "string" && TRACKS.some((track) => track.some((s) => s.kind === kind && s.id === id));

/** What a phone or the match server says that somebody has on, and nothing besides, or null if that cannot be. */
export function wearOf(v: unknown): Wear | null {
  if (typeof v !== "object" || v === null) return null;
  const said = v as Record<string, unknown>;
  const wear: Record<(typeof PARTS)[number], string> = { ...NOTHING };
  for (const kind of PARTS) {
    const id = said[kind];
    if (id === "") continue;
    if (!isLook(kind, id)) return null;
    wear[kind] = id;
  }
  return wear;
}
