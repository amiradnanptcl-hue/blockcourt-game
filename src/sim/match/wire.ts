// What travels between a phone and the match server.
//
// In a match it is frames of a few bytes: a person's inputs, how far each phone has got, and
// state hashes. Each is written into a buffer the sender keeps and uses again, so a match
// makes no rubbish for every step it sends. The server puts several into one message.
//
// Around a match (the lobby, the start, the end) it is small JSON messages. Everything that
// arrives is checked before it is believed, on both ends.
import { type Wear, wearOf } from "../season/wear";
import { FORMATS } from "./online";
import { isTeam, type TeamId } from "./teams";

export const Kind = {
  /** Phone to server: from `tick` on, this is what my thumbs are doing. `seq` counts my inputs. */
  ClientInput: 1,
  /** Phone to server: I have no more to say about any step before `tick`. */
  At: 2,
  /** Phone to server: the hash of my state with every step before `tick` final. */
  Hash: 3,
  /**
   * Server to phone: an input as the record has it. This is the only word on when an input
   * counts. `seq` is the sender's own count, or 0 for one the server made itself.
   */
  ServerInput: 4,
  /**
   * Server to phone: every input for every step up to and including `tick` has been sent.
   * `every` is how many steps apart the phone may say how far it has got: at each step that divides by it.
   */
  Seal: 5,
  /** Server to phone: the match's record so far, for a phone that is coming back. The rest of the frame is the record. */
  Record: 6,
  /** Server to phone: your inputs up to `seq` have been dealt with. Any not sent back came too late to count. */
  Late: 7,
} as const;
export type Kind = (typeof Kind)[keyof typeof Kind];

/** The longest frame other than a record. A buffer this long holds any of them. */
export const FRAME_BYTES = 12;

export interface Frame {
  kind: number;
  slot: number;
  seq: number;
  tick: number;
  command: number;
  hash: number;
  every: number;
}

/** One of these is enough: reading a frame fills it in again. */
export function createFrame(): Frame {
  return { kind: 0, slot: 0, seq: 0, tick: 0, command: 0, hash: 0, every: 0 };
}

// Each writer fills the start of `view`, or from `at` on, and says how many bytes it used.

export function writeClientInput(view: DataView, seq: number, tick: number, command: number): number {
  view.setUint8(0, Kind.ClientInput);
  view.setUint32(1, seq, true);
  view.setUint32(5, tick, true);
  view.setUint16(9, command, true);
  return 11;
}

export function writeAt(view: DataView, tick: number): number {
  view.setUint8(0, Kind.At);
  view.setUint32(1, tick, true);
  return 5;
}

export function writeHash(view: DataView, tick: number, hash: number): number {
  view.setUint8(0, Kind.Hash);
  view.setUint32(1, tick, true);
  view.setUint32(5, hash, true);
  return 9;
}

export function writeServerInput(view: DataView, slot: number, seq: number, tick: number, command: number, at = 0): number {
  view.setUint8(at, Kind.ServerInput);
  view.setUint8(at + 1, slot);
  view.setUint32(at + 2, seq, true);
  view.setUint32(at + 6, tick, true);
  view.setUint16(at + 10, command, true);
  return 12;
}

export function writeSeal(view: DataView, tick: number, every: number, at = 0): number {
  view.setUint8(at, Kind.Seal);
  view.setUint32(at + 1, tick, true);
  view.setUint8(at + 5, every);
  return 6;
}

export function writeLate(view: DataView, seq: number, at = 0): number {
  view.setUint8(at, Kind.Late);
  view.setUint32(at + 1, seq, true);
  return 5;
}

/** A whole frame, newly made: the match's record so far. Sent once, to a phone that is coming back. */
export function recordFrame(record: Uint8Array): Uint8Array {
  const out = new Uint8Array(record.length + 1);
  out[0] = Kind.Record;
  out.set(record, 1);
  return out;
}

function u16(b: Uint8Array, at: number): number {
  return (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8);
}

function u32(b: Uint8Array, at: number): number {
  return (u16(b, at) | (u16(b, at + 2) << 16)) >>> 0;
}

