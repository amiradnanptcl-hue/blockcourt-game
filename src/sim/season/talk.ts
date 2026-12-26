// What a phone and the season's server say to each other. The phone asks, and the server answers: short texts,
// each complete in itself, so either may have forgotten everything in between.
import { type Played, readPlayed } from "./played";

/**
 * Which edition of the rules a match was played and counted by. A phone may have had the page open since yesterday. The
 * server can only play a match again by the same rules, so one with another number is asked to load the game anew. With any
 * change to how a match against the computer comes out or counts, however small, it goes up: test/tables/edition.test.ts.
 */
export const EDITION = 1;

/** The ten best matches of the week, all the weeks of a season together, and the Weekly Cup. */
export const BOARDS = ["week", "season", "cup"] as const;
export type BoardName = (typeof BOARDS)[number];

export interface Place {
  readonly points: number;
  /** From 1. Those with as many points share one. */
  readonly place: number;
  /** How many are on the table. */
  readonly of: number;
  /** What whoever is next above has, or null at the top. */
  readonly next: number | null;
}
/** On the table of the world, and on that of their country if that is known. */
export interface Places {
  readonly world: Place;
  readonly home: Place | null;
}
/** Null where somebody is not on a table yet. */
export type Standing = Readonly<Record<BoardName, Places | null>>;

export interface Line {
  readonly place: number;
  readonly name: string;
  readonly points: number;
  readonly me: boolean;
}
export type Lists = Readonly<Record<BoardName, { readonly world: readonly Line[]; readonly home: readonly Line[] }>>;

/** The start of a match, handed out by the server ahead of time. Each is good for one match. */
export interface Ticket {
  readonly text: string;
  readonly seed: number;
}

/** What the server has to say to somebody it knows, or gets to know. */
export interface Known {
  readonly t: "ok";
  /** What they are called on the tables. */
  readonly name: string;
  /** Two letters, or "" if nobody knows. */
  readonly country: string;
  readonly standing: Standing;
  readonly tickets: readonly Ticket[];
  /** The first few of every table, for whoever asked for them. */
  readonly lists?: Lists;
  /** Where they stood before the match that was sent, if it counted. */
  readonly was?: Standing;
}
/** `no`: that match does not count, and never will. `old`: the page is not of the server's edition. `closed`: nothing more today. `wait`: too much at once. `gone`: everything about them has been deleted. */
export type Answer = Known | { readonly t: "no" | "old" | "closed" | "wait" | "gone" };

export interface SentMatch {
  readonly ticket: string;
  readonly played: Played;
  /** What the thumbs did: an InputRecord, packed, in letters. */
  readonly record: string;
}
/** Lists: the first few of every table. Name: another name. Forget: to be deleted. */
export const WANTS = ["lists", "name", "forget"] as const;
export interface Ask {
  readonly edition: number;
  /** What this phone, and nobody else, knows about itself. The server keeps no more than a fingerprint of it. */
  readonly key: string;
  /** The number of the last start that a match was begun with here. Somebody may have left that match, or it may still be on. */
  readonly used?: number;
  /** Once a day: the day this phone first had the game open, and how many days ago that was. It is counted, and not kept with anybody. */
  readonly visit?: readonly [number, number];
  readonly want?: (typeof WANTS)[number];
  readonly match?: SentMatch;
}

/** More than the longest match can come to. */
export const MOST_LETTERS = 96 * 1024;
const KEY = /^[A-Za-z0-9_-]{22}$/;
const TICKET = /^[0-9.A-Za-z_-]{10,120}$/;
const RECORD = /^[A-Za-z0-9+/]+={0,2}$/;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isDay = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 100_000;

