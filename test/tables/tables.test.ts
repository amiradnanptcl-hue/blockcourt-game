// Everybody who plays, and the tables they stand on. Whether a match was really played is somebody else's business
// (checker.test.ts): here it has been.
import { beforeEach, describe, expect, it } from "vitest";
import { MemoryShelf } from "../../server/season/shelf";
import { type Handed, type Heard, SPARE, Tables, type Told, type Who } from "../../server/season/tables";
import { createRng, nextU32 } from "../../src/sim/rng";
import { dayOf, mondayOf, SEASON_ONE, SEASON_WEEKS, weekOf } from "../../src/sim/season/calendar";
import { BEST } from "../../src/sim/season/league";
import { begun } from "../../src/sim/season/season";
import type { Finished } from "../../src/sim/season/points";
import type { BoardName, Place, Places } from "../../src/sim/season/talk";

const DAY = 86_400_000;
const MINUTE = 60_000;
const MONDAY = SEASON_ONE + 9 * 60 * MINUTE;
const WEEK = weekOf(dayOf(MONDAY));
const STEPS = 3 * 60 * 120; // three minutes

const ann: Who = { id: "a".repeat(32), country: "PH" };
const ben: Who = { id: "b".repeat(32), country: "PH" };
const cem: Who = { id: "c".repeat(32), country: "TR" };
const won: Finished = { level: 0, won: true, size: 5, court: "arena", cup: -1, score: [12, 8], counts: [0, 0] };
const lost: Finished = { ...won, won: false, score: [8, 12] };

let shelf: MemoryShelf;
let tables: Tables;
/** The last ticket each of them has used. */
let last: Map<string, number>;
beforeEach(() => {
  shelf = new MemoryShelf();
  tables = new Tables(shelf);
  last = new Map();
});

const told = (heard: Heard): Told => {
  if (typeof heard === "string") throw new Error(`It said ${heard}`);
  return heard;
};
/** One that lasted three minutes and has just ended. */
const match = (now: number, finished: Finished, more: Partial<Handed> = {}): Handed => ({ n: 1, at: now - 3 * MINUTE, ticks: STEPS, finished, week: null, mark: "", ...more });
/** Somebody plays one with their next ticket. */
const play = (who: Who, now: number, finished: Finished = won, more: Partial<Handed> = {}): Told => {
  const n = (last.get(who.id) ?? 0) + 1;
  last.set(who.id, n);
  return told(tables.take(who, match(now, finished, { n, ...more }), now));
};
const cup = (k: number, score: [number, number], mark: string, week = WEEK): [Finished, Partial<Handed>] => [{ ...won, level: k, cup: k, won: score[0] > score[1], score }, { week, mark }];
const places = (t: Told, name: BoardName): Places => {
  const p = t.standing[name];
  if (!p) throw new Error(`Not on the table: ${name}`);
  return p;
};
const world = (t: Told, name: BoardName = "week"): Place => places(t, name).world;

describe("a match that was really played", () => {
  it("puts somebody on the tables of the week and the season, in the world and at home", () => {
    const t = play(ann, MONDAY);
    expect(t.standing.week).toEqual({ world: { points: 10, place: 1, of: 1, next: null }, home: { points: 10, place: 1, of: 1, next: null } });
    expect(t.standing.season).toEqual(t.standing.week);
    expect(t.standing.cup).toBeNull();
    expect(t.name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+ \d\d$/);
    expect(t.country).toBe("PH");
  });

  it("is ranked with everybody's", () => {
    play(ann, MONDAY, lost);
    play(cem, MONDAY + MINUTE, { ...won, level: 2 });
    const t = play(ben, MONDAY + 2 * MINUTE, won);
    expect(t.standing.week).toEqual({ world: { points: 10, place: 2, of: 3, next: 30 }, home: { points: 10, place: 1, of: 2, next: null } });
    expect(world(told(tables.hello(ann, MONDAY + 3 * MINUTE)))).toEqual({ points: 5, place: 3, of: 3, next: 10 });
  });

  it("says where they stood before", () => {
    play(ann, MONDAY, won);
    play(ben, MONDAY, lost);
    const t = play(ben, MONDAY + 4 * MINUTE, { ...won, level: 1 });
    expect(t.was?.week?.world.place).toBe(2);
    expect(world(t).place).toBe(1);
    expect(play(cem, MONDAY).was?.week).toBeNull();
  });

  it("counts with the ten best of the week, as in the game", () => {
    let t = play(ann, MONDAY, lost);
    for (let i = 1; i <= BEST; i++) t = play(ann, MONDAY + i * 4 * MINUTE, won);
    expect(world(t).points).toBe(100);
    expect(world(play(ann, MONDAY + 60 * MINUTE, lost)).points).toBe(100);
  });

  it("leaves nothing behind but what it says: who only looks is not written down", () => {
    tables.hello(ann, MONDAY);
    tables.hello(ann, MONDAY, true);
    expect([...shelf.list("p:")]).toEqual([]);
    expect(told(tables.hello(ann, MONDAY)).standing).toEqual({ week: null, season: null, cup: null });
  });

  it("costs four entries, and one of the Weekly Cup five", () => {
    play(ann, MONDAY);
    const before = shelf.puts;
    play(ann, MONDAY + 4 * MINUTE);
    expect(shelf.puts - before).toBe(4);
    play(ann, MONDAY + 8 * MINUTE, ...cup(0, [15, 9], "x"));
    expect(shelf.puts - before).toBe(9);
  });
});

