// The season as a phone keeps it: a short text. Whatever in it does not add up counts for nothing, so a
// text that somebody has written themselves can open a few looks on their own phone, and no more. What is
// ever paid goes by the matches as a server has seen them, and never by this.
import type { Score } from "../cup/table";
import { weekOf } from "./calendar";
import { BEST, DIVISIONS } from "./league";
import { WIN } from "./points";
import { asOf, begun, type Moved, type Past, type Season, type Three } from "./season";
import { NO_SCORES, type WeekScores } from "./weekly";

const isCount = (v: unknown, most = Number.MAX_SAFE_INTEGER): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most;
const count = (v: unknown, most?: number): number => (isCount(v, most) ? v : 0);
const isDivision = (v: unknown): v is number => isCount(v, DIVISIONS.length - 1);
const isScore = (v: unknown): v is Score => Array.isArray(v) && v.length === 2 && v.every((n) => isCount(n, 999)) && v[0] !== v[1];
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const isPast = (v: unknown): v is Past => isObject(v) && isCount(v["number"]) && isCount(v["points"]) && isDivision(v["division"]);
const isMoved = (v: unknown): v is Moved => isObject(v) && isDivision(v["from"]) && isDivision(v["to"]) && isCount(v["points"]) && isCount(v["season"]);
const isBest = (v: unknown): v is number[] => Array.isArray(v) && v.length <= BEST && v.every((n) => isCount(n, Math.max(...WIN)));
const isCup = (v: unknown): v is WeekScores => Array.isArray(v) && v.length === 3 && v.every((s) => s === null || isScore(s));
const isGoals = (v: unknown): v is Three => Array.isArray(v) && v.length === 3 && v.every((n) => isCount(n, 999));

/** The season somebody is in on this day. */
export function readSeason(text: string, day: number): Season {
  let kept: unknown = null;
  try {
    kept = JSON.parse(text);
  } catch {
    return begun(day);
  }
  if (!isObject(kept) || !isCount(kept["day"])) return begun(day);
  const then = kept["day"];
  const s: Season = {
    ...begun(then),
    week: weekOf(then),
    points: count(kept["points"]),
    goals: isGoals(kept["goals"]) ? kept["goals"] : [0, 0, 0],
    days: count(kept["days"], 127),
    best: isBest(kept["best"]) ? kept["best"] : [],
    division: isDivision(kept["division"]) ? kept["division"] : 0,
    cup: isCup(kept["cup"]) ? kept["cup"] : NO_SCORES,
    cups: count(kept["cups"]),
    past: Array.isArray(kept["past"]) ? kept["past"].filter(isPast) : [],
    moved: isMoved(kept["moved"]) ? kept["moved"] : null,
  };
  return asOf(s, day);
}

export const writeSeason = (s: Season): string => JSON.stringify(s);
