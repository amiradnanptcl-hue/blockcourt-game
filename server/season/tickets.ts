// The starts of matches, handed out ahead of time. Only this server can write such a ticket. It says where a match
// begins, and stands for whose it is, which of their matches it is for, and when it was handed out. So nobody can
// make a start up, play one twice, or say that a match was over before it could have been.
import type { Ticket } from "../../src/sim/season/talk";

/** For so long a ticket is good, in milliseconds. A phone that has been without a connection all day can still hand in what it played. */
export const GOOD_FOR = 24 * 3_600_000;
/** Clocks of two machines may be so far apart, in milliseconds. */
export const LEEWAY = 2000;

const words = new TextEncoder();
const sixteens = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/** Who somebody is to the server: a fingerprint of their phone's key, from which nobody gets back to that. */
export async function idOf(key: string): Promise<string> {
  return sixteens(new Uint8Array(await crypto.subtle.digest("SHA-256", words.encode(key))).subarray(0, 16));
}

/** What the tickets are signed with, made from the server's secret. */
export const ringOf = (secret: Uint8Array): Promise<CryptoKey> => crypto.subtle.importKey("raw", Uint8Array.from(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

const MARK = 16;
/** What the server writes under a ticket. */
async function markOf(ring: CryptoKey, id: string, n: number, seed: number, at: number): Promise<string> {
  return sixteens(new Uint8Array(await crypto.subtle.sign("HMAC", ring, words.encode(`${id}.${n}.${seed}.${at}`))).subarray(0, MARK));
}

/** The word that opens the page for whoever looks after the game (report.ts). */
export const passwordOf = (ring: CryptoKey): Promise<string> => markOf(ring, "report", 0, 0, 0);

/** Somebody's ticket for their match number `n`, with a start that nobody has chosen. */
export async function makeTicket(ring: CryptoKey, id: string, n: number, at: number): Promise<Ticket> {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0] || 1;
  return { text: `${n}.${seed}.${at}.${await markOf(ring, id, n, seed, at)}`, seed };
}

/** What stands on a ticket. */
export interface Given {
  /** Which of their matches it is for. */
  readonly n: number;
  readonly seed: number;
  /** When it was handed out. */
  readonly at: number;
}

const FORM = /^([1-9]\d{0,8})\.([1-9]\d{0,9})\.(\d{13})\.([0-9a-f]{32})$/;

/** What stands on it, whoever wrote it. */
export function readTicket(text: string): Given | null {
  const parts = FORM.exec(text);
  const given = parts && { n: Number(parts[1]), seed: Number(parts[2]), at: Number(parts[3]) };
  return given && given.seed <= 0xffffffff ? given : null;
}

/** The same if it is theirs, one of ours, and still good. */
export async function goodTicket(ring: CryptoKey, id: string, text: string, now: number): Promise<Given | null> {
  const given = readTicket(text);
  if (!given || given.at > now + LEEWAY || now - given.at > GOOD_FOR) return null;
  const own = await markOf(ring, id, given.n, given.seed, given.at);
  const its = text.slice(-own.length);
  // Compared to its end wherever the first difference is, so that the time it takes says nothing.
  let differs = 0;
  for (let i = 0; i < own.length; i++) differs |= own.charCodeAt(i) ^ its.charCodeAt(i);
  return differs === 0 ? given : null;
}
