// Everybody who plays the season, and the tables they stand on: the ten best matches of the week, the season,
// and the Weekly Cup, each for the world and for every country. It believes what it is told of a match, since
// that has been played again before it gets here (checker.ts). What it does look after is that a match counts
// once, and that nobody plays two at a time.
//
// Nothing here waits for anything, so whatever comes in is dealt with one after the other. A match costs four
// entries on the shelf: the player, the world, their country, and what the day has cost so far. That matters, for
// Cloudflare allows an account a certain number of them a day, and the hall where online matches are played lives
// on the same.
import { SIM_HZ } from "../../src/sim/constants";
import { dayOf, SEASON_WEEKS, seasonOf, weekOf } from "../../src/sim/season/calendar";
import { sumOf } from "../../src/sim/season/league";
import { asOf, begun, finished, type Season } from "../../src/sim/season/season";
import { type BoardName, BOARDS, type Line, type Lists, type Place, type Standing } from "../../src/sim/season/talk";
import { totalOf } from "../../src/sim/season/weekly";
import { type Board, EMPTY, enter, leave, manyOf, nextAbove, placeOf } from "./board";
import type { Checked } from "./checker";
import { nameOf } from "./names";
import type { Shelf } from "./shelf";
import { type Given, LEEWAY } from "./tickets";

export interface Who {
  /** The fingerprint of their phone's key. */
  readonly id: string;
  /** Where they are now, as two letters, or "" if nobody knows. */
  readonly country: string;
}

/** A match that has been played again, with the number of its ticket and when that was handed out. */
export type Handed = Checked & Pick<Given, "n" | "at">;

/** How somebody stands, for the answer to them. */
export interface Told {
  readonly name: string;
  readonly country: string;
  readonly standing: Standing;
  /** The last ticket they have used. */
  readonly used: number;
  readonly lists?: Lists;
  readonly was?: Standing;
}
export type Heard = Told | "no" | "closed";
/** The day a phone first had the game open, and how many days ago that was. */
export type Visit = readonly [number, number];

interface Player {
  readonly season: Season;
  /** What the ten best of the season's earlier weeks came to. */
  readonly earlier: number;
  /** Where they play for this week. */
  readonly country: string;
  /** How often they have asked for another name. */
  readonly turn: number;
  readonly used: number;
  /** Up to when their matches fill the time. The next cannot have begun before that. */
  readonly until: number;
}

/** The tables of the world, or of a country. */
interface Scope {
  readonly week: number;
  readonly season: number;
  readonly boards: Readonly<Record<BoardName, Board>>;
}
type Points = Readonly<Record<BoardName, number | null>>;

/** What of a day's requests and entries this may use. */
export interface Share {
  readonly requests: number;
  readonly rows: number;
}
interface Use extends Share {
  readonly day: number;
}
/** Cloudflare allows an account 100,000 of each a day. The hall has the rest. */
export const SHARE: Share = { requests: 30_000, rows: 60_000 };
/** What is left on top of that for whoever wants to be forgotten, and for whoever looks after this, on a day that is full. */
export const SPARE: Share = { requests: 2000, rows: 10_000 };
const NONE: Share = { requests: 0, rows: 0 };

const WORLD = "";
/** So many lines of a table are handed out. */
export const LINES = 10;
/** Whoever has not played for so many days is forgotten. A season is no longer than that, and the game promises sixty (src/season/ranksWords.ts). */
const KEPT_DAYS = SEASON_WEEKS * 7;
/** So many players are looked at in one go, for those who have been gone for that long. It takes a tenth of a second or so. */
const LOOKS = 5000;
/** So long after their first day it is still counted who comes back. */
const VISITS = 60;

const NOT_ON = { week: null, season: null, cup: null } as const;

/** What the page says for whoever looks after this (report.ts). */
export interface Report {
  /** For each first day, how many had the game open on that day, on the next, and so on. */
  readonly visits: readonly { readonly first: number; readonly counts: readonly number[] }[];
  /** How many are on the season's table. */
  readonly players: number;
  readonly used: Share;
}

const newcomer = (day: number, country: string): Player => ({ season: begun(day), earlier: 0, country, turn: 0, used: 0, until: 0 });