describe("a ticket", () => {
  it("is good for one match: the same again only says how they stand", () => {
    play(ann, MONDAY);
    const again = told(tables.take(ann, match(MONDAY + MINUTE, { ...won, level: 2 }), MONDAY + MINUTE));
    expect(world(again).points).toBe(10);
    expect(again.was).toBeUndefined();
  });

  it("is of no use for a match that would have ended later than now", () => {
    expect(tables.take(ann, match(MONDAY, won, { at: MONDAY - 2 * MINUTE }), MONDAY)).toBe("no");
    expect(tables.take(ann, match(MONDAY, won, { at: MONDAY - 3 * MINUTE + 1500 }), MONDAY)).not.toBe("no");
  });

  it("does not let two matches be played at the same time", () => {
    // Three handed out together, and three matches of three minutes in five.
    const at = MONDAY;
    const now = at + 5 * MINUTE;
    expect(tables.take(ann, match(now, won, { n: 1, at }), now)).not.toBe("no");
    expect(tables.take(ann, match(now, won, { n: 2, at }), now)).toBe("no");
    expect(tables.take(ann, match(now, won, { n: 2, at }), now + MINUTE)).not.toBe("no");
    expect(tables.take(ann, match(now, won, { n: 3, at }), now + 3 * MINUTE)).toBe("no");
  });

  it("serves for matches that were played without a connection, one after the other", () => {
    const now = MONDAY + 60 * MINUTE;
    for (const n of [1, 2, 3]) expect(tables.take(ann, match(now, won, { n, at: MONDAY }), now)).not.toBe("no");
    expect(world(told(tables.hello(ann, now))).points).toBe(30);
  });
});

describe("the Weekly Cup's table", () => {
  it("goes by how much each of the three was won by", () => {
    play(ann, MONDAY, ...cup(0, [15, 9], "a"));
    const t = play(ann, MONDAY + 4 * MINUTE, ...cup(1, [11, 9], "b"));
    expect(world(t, "cup").points).toBe(8);
    expect(world(play(ann, MONDAY + 8 * MINUTE, ...cup(2, [5, 21], "c")), "cup").points).toBe(8);
    expect(world(play(ann, MONDAY + 12 * MINUTE, ...cup(0, [12, 9], "d")), "cup").points).toBe(8);
    expect(world(play(ann, MONDAY + 16 * MINUTE, ...cup(0, [19, 9], "e")), "cup").points).toBe(12);
  });

  it("has everybody who tried, won or lost", () => {
    expect(world(play(ann, MONDAY, ...cup(0, [9, 15], "a")), "cup")).toEqual({ points: 0, place: 1, of: 1, next: null });
  });

  it("takes no match twice, from whomever it comes", () => {
    play(ann, MONDAY, ...cup(0, [15, 9], "the same"));
    expect(tables.take(ben, match(MONDAY + MINUTE, ...cup(0, [15, 9], "the same")), MONDAY + MINUTE)).toBe("no");
    const [f, m] = cup(0, [15, 9], "the same");
    expect(tables.take(ben, match(MONDAY + MINUTE, f, m), MONDAY + MINUTE)).toBe("no");
    expect(world(play(ben, MONDAY + 2 * MINUTE, ...cup(0, [15, 9], "another")), "cup").of).toBe(2);
  });

  it("is over on Monday: one that arrives late counts as any other match", () => {
    const monday = MONDAY + 7 * DAY;
    const t = play(ann, monday, ...cup(2, [15, 9], "a"));
    expect(t.standing.cup).toBeNull();
    expect(world(t).points).toBe(30);
  });
});

