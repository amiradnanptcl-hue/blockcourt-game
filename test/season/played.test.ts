// A match as a phone tells a server of it: read with care, and played again from the thumbs alone.
import { describe, expect, it } from "vitest";
import { fiveASide } from "../../src/levels/fiveASide";
import { oneOnOne } from "../../src/levels/oneOnOne";
import { AWAY, commandMx, commandMz, InputRecord, Move, NEUTRAL, packCommand } from "../../src/sim/match/command";
import { ALL_OPEN, Open } from "../../src/sim/match/rules";
import { dayOf, SEASON_ONE, weekOf } from "../../src/sim/season/calendar";
import { type Again, kindOf, LONGEST, playAgain, type Played, playing, readPlayed, rulesOf, seedOf, sound } from "../../src/sim/season/played";
import { goalsOf } from "../../src/sim/season/today";
import { courtOfWeek, matchesOf } from "../../src/sim/season/weekly";
import { thumbsIn } from "./thumbs";

const DAY = dayOf(SEASON_ONE) + 5;
const WEEK = weekOf(DAY);
const FIRST: Played = { size: 5, step: 0, open: 0, court: "arena" };
const SET: Played = { week: WEEK, cup: 1 };

describe("what a match was played by", () => {
  it("makes the same rules as the game does", () => {
    expect(rulesOf({ size: 5, step: 7, open: ALL_OPEN, court: "beach" })).toEqual({ ...fiveASide[1]!.steps[2], open: [ALL_OPEN, ALL_OPEN] });
    expect(rulesOf({ size: 1, step: 14, open: Open.StepBack, court: "street" })).toEqual({ ...oneOnOne[2]!.steps[4], open: [Open.StepBack, ALL_OPEN] });
    expect(rulesOf(SET)).toEqual(matchesOf(WEEK, "frost")[1].rules);
  });

  it("begins where the server said, and one of the Weekly Cup where the week says", () => {
    expect(seedOf(FIRST, 77)).toBe(77);
    expect(seedOf(SET, 77)).toBe(matchesOf(WEEK, "dragons")[1].seed);
  });

  it("says how strong the computer was, on which court, and which match of the Weekly Cup it was", () => {
    // What counts is the step it was really played at. After two losses on Medium that can be the last of Easy.
    expect(kindOf({ ...FIRST, step: 4 })).toEqual({ level: 0, size: 5, court: "arena", cup: -1 });
    expect(kindOf({ size: 1, step: 5, open: ALL_OPEN, court: "street" })).toEqual({ level: 1, size: 1, court: "street", cup: -1 });
    expect(kindOf(SET)).toEqual({ level: 1, size: 5, court: courtOfWeek(WEEK), cup: 1 });
  });

  it("is read from anybody's words with care", () => {
    expect(readPlayed({ ...FIRST })).toEqual(FIRST);
    expect(readPlayed({ ...SET })).toEqual(SET);
    // Nothing beside what it is asked for comes through.
    expect(readPlayed({ ...FIRST, give: 5 })).toEqual(FIRST);
    const wrong: unknown[] = [
      null, 7, "five", [], {}, { ...FIRST, size: 4 }, { ...FIRST, size: "5" }, { ...FIRST, step: 15 }, { ...FIRST, step: -1 }, { ...FIRST, step: 1.5 },
      { ...FIRST, court: "moon" }, { ...FIRST, court: "toString" }, { week: WEEK, cup: 3 }, { week: WEEK, cup: -1 }, { week: 0.5, cup: 1 }, { week: "1", cup: 1 },
      // A mix of open moves that nobody ever has: they open one after another.
      { ...FIRST, open: Open.Fade }, { ...FIRST, open: ALL_OPEN + 1 }, { ...FIRST, open: -1 },
    ];
    for (const one of wrong) expect(readPlayed(one), JSON.stringify(one)).toBeNull();
  });
});

describe("a record", () => {
  const one = (command: number): InputRecord => {
    const r = new InputRecord(2);
    r.set(0, 5, command);
    return r;
  };

  it("holds what thumbs can do, and nothing else", () => {
    expect(sound(one(packCommand(7, -7, true, 0, 15)))).toBe(true);
    expect(sound(one(packCommand(0, 0, false, 1, Move.Spin)))).toBe(true);
    // Only the server of an online match may hand somebody's player to the computer.
    expect(sound(one(NEUTRAL | AWAY))).toBe(false);
    // A stick further than it goes, either way.
    expect(sound(one(15))).toBe(false);
    expect(sound(one(15 << 4))).toBe(false);
    expect(sound(one(packCommand(0, 0, false, 1, 3)))).toBe(false);
  });

  it("is of one person against the computer, who takes no orders", () => {
    const both = one(NEUTRAL + 1);
    both.set(1, 9, NEUTRAL + 2);
    expect(sound(both)).toBe(false);
    expect(sound(new InputRecord(1))).toBe(false);
    expect(sound(new InputRecord(3))).toBe(false);
  });
});