/** Somebody as they stand today. In a new week they play for wherever they are then. */
function today(p: Player, day: number, country: string): Player {
  const season = asOf(p.season, day);
  if (season.week === p.season.week) return { ...p, season };
  const goesOn = season.number === p.season.number;
  return { ...p, season, earlier: goesOn ? p.earlier + sumOf(p.season.best) : 0, country: country || p.country };
}

/** What they have on each table, or null where they are not on it. */
function pointsOf({ season, earlier }: Player): Points {
  const week = sumOf(season.best);
  return { week: week || null, season: earlier + week || null, cup: season.cup.some((s) => s !== null) ? totalOf(season.cup) : null };
}

const two = (n: number): string => n.toString(16).padStart(2, "0");
/** What matches of a week's cup were known by is kept in 256 heaps, by its last two signs: none grows large, and all of them are soon thrown away. */
const heapOf = (week: number, mark: string): string => `f:${week}:${mark.slice(-2)}`;

const place = (b: Board, points: number): Place => ({ points, place: placeOf(b, points), of: manyOf(b), next: nextAbove(b, points) });

export class Tables {
  private readonly scopes = new Map<string, Scope>();
  private use: Use;
  private latest = 0;
  private readonly share: Share;

  constructor(
    private readonly shelf: Shelf,
    share: Partial<Share> = {},
  ) {
    this.share = { ...SHARE, ...share };
    this.use = shelf.get<Use>("use") ?? { day: 0, ...NONE };
  }

  /** How somebody stands, with the first of every table if they want to see those. */
  hello(who: Who, at: number, lists = false, visit?: Visit): Heard {
    return this.within(at, 1, (now, day) => {
      if (visit) this.visit(visit, now);
      const kept = this.shelf.get<Player>(`p:${who.id}`);
      return this.told(who.id, kept ? today(kept, day, kept.country) : newcomer(day, who.country), now, lists);
    });
  }

  /** Somebody has finished a match. It counts on the day it gets here. Whoever has played it again has been asked as well: that makes two. */
  take(who: Who, m: Handed, at: number, visit?: Visit): Heard {
    return this.within(at, 2, (now, day) => {
      if (visit) this.visit(visit, now);
      return this.enters(who, m, now, day);
    });
  }

  /** A match that does not count has been as much work as any other. */
  refused(at: number): "no" | "closed" {
    return this.within(at, 2, () => "no");
  }

  /** Somebody has only looked for the way to the report. */
  missed(at: number): "no" | "closed" {
    return this.within(at, 1, () => "no", SPARE);
  }

  private enters(who: Who, m: Handed, now: number, day: number): Told | "no" {
    const kept = this.shelf.get<Player>(`p:${who.id}`);
    const p = kept ? today(kept, day, who.country) : newcomer(day, who.country);
    // The answer to that match was lost on its way, and it has been sent again.
    if (m.n <= p.used) return this.told(who.id, p, now, false);
    const until = Math.max(m.at, p.until) + (m.ticks * 1000) / SIM_HZ;
    if (until > now + LEEWAY) return "no";
    if (m.week !== null) {
      const heap = heapOf(m.week, m.mark);
      const known = this.shelf.get<Set<string>>(heap) ?? new Set();
      const mark = `${m.finished.cup}.${m.mark}`;
      if (known.has(mark)) return "no";
      this.put(heap, known.add(mark));
    }
    const was = this.standing(p, now);
    const { season } = finished(p.season, { ...m.finished, cup: m.week === p.season.week ? m.finished.cup : -1 });
    const next: Player = { ...p, season, used: m.n, until };
    const before = kept ? pointsOf(p) : NOT_ON;
    // The season of somebody who plays for another country now goes there with them.
    const moved = kept !== undefined && kept.country !== p.country && before.season !== null;
    if (moved && kept.country) this.change(kept.country, now, (b) => ({ ...b, season: leave(b.season, who.id, before.season) }));
    if (next.country) this.enter(next.country, now, who.id, next, moved ? { ...before, season: null } : before);
    this.enter(WORLD, now, who.id, next, before);
    this.put(`p:${who.id}`, next);
    return { ...this.told(who.id, next, now, false), was };
  }