describe("time", () => {
  it("empties the week's table on Monday, and the season's goes on", () => {
    play(ann, MONDAY, { ...won, level: 2 });
    play(ben, MONDAY, won);
    const monday = MONDAY + 7 * DAY;
    const t = told(tables.hello(ann, monday, true));
    expect(t.standing.week).toBeNull();
    expect(world(t, "season")).toEqual({ points: 30, place: 1, of: 2, next: null });
    expect(t.lists?.week.world).toEqual([]);
    const after = play(ben, monday, { ...won, level: 2 });
    expect(world(after)).toEqual({ points: 30, place: 1, of: 1, next: null });
    expect(world(after, "season")).toEqual({ points: 40, place: 1, of: 2, next: null });
  });

  it("begins a new season with an empty table, and keeps the first hundred of the last", () => {
    play(ann, MONDAY, { ...won, level: 2 });
    play(ben, MONDAY, won);
    const next = MONDAY + SEASON_WEEKS * 7 * DAY;
    expect(told(tables.hello(ann, next)).standing.season).toBeNull();
    const t = play(cem, next, lost);
    expect(world(t, "season")).toEqual({ points: 5, place: 1, of: 1, next: null });
    expect(shelf.get<{ top: { id: string }[] }>("end:1")?.top.map((r) => r.id)).toEqual([ann.id, ben.id]);
  });

  it("makes it forget whoever has not played for sixty days, as the game promises, even while nobody plays at all", () => {
    play(ann, MONDAY);
    for (let day = 1; day <= 60; day++) {
      // Not before the season is over in which they have played.
      if (day <= SEASON_WEEKS * 7) expect(shelf.get(`p:${ann.id}`)).toBeDefined();
      if (day === SEASON_WEEKS * 7) play(ben, MONDAY + day * DAY);
      expect(tables.tidy(MONDAY + day * DAY)).toBe("");
    }
    // Nor are they among the first of the season that is over.
    expect(JSON.stringify([...shelf.kept])).not.toContain(ann.id);
    expect(shelf.get(`p:${ben.id}`)).toBeDefined();
  });

  it("makes it do so a few thousand at a time, so that nobody waits for it, and even on a day that is full", () => {
    const gone = { season: begun(dayOf(MONDAY)), earlier: 0, country: "PH", turn: 0, used: 1, until: 0 };
    for (let i = 0; i < 8000; i++) shelf.put(`p:${i.toString(16).padStart(32, "0")}`, gone);
    const looked: number[] = [];
    const list = shelf.list.bind(shelf);
    shelf.list = <T>(prefix: string, after?: string, most?: number): [string, T][] => {
      const some = list<T>(prefix, after, most);
      if (prefix === "p:") looked.push(some.length);
      return some;
    };
    const later = MONDAY + 59 * DAY;
    tables = new Tables(shelf, { requests: 1 });
    tables.hello(cem, later);
    expect(tables.hello(cem, later)).toBe("closed");
    let rounds = 0;
    for (let from = tables.tidy(later); from !== ""; from = tables.tidy(later, from)) rounds++;
    expect(rounds).toBeGreaterThan(0);
    expect(Math.max(...looked)).toBeLessThanOrEqual(5000);
    expect(list("p:")).toEqual([]);
  });

  it("clears away what the matches of old Weekly Cups were known by, once none can come in any more", () => {
    play(ann, MONDAY, ...cup(0, [15, 9], "12000.0000c0de"));
    const kept = (): number => [...shelf.list("f:")].length;
    expect(kept()).toBe(1);
    // One that was played on Sunday without a connection arrives on Monday, and may still be somebody else's.
    tables.hello(ann, MONDAY + 7 * DAY);
    expect(kept()).toBe(1);
    tables.hello(ann, MONDAY + 14 * DAY);
    expect(kept()).toBe(0);
    // The same when it has slept through all of that.
    play(ann, MONDAY + 14 * DAY + MINUTE, ...cup(0, [15, 9], "12000.0000c0de", WEEK + 2));
    tables = new Tables(shelf);
    tables.hello(ann, MONDAY + 60 * DAY);
    expect(kept()).toBe(0);
  });
});

