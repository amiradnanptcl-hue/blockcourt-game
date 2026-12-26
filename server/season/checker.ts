// Whether a match was really played. What comes in is where it began (tickets.ts), what it was played by, and what
// the thumbs did. All else is worked out here, by playing it again: a result that is only claimed is worth nothing,
// and one record cannot be sent in for another start.
//
// What this cannot tell is who moved the thumbs. A program that really plays the game is a player to it.
import { decodeRecord, type InputRecord } from "../../src/sim/match/command";
import { dayOf, weekOf } from "../../src/sim/season/calendar";
import { playing, sound } from "../../src/sim/season/played";
import { type Finished, tookPart } from "../../src/sim/season/points";
import { bytesOf, type SentMatch } from "../../src/sim/season/talk";
import { readTicket } from "./tickets";

/** A match that has been played again. */
export interface Checked {
  /** How long it was, in steps. */
  readonly ticks: number;
  readonly finished: Finished;
  /** The week whose cup it was for, or null. */
  readonly week: number | null;
  /** What it is known by (src/sim/season/played.ts). Two matches of a Weekly Cup do not come to the same by chance. */
  readonly mark: string;
}

function readRecord(letters: string): InputRecord | null {
  try {
    const record = decodeRecord(bytesOf(letters));
    return sound(record) && tookPart(record.count(0)) ? record : null;
  } catch {
    return null;
  }
}

/**
 * What a match that somebody sends comes to, or null if nobody can have played it like that. Whether its start is one that
 * was handed out to them is seen to where the tables are. A server that has others to look after gives them a turn at each `rests`.
 */
export async function check({ ticket, played, record: letters }: SentMatch, now: number, rests?: () => Promise<void>): Promise<Checked | null> {
  const day = dayOf(now);
  const week = "week" in played ? played.week : null;
  // Everybody knows the next cups' matches beforehand, for they come out of the number of the week. They count in their own.
  if (week !== null && week !== weekOf(day) && week !== weekOf(day) - 1) return null;
  const given = readTicket(ticket);
  const record = given && readRecord(letters);
  if (!given || !record) return null;
  const going = playing(played, given.seed, record, day);
  let at = going.next();
  for (; !at.done; at = going.next()) if (rests) await rests();
  const again = at.value;
  if (!again || !tookPart(record.entries(0).ticks.filter((tick) => tick < again.ticks).length)) return null;
  return { ticks: again.ticks, finished: again.finished, week, mark: again.mark };
}