  /** Another name for somebody, whether they have played yet or not. */
  rename(who: Who, at: number): Heard {
    return this.within(at, 1, (now, day) => {
      const kept = this.shelf.get<Player>(`p:${who.id}`) ?? newcomer(day, who.country);
      const p = { ...kept, turn: kept.turn + 1 };
      const isIn = (b: Board): boolean => b.top.some((r) => r.id === who.id);
      const called = (b: Board): Board => (isIn(b) ? { ...b, top: b.top.map((r) => (r.id === who.id ? { ...r, turn: p.turn } : r)) } : b);
      for (const name of this.scopesOf(p)) {
        const { boards } = this.scope(name, now);
        if (BOARDS.some((b) => isIn(boards[b]))) this.change(name, now, ({ week, season, cup }) => ({ week: called(week), season: called(season), cup: called(cup) }));
      }
      this.put(`p:${who.id}`, p);
      return this.told(who.id, today(p, day, p.country), now, true);
    });
  }

  /** Nothing is left of them. There is something put by for that on a day that is full. */
  forget(id: string, at: number): "gone" | "closed" {
    const go = (now: number, day: number): "gone" => {
      const kept = this.shelf.get<Player>(`p:${id}`);
      if (!kept) return "gone";
      const has = pointsOf(today(kept, day, kept.country));
      for (const scope of this.scopesOf(kept)) {
        this.change(scope, now, (b) => ({ week: leave(b.week, id, has.week), season: leave(b.season, id, has.season), cup: leave(b.cup, id, has.cup) }));
      }
      this.unlist(new Set([id]));
      this.delete(`p:${id}`);
      return "gone";
    };
    return this.within(at, 1, go, SPARE);
  }

  /**
   * Once a day: forgets whoever has not played for so long. It looks at a few thousand in one go, so that nobody waits
   * for it, and says where to go on from: "" once it has been round, or if the day has no room left even for this.
   */
  tidy(at: number, after = ""): string {
    const go = (_: number, day: number): string => {
      const some = [...this.shelf.list<Player>("p:", after, LOOKS)];
      const gone = new Set(some.filter(([, p]) => day - p.season.day > KEPT_DAYS).map(([key]) => key.slice(2)));
      if (gone.size > 0) this.unlist(gone);
      for (const id of gone) this.delete(`p:${id}`);
      return some.length < LOOKS ? "" : (some.at(-1)?.[0] ?? "");
    };
    const next = this.within(at, 1, go, SPARE);
    return next === "closed" ? "" : next;
  }

  /** They are not among the first of a season that is over any more either. */
  private unlist(ids: ReadonlySet<string>): void {
    for (const [key, end] of [...this.shelf.list<Board>("end:")]) if (end.top.some((r) => ids.has(r.id))) this.put(key, { ...end, top: end.top.filter((r) => !ids.has(r.id)) });
  }

  /** Somebody has the game open who first had it open on that day, so many days ago. Nobody knows who. */
  private visit([first, after]: Visit, now: number): void {
    if (after > VISITS || Math.abs(first + after - dayOf(now)) > 1) return;
    const counts = [...(this.shelf.get<number[]>(`v:${first}`) ?? [])];
    while (counts.length <= after) counts.push(0);
    counts[after] = (counts[after] ?? 0) + 1;
    this.put(`v:${first}`, counts);
  }

  /** For whoever looks after this. */
  report(at: number): Report | "closed" {
    const read = (now: number): Report => {
      const visits = [...this.shelf.list<number[]>("v:")].map(([key, counts]) => ({ first: Number(key.slice(2)), counts }));
      const { boards } = this.scope(WORLD, now);
      return { visits, players: manyOf(boards.season), used: { requests: this.use.requests, rows: this.use.rows } };
    };
    return this.within(at, 1, read, SPARE);
  }

  /** What only this server knows. It is made up the first time somebody needs it. */
  secret(): Uint8Array {
    const kept = this.shelf.get<Uint8Array>("secret");
    if (kept) return kept;
    const made = crypto.getRandomValues(new Uint8Array(32));
    this.put("secret", made);
    return made;
  }

  // ---------------------------------------------------------------- the tables

  private readonly scopesOf = (p: Player): string[] => (p.country ? [WORLD, p.country] : [WORLD]);