describe("a country", () => {
  it("stays as it is for the week, wherever the phone is", () => {
    play(ann, MONDAY);
    const t = play({ ...ann, country: "TR" }, MONDAY + DAY);
    expect(t.country).toBe("PH");
    expect(places(t, "week").home?.points).toBe(20);
    expect(told(tables.hello(cem, MONDAY + DAY, true)).lists?.week.home).toEqual([]);
  });

  it("is the new one from Monday on, with the whole season", () => {
    play(ann, MONDAY);
    play(ben, MONDAY);
    const monday = MONDAY + 7 * DAY;
    const t = play({ ...ann, country: "TR" }, monday);
    expect(t.country).toBe("TR");
    expect(places(t, "season").home).toEqual({ points: 20, place: 1, of: 1, next: null });
    expect(places(told(tables.hello(ben, monday)), "season").home).toEqual({ points: 10, place: 1, of: 1, next: null });
  });

  it("nobody knows has no table of its own", () => {
    const t = play({ ...ann, country: "" }, MONDAY);
    expect(t.standing.week?.home).toBeNull();
    expect(told(tables.hello({ ...ann, country: "" }, MONDAY, true)).lists?.week.home).toEqual([]);
  });
});

describe("the lists", () => {
  it("name the first ten, and mark whoever asks", () => {
    for (let i = 0; i < 14; i++) for (let k = 0; k <= i; k++) play({ id: i.toString(16).repeat(32), country: i % 2 ? "PH" : "TR" }, MONDAY + k * 4 * MINUTE, i > 9 ? { ...won, level: 1 } : won);
    const { lists } = told(tables.hello({ id: "d".repeat(32), country: "PH" }, MONDAY + DAY, true));
    expect(lists?.week.world.map((l) => l.place)).toEqual([1, 1, 1, 1, 5, 6, 7, 8, 9, 10]);
    expect(lists?.week.world.filter((l) => l.me).length).toBe(1);
    expect(lists?.week.home.length).toBe(7);
    expect(JSON.stringify(lists)).not.toMatch(/[0-9a-f]{32}/);
  });
});

describe("somebody", () => {
  it("can have another name, which the lists then say as well", () => {
    const first = play(ann, MONDAY).name;
    const second = told(tables.rename(ann, MONDAY)).name;
    expect(second).not.toBe(first);
    const t = told(tables.hello(ann, MONDAY, true));
    expect(t.name).toBe(second);
    for (const list of [t.lists?.week.world, t.lists?.week.home, t.lists?.season.world]) expect(list?.map((l) => l.name)).toEqual([second]);
    expect(play(ann, MONDAY + 5 * MINUTE).name).toBe(second);
  });

  it("can have another name before their first match, and goes by it from then on", () => {
    const first = told(tables.hello(ann, MONDAY)).name;
    const second = told(tables.rename(ann, MONDAY)).name;
    expect(second).not.toBe(first);
    expect(told(tables.hello(ann, MONDAY)).name).toBe(second);
    const t = play(ann, MONDAY + 4 * MINUTE);
    expect(t.name).toBe(second);
    expect(world(t)).toEqual({ points: 10, place: 1, of: 1, next: null });
  });

  it("whose name stands on no list costs two entries for another one", () => {
    tables.rename(ann, MONDAY);
    const { puts } = shelf;
    tables.rename(ann, MONDAY);
    expect(shelf.puts - puts).toBe(2);
  });

  it("can be forgotten, and then there is no trace of them", () => {
    play(ann, MONDAY);
    play(ben, MONDAY, ...cup(0, [15, 9], "a"));
    tables.forget(ben.id, MONDAY);
    expect(JSON.stringify([...shelf.kept])).not.toContain(ben.id);
    const t = told(tables.hello(ann, MONDAY, true));
    expect(world(t).of).toBe(1);
    expect(t.lists?.cup.world).toEqual([]);
    expect(() => tables.forget(cem.id, MONDAY)).not.toThrow();
  });

  it("of a season that is over is forgotten there too", () => {
    play(ann, MONDAY);
    const next = MONDAY + SEASON_WEEKS * 7 * DAY;
    play(ben, next);
    expect(shelf.get<{ top: unknown[] }>("end:1")?.top.length).toBe(1);
    tables.forget(ann.id, next);
    expect(shelf.get<{ top: unknown[] }>("end:1")?.top.length).toBe(0);
  });
});