/**
 * Reads the frame that starts at `at` into `into`, and says where the next one starts. -1 if
 * there is no whole, well-formed frame there. A record is told by its kind alone, and is always the last.
 */
export function nextFrame(bytes: Uint8Array, at: number, into: Frame): number {
  const kind = bytes[at];
  const left = bytes.length - at;
  into.kind = kind ?? 0;
  into.slot = into.seq = into.tick = into.command = into.hash = into.every = 0;
  switch (kind) {
    case Kind.ClientInput:
      if (left < 11) return -1;
      into.seq = u32(bytes, at + 1);
      into.tick = u32(bytes, at + 5);
      into.command = u16(bytes, at + 9);
      return at + 11;
    case Kind.At:
      if (left < 5) return -1;
      into.tick = u32(bytes, at + 1);
      return at + 5;
    case Kind.Hash:
      if (left < 9) return -1;
      into.tick = u32(bytes, at + 1);
      into.hash = u32(bytes, at + 5);
      return at + 9;
    case Kind.ServerInput:
      if (left < 12 || (bytes[at + 1] ?? 2) > 1) return -1;
      into.slot = bytes[at + 1] ?? 0;
      into.seq = u32(bytes, at + 2);
      into.tick = u32(bytes, at + 6);
      into.command = u16(bytes, at + 10);
      return at + 12;
    case Kind.Seal:
      if (left < 6 || bytes[at + 5] === 0) return -1;
      into.tick = u32(bytes, at + 1);
      into.every = bytes[at + 5] ?? 1;
      return at + 6;
    case Kind.Late:
      if (left < 5) return -1;
      into.seq = u32(bytes, at + 1);
      return at + 5;
    case Kind.Record:
      return left > 1 ? bytes.length : -1;
    default:
      return -1;
  }
}

/** Reads a message that has to be exactly one frame, as each from a phone is. False if it is not. */
export function readFrame(bytes: Uint8Array, into: Frame): boolean {
  return nextFrame(bytes, 0, into) === bytes.length;
}

// ---------------------------------------------------------------- halls

/** Letters and digits that are not mistaken for one another when read out or typed. */
export const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * A match server is one of several, each a hall of its own that knows nothing of the others. The code of every invitation
 * and the token of every guest begin with the two letters of the hall they are from, so a phone knows where to take them.
 */
export function hallLetters(hall: number): string {
  return `${LETTERS[(hall >> 5) & 31] ?? "A"}${LETTERS[hall & 31] ?? "A"}`;
}

/** The hall a code or a token is from, counted from 0, or -1 if it does not say. */
export function hallOf(text: string): number {
  if (text.length < 2) return -1;
  const high = LETTERS.indexOf(text.charAt(0));
  const low = LETTERS.indexOf(text.charAt(1));
  return high === -1 || low === -1 ? -1 : 32 * high + low;
}

// ---------------------------------------------------------------- messages

/** A connection is closed with this code when its guest has arrived on a newer one: a phone's old line, or a tab that was duplicated. */
export const REPLACED = 4001;
/** And with this one when the hall has no room for it. Another may have. */
export const FULL = 4002;

export type ClientMessage =
  /**
   * The first thing a phone says. With the token it was given before, it is the same guest again. `hid` as in a ping.
   * `code` is that of the invitation it has come for, if any: it is let in for that though the hall is full.
   */
  | { t: "hello"; v: number; token?: string; hid?: true; code?: string; club?: TeamId; wear?: Wear }
  /** The team I play with from the next match on, and what I have put on of the season's looks. */
  | { t: "club"; club: TeamId; wear: Wear }
  /** Play whoever is waiting. */
  | { t: "quick" }
  /** Make a code that someone else can join with. */
  | { t: "invite" }
  | { t: "join"; code: string }
  /** Invite a guest who is online. */
  | { t: "ask"; id: string }
  /** No thank you, to the guest who asked with this code. */
  | { t: "decline"; code: string }
  /** Stop waiting. */
  | { t: "cancel" }
  /** The screen that says who is online has been opened, or closed. */
  | { t: "watch"; on: boolean }
  /** What does your clock say? With `hid`, nobody is looking at the game just now: the page is out of sight, or still loading. */
  | { t: "ping"; a: number; hid?: true }
  /** My match is over, and this is how it ended. */
  | { t: "over"; k: number; h: string; s: [number, number]; w: number }
  /** I am leaving the match for good. */
  | { t: "leave" };

