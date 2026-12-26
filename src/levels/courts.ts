// The courts there are to play on, and which one a match gets when nobody has chosen.
import { arenaMatch } from "./arenaMatch";
import { beachMatch } from "./beachMatch";
import { streetMatch } from "./streetMatch";
import { COURT_NAMES, type CourtName } from "../sim/levels/courts";
import type { LevelConfig } from "./types";

export { COURT_NAMES, type CourtName };

export const COURTS: Readonly<Record<CourtName, LevelConfig>> = { street: streetMatch, beach: beachMatch, arena: arenaMatch };

/** Five a side is an arena game. One against one and three a side are played in the street. */
export function usualCourt(size: number): CourtName {
  return size === 5 ? "arena" : "street";
}

const isCourt = (name: string | null): name is CourtName => COURT_NAMES.some((one) => one === name);

/** The name to go by: the one in the page's address, or else the one chosen last time. */
export function courtAsked(address: string | null, last: string): CourtName | null {
  if (isCourt(address)) return address;
  return isCourt(last) ? last : null;
}

/** The court somebody asked for by name, or the usual one for so many players a side. */
export function courtFor(asked: string | null, size: number): LevelConfig {
  return COURTS[isCourt(asked) ? asked : usualCourt(size)];
}