  /** The tables of the world or of a country as they stand this week: whatever is over has been taken off them. */
  private scope(name: string, now: number): Scope {
    const week = weekOf(dayOf(now));
    const season = seasonOf(week);
    const kept = this.scopes.get(name) ?? this.shelf.get<Scope>(`t:${name}`) ?? { week, season, boards: { week: EMPTY, season: EMPTY, cup: EMPTY } };
    if (kept.week >= week) {
      this.scopes.set(name, kept);
      return kept;
    }
    const over = kept.season !== season;
    // Who were the first of the world's is kept.
    if (over && name === WORLD && manyOf(kept.boards.season) > 0) this.put(`end:${kept.season}`, kept.boards.season);
    if (name === WORLD) this.clear(kept.week, week);
    const next: Scope = { week, season, boards: { week: EMPTY, season: over ? EMPTY : kept.boards.season, cup: EMPTY } };
    this.keep(name, next);
    return next;
  }

  private keep(name: string, scope: Scope): void {
    this.scopes.set(name, scope);
    this.put(`t:${name}`, scope);
  }

  private change(name: string, now: number, to: (boards: Scope["boards"]) => Scope["boards"]): void {
    const scope = this.scope(name, now);
    this.keep(name, { ...scope, boards: to(scope.boards) });
  }

  /** Puts somebody where they belong now. `was` is what they had there before. */
  private enter(name: string, now: number, id: string, p: Player, was: Points): void {
    const has = pointsOf(p);
    if (BOARDS.every((b) => has[b] === was[b])) return;
    const on = (board: BoardName, b: Board): Board => {
      const points = has[board];
      return points === null || points === was[board] ? b : enter(b, { id, turn: p.turn, points }, was[board]);
    };
    this.change(name, now, ({ week, season, cup }) => ({ week: on("week", week), season: on("season", season), cup: on("cup", cup) }));
  }

  private standing(p: Player, now: number): Standing {
    const has = pointsOf(p);
    const world = this.scope(WORLD, now).boards;
    const home = p.country ? this.scope(p.country, now).boards : null;
    const at = (b: BoardName): Standing[BoardName] => {
      const points = has[b];
      return points === null ? null : { world: place(world[b], points), home: home && place(home[b], points) };
    };
    return { week: at("week"), season: at("season"), cup: at("cup") };
  }

  private told(id: string, p: Player, now: number, lists: boolean): Told {
    const told: Told = { name: nameOf(id, p.turn), country: p.country, standing: this.standing(p, now), used: p.used };
    if (!lists) return told;
    const lines = (b: Board): Line[] => b.top.slice(0, LINES).map((r) => ({ place: placeOf(b, r.points), name: nameOf(r.id, r.turn), points: r.points, me: r.id === id }));
    const world = this.scope(WORLD, now).boards;
    const home = p.country ? this.scope(p.country, now).boards : null;
    const of = (b: BoardName): Lists[BoardName] => ({ world: lines(world[b]), home: home ? lines(home[b]) : [] });
    return { ...told, lists: { week: of("week"), season: of("season"), cup: of("cup") } };
  }

  // ---------------------------------------------------------------- the day's share

  /** Does what somebody asks for if the day has room for it, or has with a little `more`, and writes down what it has cost. */
  private within<T>(at: number, requests: number, act: (now: number, day: number) => T, more = NONE): T | "closed" {
    // Time does not go back here. Two requests from two machines may arrive the wrong way round, and a week that has been begun must not be taken for the last one.
    const now = (this.latest = Math.max(this.latest, at));
    const day = dayOf(now);
    if (this.use.day !== day) this.use = { day, ...NONE };
    if (this.use.requests >= this.share.requests + more.requests || this.use.rows >= this.share.rows + more.rows) return "closed";
    const before = this.use;
    try {
      return this.shelf.atOnce(() => {
        this.use = { ...before, requests: before.requests + requests };
        const said = act(now, day);
        this.count();
        this.shelf.put("use", this.use);
        return said;
      });
    } catch (err) {
      // Nothing of it is on the shelf, and nothing of it may be remembered.
      this.use = before;
      this.scopes.clear();
      throw err;
    }
  }

  private count(): void {
    this.use = { ...this.use, rows: this.use.rows + 1 };
  }

  private put(key: string, value: unknown): void {
    this.count();
    this.shelf.put(key, value);
  }

  private delete(key: string): void {
    this.count();
    this.shelf.delete(key);
  }

  /** A week is over. What was known of the matches of the cup before that goes: none of them can come in any more. */
  private clear(was: number, week: number): void {
    for (let w = was - 1; w <= Math.min(was, week - 2); w++) for (let i = 0; i < 256; i++) this.delete(heapOf(w, two(i)));
  }
}