export interface Guest {
  id: string;
  name: string;
  /** In a match, so not to be invited. */
  busy: boolean;
}

export type ServerMessage =
  /** `match` says that a match of this guest's is still on. A `start` for it follows. */
  | { t: "welcome"; id: string; name: string; token: string; match: boolean }
  /** Some of the others who are online, for whoever has the screen open that shows them. */
  | { t: "lobby"; online: Guest[] }
  | { t: "queued" }
  | { t: "invited"; code: string }
  | { t: "asked"; from: string; code: string }
  /**
   * The invitation has been taken up, and the match starts as soon as this person is looking at the game: whoever sent it,
   * told to a friend who is ready, or the friend, told to whoever sent it. "invited" again: that friend will not come.
   */
  | { t: "held"; by: string }
  | { t: "refused"; why: string }
  /**
   * A match begins, or goes on for a phone that is coming back. `t0` is the server's time at
   * step 0, in milliseconds. With `resume`, the record so far and how far it is final follow in frames.
   */
  | { t: "start"; seed: number; format: string; slot: number; names: [string, string]; clubs: [TeamId, TeamId]; wears: [Wear, Wear]; t0: number; resume: boolean }
  /** `n` is how many people are looking at the game, this one among them. */
  | { t: "pong"; a: number; b: number; n: number }
  /** The match counts for nothing, and why. */
  | { t: "void"; why: string }
  | { t: "ended"; score: [number, number]; winner: number };

type Bag = Record<string, unknown>;