describe("the day's share", () => {
  it("is not gone over: then the tables are closed until midnight, and open again after it", () => {
    tables = new Tables(shelf, { requests: 10 });
    for (let i = 0; i < 10; i++) expect(tables.hello(ann, MONDAY)).not.toBe("closed");
    expect(tables.hello(ann, MONDAY)).toBe("closed");
    expect(tables.take(ann, match(MONDAY, won), MONDAY)).toBe("closed");
    expect(tables.rename(ann, MONDAY)).toBe("closed");
    expect(tables.hello(ann, MONDAY + DAY)).not.toBe("closed");
  });

  it("goes by what is written as well", () => {
    tables = new Tables(shelf, { rows: 12 });
    for (const n of [0, 1, 2]) play(ann, MONDAY + n * 4 * MINUTE);
    expect(tables.take(ann, match(MONDAY + 12 * MINUTE, won, { n: 4 }), MONDAY + 12 * MINUTE)).toBe("closed");
  });

  it("is known to the last request, however often the server has slept", () => {
    for (let i = 0; i < 6; i++) {
      tables = new Tables(shelf, { requests: 6 });
      expect(tables.hello(ann, MONDAY)).not.toBe("closed");
    }
    tables = new Tables(shelf, { requests: 6 });
    expect(tables.hello(ann, MONDAY)).toBe("closed");
  });

  it("counts a match that came to nothing as much as any other: it has been the same work", () => {
    tables = new Tables(shelf, { requests: 6 });
    for (let i = 0; i < 3; i++) expect(tables.refused(MONDAY)).toBe("no");
    expect(tables.refused(MONDAY)).toBe("closed");
    expect(tables.hello(ann, MONDAY)).toBe("closed");
  });

  it("does not keep anybody from being forgotten, but nobody can ask for that without end either", () => {
    tables = new Tables(shelf, { requests: 4 });
    play(ann, MONDAY);
    for (let i = 0; i < 9; i++) tables.hello(ann, MONDAY);
    expect(tables.forget(ann.id, MONDAY)).toBe("gone");
    expect(shelf.get(`p:${ann.id}`)).toBeUndefined();
    let more = 0;
    while (tables.forget(ben.id, MONDAY) === "gone") more++;
    expect(more).toBe(SPARE.requests - 1);
    expect(tables.forget(ben.id, MONDAY + DAY)).toBe("gone");
  });
});

describe("who comes back", () => {
  const today = dayOf(MONDAY);
  const come = (first: number, after: number, now: number): Heard => tables.hello(ann, now, false, [first, after]);
  const visits = (now: number): readonly unknown[] => {
    const all = tables.report(now);
    return all === "closed" ? [] : all.visits;
  };

  it("is counted by the day they first came, without saying who", () => {
    for (let i = 0; i < 4; i++) come(today, 0, MONDAY);
    come(today, 1, MONDAY + DAY);
    for (let i = 0; i < 2; i++) come(today, 7, MONDAY + 7 * DAY);
    expect(visits(MONDAY + 7 * DAY)).toEqual([{ first: today, counts: [4, 1, 0, 0, 0, 0, 0, 2] }]);
    expect([...shelf.list("p:")]).toEqual([]);
  });

  it("is counted with a match as well", () => {
    tables.take(ann, match(MONDAY, won), MONDAY, [today, 0]);
    expect(visits(MONDAY)).toEqual([{ first: today, counts: [1] }]);
  });

  it("cannot be counted for a day that is not today", () => {
    come(today, 3, MONDAY);
    come(today - 90, 90, MONDAY);
    come(today + 5, 0, MONDAY);
    expect(visits(MONDAY)).toEqual([]);
    // A phone's midnight can come a little before or after the server's.
    come(today - 1, 0, MONDAY);
    expect(visits(MONDAY).length).toBe(1);
  });
});

describe("two requests that arrive the wrong way round", () => {
  it("do not bring back the week that is over, nor wipe the one that has begun", () => {
    const midnight = MONDAY + 7 * DAY - 9 * 60 * MINUTE;
    play(ann, midnight + 40);
    const t = play(ben, midnight - 60);
    expect(world(t)).toEqual({ points: 10, place: 1, of: 2, next: null });
    expect(tables.report(midnight)).toMatchObject({ used: { requests: 5 } });
  });
});

