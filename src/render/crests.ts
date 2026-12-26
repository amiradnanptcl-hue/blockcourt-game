// The teams' crests, for painting on the arena's screens. Each is fetched when it is first wanted, and kept.
import { address } from "../files";
import type { TeamId } from "../sim/match/teams";

const kept = new Map<TeamId, HTMLImageElement>();

/** A team's crest, or null while it is on its way. `come` is called once it is here: whoever asked can paint again. */
export function crestOf(club: TeamId, come: () => void): HTMLImageElement | null {
  let crest = kept.get(club);
  if (!crest) {
    crest = new Image();
    crest.src = address(`brand/crest_${club}.webp`);
    kept.set(club, crest);
  }
  if (crest.complete && crest.naturalWidth > 0) return crest;
  crest.addEventListener("load", come, { once: true });
  return null;
}