/** What somebody asks, or null if it is nothing that a phone would. */
export function readAsk(text: string): Ask | null {
  if (text.length > MOST_LETTERS) return null;
  let said: unknown;
  try {
    said = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(said)) return null;
  const { edition, key, used, visit, want, match } = said;
  if (!isDay(edition) || typeof key !== "string" || !KEY.test(key)) return null;
  const ask: { -readonly [K in keyof Ask]: Ask[K] } = { edition, key };
  if (used !== undefined) {
    if (!isCount(used)) return null;
    ask.used = used;
  }
  if (visit !== undefined) {
    if (!Array.isArray(visit) || visit.length !== 2 || !isDay(visit[0]) || !isDay(visit[1])) return null;
    ask.visit = [visit[0], visit[1]];
  }
  if (want !== undefined) {
    const known = WANTS.find((one) => one === want);
    if (!known) return null;
    ask.want = known;
  }
  if (match !== undefined) {
    if (!isObject(match)) return null;
    const { ticket, record } = match;
    const played = readPlayed(match["played"]);
    if (!played || typeof ticket !== "string" || !TICKET.test(ticket) || typeof record !== "string" || !RECORD.test(record)) return null;
    ask.match = { ticket, played, record };
  }
  return ask;
}

const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 1e9;
/** Names are made of a few words and a number (server/season/names.ts). Whatever is not does not get onto a page. */
const NAME = /^[A-Za-z][A-Za-z ]{0,22} \d{1,3}$/;
const isName = (v: unknown): v is string => typeof v === "string" && NAME.test(v);

function readPlace(v: unknown): Place | null {
  if (!isObject(v)) return null;
  const { points, place, of, next } = v;
  return isCount(points) && isCount(place) && isCount(of) && (next === null || isCount(next)) ? { points, place, of, next } : null;
}
function readPlaces(v: unknown): Places | null {
  const world = isObject(v) ? readPlace(v["world"]) : null;
  return world && { world, home: readPlace((v as Record<string, unknown>)["home"]) };
}
/** How somebody stands, out of whatever has been kept or sent. */
export function readStanding(v: unknown): Standing {
  const said = isObject(v) ? v : {};
  return { week: readPlaces(said["week"]), season: readPlaces(said["season"]), cup: readPlaces(said["cup"]) };
}

const isLine = (v: unknown): v is Line => isObject(v) && isCount(v["place"]) && isName(v["name"]) && isCount(v["points"]) && typeof v["me"] === "boolean";
const readLines = (v: unknown): Line[] => (Array.isArray(v) ? v.filter(isLine) : []);
function readLists(v: unknown): Lists {
  const said = isObject(v) ? v : {};
  const of = (board: BoardName): Lists[BoardName] => {
    const both = said[board];
    return isObject(both) ? { world: readLines(both["world"]), home: readLines(both["home"]) } : { world: [], home: [] };
  };
  return { week: of("week"), season: of("season"), cup: of("cup") };
}

export const readTickets = (v: unknown): Ticket[] =>
  (Array.isArray(v) ? v : []).flatMap((one: unknown) => (isObject(one) && typeof one["text"] === "string" && TICKET.test(one["text"]) && isCount32(one["seed"]) ? [{ text: one["text"], seed: one["seed"] }] : []));
const isCount32 = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0 && v <= 0xffffffff;

const WORDS = ["no", "old", "closed", "wait", "gone"] as const;

/** What the server has answered, or null if that was somebody else: a Wi-Fi that wants to be signed in to, for one. */
export function readAnswer(text: string): Answer | null {
  let said: unknown;
  try {
    said = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(said)) return null;
  const { t, name, country, standing, tickets, lists, was } = said;
  const word = WORDS.find((one) => one === t);
  if (word) return { t: word };
  if (t !== "ok" || !isName(name) || typeof country !== "string" || !/^([A-Z]{2})?$/.test(country)) return null;
  return {
    t,
    name,
    country,
    standing: readStanding(standing),
    tickets: readTickets(tickets),
    ...(lists === undefined ? {} : { lists: readLists(lists) }),
    ...(was === undefined ? {} : { was: readStanding(was) }),
  };
}

/** Bytes as letters, and back. */
export function lettersOf(bytes: Uint8Array): string {
  let text = "";
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text);
}
export const bytesOf = (letters: string): Uint8Array => Uint8Array.from(atob(letters), (c) => c.charCodeAt(0));