function open(text: string): Bag | null {
  if (text.length === 0 || text.length > 4096) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Bag) : null;
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const whole = (v: unknown, most: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most;
const words = (v: unknown, most: number): v is string => typeof v === "string" && v.length > 0 && v.length <= most;
const pair = (v: unknown, most: number): v is [number, number] => Array.isArray(v) && v.length === 2 && whole(v[0], most) && whole(v[1], most);

const TOKEN = /^[A-Za-z0-9_-]{1,64}$/;
/** Invitation codes leave out the letters and digits that are easily mistaken for one another. */
export const CODE = /^[A-HJ-NP-Z2-9]{4,8}$/;
const HASH = /^[0-9a-f]{8}$/;
const MOST_TICKS = 0xffffffff;
const MOST_PEOPLE = 10_000_000;

/** A message from a phone, or null if it is not one. Only the known parts are kept. */
export function parseClientMessage(text: string): ClientMessage | null {
  const m = open(text);
  if (!m) return null;
  switch (m["t"]) {
    case "hello": {
      if (!whole(m["v"], 1_000_000)) return null;
      const token = m["token"];
      const code = m["code"];
      const club = m["club"];
      const wear = m["wear"] === undefined ? undefined : wearOf(m["wear"]);
      if (token !== undefined && (typeof token !== "string" || !TOKEN.test(token))) return null;
      if (code !== undefined && (typeof code !== "string" || !CODE.test(code))) return null;
      if (club !== undefined && !isTeam(club)) return null;
      if (wear === null) return null;
      return {
        t: "hello",
        v: m["v"],
        ...(token === undefined ? {} : { token }),
        ...(m["hid"] === true ? { hid: true } : {}),
        ...(code === undefined ? {} : { code }),
        ...(club === undefined ? {} : { club }),
        ...(wear === undefined ? {} : { wear }),
      };
    }
    case "club": {
      const wear = wearOf(m["wear"]);
      return isTeam(m["club"]) && wear ? { t: "club", club: m["club"], wear } : null;
    }
    case "quick":
    case "invite":
    case "cancel":
    case "leave":
      return { t: m["t"] };
    case "join":
    case "decline": {
      const code = m["code"];
      return typeof code === "string" && CODE.test(code) ? { t: m["t"], code } : null;
    }
    case "ask": {
      const id = m["id"];
      return typeof id === "string" && TOKEN.test(id) ? { t: "ask", id } : null;
    }
    case "watch":
      return typeof m["on"] === "boolean" ? { t: "watch", on: m["on"] } : null;
    case "ping":
      if (!finite(m["a"])) return null;
      return m["hid"] === true ? { t: "ping", a: m["a"], hid: true } : { t: "ping", a: m["a"] };
    case "over": {
      const h = m["h"];
      if (!whole(m["k"], MOST_TICKS) || typeof h !== "string" || !HASH.test(h) || !pair(m["s"], 100_000) || !whole(m["w"], 1)) return null;
      return { t: "over", k: m["k"], h, s: [m["s"][0], m["s"][1]], w: m["w"] };
    }
    default:
      return null;
  }
}

function guest(v: unknown): Guest | null {
  if (typeof v !== "object" || v === null) return null;
  const g = v as Bag;
  const id = g["id"];
  const name = g["name"];
  return typeof id === "string" && TOKEN.test(id) && words(name, 32) && typeof g["busy"] === "boolean" ? { id, name, busy: g["busy"] } : null;
}

/** A message from the server, or null if it is not one this build understands. */
export function parseServerMessage(text: string): ServerMessage | null {
  const m = open(text);
  if (!m) return null;
  switch (m["t"]) {
    case "welcome": {
      const id = m["id"];
      const token = m["token"];
      if (typeof id !== "string" || !TOKEN.test(id) || !words(m["name"], 32) || typeof token !== "string" || !TOKEN.test(token)) return null;
      if (typeof m["match"] !== "boolean") return null;
      return { t: "welcome", id, name: m["name"], token, match: m["match"] };
    }
    case "lobby": {
      const list = m["online"];
      if (!Array.isArray(list) || list.length > 200) return null;
      const online: Guest[] = [];
      for (const entry of list) {
        const g = guest(entry);
        if (!g) return null;
        online.push(g);
      }
      return { t: "lobby", online };
    }
    case "queued":
      return { t: m["t"] };
    case "void":
      return words(m["why"], 120) ? { t: "void", why: m["why"] } : null;
    case "invited": {
      const code = m["code"];
      return typeof code === "string" && CODE.test(code) ? { t: "invited", code } : null;
    }
    case "asked": {
      const code = m["code"];
      return words(m["from"], 32) && typeof code === "string" && CODE.test(code) ? { t: "asked", from: m["from"], code } : null;
    }
    case "held":
      return words(m["by"], 32) ? { t: "held", by: m["by"] } : null;
    case "refused":
      return words(m["why"], 120) ? { t: "refused", why: m["why"] } : null;
    case "start": {
      const names = m["names"];
      const clubs = m["clubs"];
      const wears = m["wears"];
      const format = m["format"];
      if (!whole(m["seed"], 0xffffffff) || typeof format !== "string" || !FORMATS.includes(format) || !whole(m["slot"], 1)) return null;
      if (!Array.isArray(names) || names.length !== 2 || !words(names[0], 32) || !words(names[1], 32)) return null;
      if (!Array.isArray(clubs) || clubs.length !== 2 || !isTeam(clubs[0]) || !isTeam(clubs[1])) return null;
      if (!Array.isArray(wears) || wears.length !== 2) return null;
      const [one, two] = [wearOf(wears[0]), wearOf(wears[1])];
      if (!one || !two || !finite(m["t0"]) || typeof m["resume"] !== "boolean") return null;
      return { t: "start", seed: m["seed"], format, slot: m["slot"], names: [names[0], names[1]], clubs: [clubs[0], clubs[1]], wears: [one, two], t0: m["t0"], resume: m["resume"] };
    }
    case "pong":
      return finite(m["a"]) && finite(m["b"]) && whole(m["n"], MOST_PEOPLE) ? { t: "pong", a: m["a"], b: m["b"], n: m["n"] } : null;
    case "ended":
      return pair(m["score"], 100_000) && whole(m["winner"], 1) ? { t: "ended", score: [m["score"][0], m["score"][1]], winner: m["winner"] } : null;
    default:
      return null;
  }
}
