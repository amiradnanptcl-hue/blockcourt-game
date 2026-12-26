// Whether a match was really played. A phone can say what it likes: the thumbs, played again, have to come to a match.
import { describe, expect, it } from "vitest";
import { check } from "../../server/season/checker";
import { AWAY, encodeRecord, InputRecord, NEUTRAL, packCommand } from "../../src/sim/match/command";
import { ALL_OPEN } from "../../src/sim/match/rules";
import { dayOf, SEASON_ONE, weekOf } from "../../src/sim/season/calendar";
import type { Played } from "../../src/sim/season/played";
import { lettersOf, type SentMatch } from "../../src/sim/season/talk";
import { thumbsIn } from "../season/thumbs";

const NOW = SEASON_ONE + 3 * 86_400_000 + 5_000_000;
const WEEK = weekOf(dayOf(NOW));
const ALONE: Played = { size: 1, step: 5, open: ALL_OPEN, court: "street" };
const HOUR = 3_600_000;

/** A ticket as anybody could write it. Whether it is one of ours is seen to where the tables are (tickets.test.ts). */
const ticketOf = (seed: number, n = 4): string => `${n}.${seed}.${NOW - HOUR}.${"0".repeat(32)}`;
const SEED = 1234;
const alone = thumbsIn(ALONE, SEED);
const sent: SentMatch = { ticket: ticketOf(SEED), played: ALONE, record: lettersOf(encodeRecord(alone.record)) };
const letters = (r: InputRecord): string => lettersOf(encodeRecord(r));

describe("a match that is sent", () => {
  it("is played again, and comes to what the phone saw", async () => {
    const { state } = alone;
    const m = await check(sent, NOW);
    expect(m).toMatchObject({ ticks: state.tick, week: null });
    expect(m?.finished).toMatchObject({ level: 1, size: 1, court: "street", cup: -1, score: [state.score[0], state.score[1]] });
  });

  it("can be played again a little at a time, and comes to the same", async () => {
    let rests = 0;
    const m = await check(sent, NOW, () => Promise.resolve(void rests++));
    expect(m).toEqual(await check(sent, NOW));
    expect(rests).toBeGreaterThan(50);
  });

  it("does not count from another start, or from none", async () => {
    expect((await check({ ...sent, ticket: ticketOf(SEED + 1) }, NOW))?.finished.score).not.toEqual([alone.state.score[0], alone.state.score[1]]);
    expect(await check({ ...sent, ticket: "4.5" }, NOW)).toBeNull();
  });

  it("does not count if no thumbs could have played it", async () => {
    const played = (command: number, slot = 0): InputRecord => {
      const { record } = thumbsIn(ALONE, SEED);
      const r = new InputRecord(2);
      record.entries(0).ticks.forEach((tick, i) => r.set(0, tick, record.entries(0).commands[i] ?? 0));
      r.set(slot, 1_000_000, command);
      return r;
    };
    // The one that is made here is as good as the first, but for what is added to it.
    expect(await check({ ...sent, record: letters(played(packCommand(3, 3, true, 0, 0))) }, NOW)).not.toBeNull();
    expect(await check({ ...sent, record: letters(played(NEUTRAL | AWAY)) }, NOW)).toBeNull();
    expect(await check({ ...sent, record: letters(played(15)) }, NOW)).toBeNull();
    expect(await check({ ...sent, record: letters(played(NEUTRAL + 1, 1)) }, NOW)).toBeNull();
  });

  it("does not count if nobody was there", async () => {
    expect(await check({ ...sent, record: letters(new InputRecord(2)) }, NOW)).toBeNull();
  });

  it("does not count if it cannot be read, whatever it is", async () => {
    const bytes = encodeRecord(thumbsIn(ALONE, SEED).record);
    const wrong = [
      new Uint8Array([]), new Uint8Array([7]), new Uint8Array([7, 255]), new Uint8Array([6, ...bytes.slice(1)]), bytes.slice(0, bytes.length - 40),
      new Uint8Array([7, 2, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 1]), new Uint8Array(60_000).fill(255), new Uint8Array(60_000).fill(128),
    ];
    for (const one of wrong) expect(await check({ ...sent, record: lettersOf(one) }, NOW)).toBeNull();
    expect(await check({ ...sent, record: "A" }, NOW)).toBeNull();
  });
});

describe("a match of the Weekly Cup", () => {
  it("begins where the week says, and is known again whatever is added to it", async () => {
    const played: Played = { week: WEEK, cup: 0 };
    const { record } = thumbsIn(played, 0);
    const m = await check({ ...sent, played, record: letters(record) }, NOW);
    expect(m?.week).toBe(WEEK);
    expect(m?.finished.cup).toBe(0);
    // The same with something added after its end, and with another ticket: the match is the same.
    record.set(0, 1_000_000, packCommand(1, 1, false, 0, 0));
    const again = await check({ ticket: ticketOf(77, 5), played, record: letters(record) }, NOW);
    expect(again?.mark).toBe(m?.mark);
  });

  it("is of this week or the last", async () => {
    const { record } = thumbsIn({ week: WEEK, cup: 0 }, 0);
    for (const week of [WEEK + 1, WEEK - 2]) expect(await check({ ...sent, played: { week, cup: 0 }, record: letters(record) }, NOW)).toBeNull();
  });
});