describe("a store that fails", () => {
  it("keeps all of a match or nothing of it, and the tables go on from there", () => {
    play(ann, MONDAY);
    const before = structuredClone(shelf.kept);
    const put = shelf.put.bind(shelf);
    for (let most = 0; most < 5; most++) {
      let n = 0;
      shelf.put = (key, value) => {
        if (n++ === most) throw new Error("Exceeded allowed rows written in Durable Objects free tier.");
        put(key, value);
      };
      expect(() => tables.take(ben, match(MONDAY + MINUTE, ...cup(0, [15, 9], "12000.0000c0de")), MONDAY + MINUTE)).toThrow("free tier");
      expect(shelf.kept).toEqual(before);
    }
    shelf.put = put;
    const t = play(ben, MONDAY + 4 * MINUTE, ...cup(0, [15, 9], "12000.0000c0de"));
    expect(world(t)).toMatchObject({ points: 10, of: 2 });
    expect(world(t, "cup")).toMatchObject({ points: 6, of: 1 });
  });
});

describe("over weeks, with everybody playing at once", () => {
  it("the tables are what counting everybody anew would make of them, and sleep makes no difference", () => {
    const r = createRng(42);
    const people = Array.from({ length: 90 }, (_, i): Who => ({ id: i.toString(16).padStart(2, "0").repeat(16), country: ["PH", "TR", "ID", ""][i % 4] as string }));
    for (let n = 0, now = MONDAY; n < 2500; n++, now += 6 * 60 * MINUTE * (nextU32(r) % 3)) {
      const i = nextU32(r) % people.length;
      const who = people[i]!;
      const roll = nextU32(r) % 100;
      if (roll < 2) {
        tables.forget(who.id, now);
        last.delete(who.id);
      } else if (roll < 4) people[i] = { ...who, country: ["PH", "TR", "ID"][nextU32(r) % 3] as string };
      else if (roll < 6 && last.has(who.id)) tables.rename(who, now);
      else if (roll < 9) tables = new Tables(shelf);
      else {
        const score: [number, number] = [nextU32(r) % 20, nextU32(r) % 20];
        const f: Finished = { ...won, level: nextU32(r) % 3, won: score[0] > score[1], score };
        // Those who have not played for sixty days begin again with their first ticket.
        const kept = shelf.get<{ used: number }>(`p:${who.id}`);
        last.set(who.id, kept?.used ?? 0);
        const isCup = nextU32(r) % 3 === 0;
        play(who, now, isCup ? { ...f, cup: f.level } : f, isCup ? { week: weekOf(dayOf(now)), mark: `mark ${n}`, at: now - 30 * MINUTE } : { at: now - 30 * MINUTE });
      }
      if (n % 250 === 249) compare(now);
    }

    function compare(now: number): void {
      const week = weekOf(dayOf(now));
      const all = [...shelf.list<{ season: { week: number; number: number; best: number[]; cup: ([number, number] | null)[] }; earlier: number; country: string }>("p:")].map(([key, p]) => ({ id: key.slice(2), ...p }));
      const sum = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0);
      const playing = all.filter((p) => p.season.week === week);
      for (const p of all) {
        const { standing } = told(tables.hello({ id: p.id, country: p.country }, now));
        const mine = sum(p.season.best);
        const now3 = p.season.week === week;
        if (!now3) expect(standing.week).toBeNull();
        else {
          expect(standing.week?.world).toMatchObject({ points: mine, place: 1 + playing.filter((o) => sum(o.season.best) > mine).length, of: playing.length });
          const home = playing.filter((o) => o.country === p.country);
          if (p.country) expect(standing.week?.home).toMatchObject({ place: 1 + home.filter((o) => sum(o.season.best) > mine).length, of: home.length });
          const margins = (o: (typeof all)[number]): number => sum(o.season.cup.map((s) => (s ? Math.max(0, s[0] - s[1]) : 0)));
          const inCup = playing.filter((o) => o.season.cup.some((s) => s !== null));
          if (!inCup.includes(p)) expect(standing.cup).toBeNull();
          else expect(standing.cup?.world).toMatchObject({ points: margins(p), place: 1 + inCup.filter((o) => margins(o) > margins(p)).length, of: inCup.length });
        }
      }
      expect(mondayOf(week)).toBeLessThanOrEqual(dayOf(now));
    }
  });
});