describe("a match that is played again", () => {
  // Alone, against a computer of Medium: as real as five a side, and a fifth of the work.
  const ALONE: Played = { size: 1, step: 5, open: ALL_OPEN, court: "street" };
  const alone = thumbsIn(ALONE, 5);

  it("comes out as it did on the phone", () => {
    for (const [match, seed, { record, state }] of [[ALONE, 5, alone], [SET, 0, thumbsIn(SET, 0)]] as const) {
      const again = playAgain(match, seed, record, DAY);
      expect(again?.ticks).toBe(state.tick);
      expect(again?.finished.score).toEqual([state.score[0], state.score[1]]);
      expect(again?.finished.won).toBe(state.winner === 0);
    }
  });

  it("says all that a season wants to know: the computer really played against, the court and the cup", () => {
    expect(playAgain(ALONE, 5, alone.record, DAY)!.finished).toMatchObject(kindOf(ALONE));
  });

  it("counts what the day's goals ask for, up to as much as they do", () => {
    const all = [0, 1, 2, 3, 4].map((n) => {
      const [, a, b] = goalsOf(DAY + n);
      const { counts } = playAgain(ALONE, 5, alone.record, DAY + n)!.finished;
      expect(counts[0]).toBeLessThanOrEqual(a.need);
      expect(counts[1]).toBeLessThanOrEqual(b.need);
      return counts;
    });
    expect(all.flat().some((n) => n > 0)).toBe(true);
  });

  it("from another start, or against another computer, is another match: a record is good for its own and no other", () => {
    const own = playAgain(ALONE, 5, alone.record, DAY);
    expect(playAgain(ALONE, 6, alone.record, DAY)).not.toEqual(own);
    expect(playAgain({ ...ALONE, step: 0 }, 5, alone.record, DAY)?.finished.score).not.toEqual(own?.finished.score);
  });

  it("can be played a little at a time, for a server that has others to look after, and comes to the same", () => {
    const own = playing(ALONE, 5, alone.record, DAY);
    let rests = 0;
    let at = own.next();
    for (; !at.done; at = own.next()) rests++;
    expect(at.value).toEqual(playAgain(ALONE, 5, alone.record, DAY));
    // Never more than two seconds of play in one go.
    expect(rests).toBeGreaterThanOrEqual(Math.floor(alone.state.tick / 240));
  });

  it("ends by the clock, though nobody touches anything", () => {
    expect(playAgain(ALONE, 1, new InputRecord(2), DAY)?.ticks).toBeLessThan(LONGEST);
  });
});

describe("what a match is known by", () => {
  const { record, state } = thumbsIn(SET, 0);
  const own = playAgain(SET, 0, record, DAY) as Again;
  /** The same thumbs, but for what somebody has changed about them. */
  const copy = (change: (tick: number, command: number) => number): Again => {
    const r = new InputRecord(2);
    const { ticks, commands } = record.entries(0);
    ticks.forEach((tick, i) => r.set(0, tick, change(tick, commands[i] ?? NEUTRAL)));
    return playAgain(SET, 0, r, DAY) as Again;
  };

  it("is how everything stood at half time: a copy with another end is still a copy", () => {
    const late = copy((tick, c) => (tick > state.tick - 1200 ? NEUTRAL : c));
    expect(late.ticks === own.ticks && late.finished.score.join() === own.finished.score.join()).toBe(false);
    expect(late.mark).toBe(own.mark);
  });

  it("cannot be changed without playing another match: a hair of a difference early on, and the rest of the thumbs miss", () => {
    const early = record.entries(0).ticks.filter((tick, i) => tick > 600 && tick < 2400 && commandMx(record.entries(0).commands[i]!) !== 0 && commandMz(record.entries(0).commands[i]!) !== 0);
    const others = early.slice(0, 6).map((at) => copy((tick, c) => (tick === at ? c ^ 1 : c)));
    const another = others.filter((o) => o.mark !== own.mark);
    expect(another.length).toBeGreaterThan(0);
    for (const o of another) expect([o.ticks, o.finished.score]).not.toEqual([own.ticks, own.finished.score]);
  });

  it("is how it ended, for somebody who had hardly touched anything before half time: two of those are not copies of each other", () => {
    const waking = (from: number): Again => {
      const r = new InputRecord(2);
      for (let i = 0; i < 60; i++) r.set(0, from + i * 40, packCommand((i % 7) - 3, -5, i % 5 === 0, 0, 0));
      return playAgain(SET, 0, r, DAY) as Again;
    };
    expect(waking(14_000).mark).not.toBe(waking(14_600).mark);
  });
});
