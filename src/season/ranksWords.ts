// What the tables of the world and of every country say, on their page and after a match.
import type { BoardName, Known, Place, Places } from "../sim/season/talk";
import { lastWeekOf, mondayOf, seasonOf, weekdayOf, weekOf } from "./calendar";
import type { State } from "./ranks";
import { amountOf } from "./words";

/** A country's own name, as short as people say it, or "" if there is none by those two letters. */
export function countryName(code: string): string {
  if (!/^[A-Z]{2}$/.test(code) || code === "XX" || code === "ZZ") return "";
  try {
    const name = new Intl.DisplayNames(["en-GB"], { type: "region", style: "short" }).of(code) ?? "";
    // A browser that does not know them gives the letters back. For two countries those are the short name.
    return name === code && code !== "US" && code !== "UK" ? "" : name;
  } catch {
    return "";
  }
}

export const spotOf = (place: number): string => `#${amountOf(place)}`;
/** What somebody has on a table: points, or how much they have won the cup's three matches by. */
export const worthOf = (board: BoardName, points: number): string => (board === "cup" && points > 0 ? `+${amountOf(points)}` : amountOf(points));

const daysLeft = (day: number): string => {
  const left = 7 - weekdayOf(day);
  return left === 1 ? "last day" : `${left} days left`;
};

/** What is counted on it, and for how long. */
export function boardLine(board: BoardName, day: number): string {
  if (board === "week") return `Your ten best matches, ${daysLeft(day)}`;
  if (board === "cup") return `What you win the three cup matches by, ${daysLeft(day)}`;
  const last = mondayOf(lastWeekOf(seasonOf(weekOf(day))) + 1) - 1;
  return `All your weeks together, until ${new Date(last * 86_400_000).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}`;
}

/** How far it is to whoever is next, or how to get onto it. */
export function chaseLine(board: BoardName, place: Place | null): string {
  if (!place) return board === "cup" ? "One cup match puts you on it" : "One match puts you on it";
  if (place.next !== null) return `${amountOf(place.next - place.points)} more to move up`;
  return place.of === 1 ? "The first one on it" : "Nobody is ahead of you";
}

/** Where somebody stands, for the way to the tables, or what there is to see on them. */
export function whereLine(at: Places | null, code: string): string {
  const country = countryName(code);
  // Some countries want a word before their name, and some do not, so they stand by themselves.
  if (!at) return country ? `World and ${country}` : "Your place in the world";
  return `World ${spotOf(at.world.place)}${at.home && country ? `, ${country} ${spotOf(at.home.place)}` : ""}`;
}

/** Where a match has brought somebody. */
export interface RankNews {
  readonly board: BoardName;
  readonly world: string;
  /** At home, or "" while nobody knows where that is. */
  readonly home: string;
  readonly country: string;
  /** How many places it was up, in the world. */
  readonly up: number;
  /** They were not on this table before. */
  readonly first: boolean;
}

export function rankNews(known: Known | null, board: BoardName): RankNews | null {
  const now = known?.standing[board];
  if (!known || !now) return null;
  const was = known.was?.[board];
  const country = countryName(known.country);
  return { board, world: spotOf(now.world.place), home: now.home && country ? spotOf(now.home.place) : "", country, up: Math.max(0, (was?.world.place ?? 0) - now.world.place), first: was === null };
}

/** Why there is nothing to see, or nothing new, or "". */
export function stateLine(state: State): string {
  if (state === "away") return "The tables cannot be reached just now. Your last matches are kept here and sent later";
  if (state === "wait") return "Too many are asking at once. Try again in a minute";
  if (state === "closed") return "The tables are full for today. Your last matches are kept here and sent tomorrow";
  if (state === "old") return "There is a newer version of the game. It keeps the tables";
  return "";
}

/** What the server keeps of somebody, and what it does not. */
export const KEPT = [
  "Our server knows you only by a made-up name. It keeps your country and your season: points, goals and match days",
  "It asks for no email, phone number or real name, and does not keep your internet address",
  "It counts how many people come back, but not who",
  "If you do not play for 60 days, it forgets you by itself",
] as const;
export const NOT_DELETED = "Nothing was deleted: our server cannot be reached. Try again later";
export const NOT_NAMED = "Our server cannot be reached just now. Try again later";
export const FORGOTTEN = "Everything about you on our server has been deleted. This phone keeps your season and sends nothing";
