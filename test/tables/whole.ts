// The season's server in one piece, for tests: one text in, one answer out.
import { check } from "../../server/season/checker";
import { heed, type Office } from "../../server/season/office";
import type { Answer } from "../../src/sim/season/talk";

export async function hear(office: Office, text: string, from: string, now: number): Promise<Answer> {
  const ask = heed(text);
  return typeof ask === "string" ? { t: ask } : office.hear(ask, from, now, ask.match ? await check(ask.match, now) : null);
}
