// The season's server as Cloudflare runs it: a door, those who play matches again, and the one who keeps the tables.
// They are different machines, and each may be stopped whenever it has nothing to do.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as script from "../../server/cloud/season";
import worker, { type Env, SeasonChecker, SeasonTables } from "../../server/cloud/season";
import { SHARE, SPARE } from "../../server/season/tables";
import { idOf } from "../../server/season/tickets";
import { encodeRecord } from "../../src/sim/match/command";
import { ALL_OPEN } from "../../src/sim/match/rules";
import { dayOf, SEASON_ONE } from "../../src/sim/season/calendar";
import { begun } from "../../src/sim/season/season";
import type { Played } from "../../src/sim/season/played";
import { type Answer, type Ask, EDITION, type Known, lettersOf, MOST_LETTERS } from "../../src/sim/season/talk";
import { thumbsIn } from "../season/thumbs";

const HOME = "https://game.example";
const DAY = 86_400_000;
/** The door remembers for a day that the tables are closed. So each test has a day of its own. */
let now = SEASON_ONE + 5_000_000;
const ALONE: Played = { size: 1, step: 5, open: ALL_OPEN, court: "street" };

/** The store of one object, as Cloudflare keeps it. */
class Kept {
  readonly map = new Map<string, unknown>();
  get = <T>(key: string): T | undefined => structuredClone(this.map.get(key)) as T | undefined;
  put = (key: string, value: unknown): void => void this.map.set(key, structuredClone(value));
  delete = (key: string): boolean => this.map.delete(key);
  list = <T>({ prefix, startAfter = "", limit = Infinity }: { prefix: string; startAfter?: string; limit?: number }): Iterable<[string, T]> => [...this.map].filter(([key]) => key.startsWith(prefix) && key > startAfter).sort(([a], [b]) => (a < b ? -1 : 1)).slice(0, limit) as [string, T][];
}

let store: Kept;
/** When the tables wake by themselves, and how often that has been set. */
let alarm: number | null;
let sets: number;
let stuck: boolean;
let env: Env;
/** Which object was asked for what. */
let asked: string[];
let running: Map<string, { fetch(request: Request): Promise<Response> }>;
let open: boolean;
let broken: boolean;
beforeEach(() => {
  now += DAY;
  vi.useFakeTimers({ now, toFake: ["Date"] });
  store = new Kept();
  alarm = null;
  sets = 0;
  stuck = false;
  asked = [];
  running = new Map();
  open = true;
  broken = false;
  const setAlarm = (at: number): Promise<void> => {
    if (stuck) return Promise.reject(new Error("Not today"));
    alarm = at;
    sets++;
    return Promise.resolve();
  };
  const objects = (make: () => { fetch(request: Request): Promise<Response> }): Env["TABLES"] => ({
    idFromName: (name) => ({ name }),
    get: (id, { locationHint }) => {
      const { name } = id as { name: string };
      return {
        fetch: (request) => {
          if (broken) return Promise.reject(new Error("Exceeded allowed rows written in Durable Objects free tier."));
          asked.push(`${name} ${locationHint} ${new URL(request.url).pathname}`);
          if (!running.has(name)) running.set(name, make());
          return running.get(name)!.fetch(request);
        },
      };
    },
  });
  env = {
    ORIGINS: `${HOME}, https://other.example`,
    REGION: "weur",
    DOOR: { limit: () => Promise.resolve({ success: open }) },
    TABLES: objects(() => new SeasonTables({ storage: { kv: store, transactionSync: (act) => act(), getAlarm: () => Promise.resolve(alarm), setAlarm } })),
    CHECKERS: objects(() => new SeasonChecker({}, env)),
  };
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const request = (path = "/", body?: string, headers: Record<string, string> = {}, country = "PH"): Request => {
  const r = new Request(`https://season.example${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "CF-Connecting-IP": "192.0.2.7", ...(body === undefined ? {} : { Origin: HOME, "Content-Length": String(body.length) }), ...headers },
    ...(body === undefined ? {} : { body }),
  });
  return Object.assign(r, { cf: { country } });
};
/** So many requests have been made today already. */
const full = (requests: number): void => store.put("use", { day: Math.floor(now / DAY), requests, rows: 0 });
const words = (more: Partial<Ask> = {}): string => JSON.stringify({ edition: EDITION, key: "abcdefghijklmnopqrstu_", ...more });
const say = async (more: Partial<Ask> = {}): Promise<Answer> => (await (await worker.fetch(request("/", words(more)), env)).json()) as Answer;
/** A match that nobody played, on a ticket that nobody gave out. It is still work to find that out. */
const MADE_UP = { ticket: `1.77.1798300000000.${"0".repeat(32)}`, played: ALONE, record: "BwIAAA==" };

describe("the season on Cloudflare", () => {
  it("takes a phone from its first word to its place on the table", async () => {
    const hello = (await say()) as Known;
    expect(hello).toMatchObject({ t: "ok", country: "PH" });
    vi.setSystemTime(now + 10 * 60_000);
    const [ticket] = hello.tickets;
    const record = lettersOf(encodeRecord(thumbsIn(ALONE, ticket!.seed).record));
    const after = (await say({ match: { ticket: ticket!.text, played: ALONE, record } })) as Known;
    expect(after.standing.week?.home?.place).toBe(1);
    expect(asked[0]).toBe("tables weur /ask");
    // The match went to one of those who play it again, and what it came to went to the tables: two requests, and never more.
    expect(asked[1]).toMatch(/^checker \d weur \/ask$/);
    expect(asked.slice(2)).toEqual(["tables weur /ask"]);
    // Both have been stopped in between. Nothing is lost by that.
    running.clear();
    expect(((await say({ want: "lists" })) as Known).lists?.week.world).toEqual([{ place: 1, name: after.name, points: after.standing.week!.world.points, me: true }]);
  });

  it("spreads the matches over all who play them again", async () => {
    for (let i = 0; i < 60; i++) expect(await say({ match: MADE_UP })).toEqual({ t: "no" });
    expect(new Set(asked.filter((one) => one.startsWith("checker"))).size).toBe(4);
  });

  it("has nothing in its script that Cloudflare does not know what to do with: that would not even start", () => {
    for (const [name, what] of Object.entries(script)) expect(name === "default" ? typeof worker.fetch : typeof what, name).toBe("function");
  });

  it("wakes by itself once a day, to forget whoever has been gone for long", async () => {
    await say();
    await vi.waitFor(() => expect(alarm).toBe(now + DAY));
    const p = (day: number): object => ({ season: begun(day), earlier: 0, country: "PH", turn: 0, used: 1, until: 0 });
    store.put(`p:${"a".repeat(32)}`, p(dayOf(now) - 60));
    store.put(`p:${"b".repeat(32)}`, p(dayOf(now) - 10));
    vi.setSystemTime(now + DAY);
    // Cloudflare has taken it off the clock by the time it goes off.
    alarm = null;
    await (running.get("tables") as SeasonTables).alarm();
    expect([...store.map.keys()].filter((key) => key.startsWith("p:"))).toEqual([`p:${"b".repeat(32)}`]);
    expect(alarm).toBe(now + 2 * DAY);
    // Whoever wakes it in between does not put that off, and setting it anew would cost an entry each time.
    running.clear();
    await say();
    expect([alarm, sets]).toEqual([now + 2 * DAY, 2]);
  });

  it("goes on without that, if it cannot be set", async () => {
    stuck = true;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await say()).t).toBe("ok");
    await vi.waitFor(() => expect(log).toHaveBeenCalled());
  });

  it("forgets whoever wants that, whatever edition their page is", async () => {
    store.put(`p:${await idOf("abcdefghijklmnopqrstu_")}`, { season: begun(dayOf(now)), earlier: 0, country: "PH", turn: 0, used: 1, until: 0 });
    expect(await say({ want: "forget", edition: 0 })).toEqual({ t: "gone" });
    expect([...store.map.keys()].filter((key) => key.startsWith("p:"))).toEqual([]);
  });
});

describe("its door", () => {
  it("lets the game's own pages read what it says, and no other", async () => {
    const response = await worker.fetch(request("/", words()), env);
    expect(response.headers.get("access-control-allow-origin")).toBe(HOME);
    expect(response.headers.get("vary")).toBe("Origin");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    asked = [];
    for (const Origin of ["https://elsewhere.example", "https://game.example.evil.example", "http://game.example", "null", ""]) {
      const refused = await worker.fetch(request("/", words(), { Origin }), env);
      expect(refused.status, Origin).toBe(403);
      expect(refused.headers.get("access-control-allow-origin")).toBeNull();
    }
    expect(asked).toEqual([]);
  });

  it("wakes nobody for those who only look round, and leads nobody to what the objects say among themselves", async () => {
    expect((await worker.fetch(request("/"), env)).status).toBe(200);
    for (const path of ["/.env", "/match", "/ask", "/report/1", "/report/", "/index.html"]) expect((await worker.fetch(request(path), env)).status, path).toBe(404);
    for (const path of ["/ask", "/match", "/report", "/tables"]) expect((await worker.fetch(request(path, words()), env)).status, path).toBe(404);
    expect(asked).toEqual([]);
  });

  it("does not look anything up for whoever only guesses at the address of the report, nor closes the day to others for it", async () => {
    full(SHARE.requests);
    vi.spyOn(console, "log").mockImplementation(() => {});
    const looked = vi.spyOn(store, "list");
    for (let i = 0; i < 20; i++) expect((await worker.fetch(request(`/report/${i.toString(16).padStart(32, "0")}`), env)).status).toBe(404);
    expect((await worker.fetch(request("/report"), env)).status).toBe(200);
    expect(looked).not.toHaveBeenCalled();
    expect(store.get<{ requests: number }>("use")?.requests).toBe(SHARE.requests + 21);
    expect(await say({ want: "forget" })).toEqual({ t: "gone" });
  });

  it("wakes nobody for nonsense, nor for a page whose rules are not ours", async () => {
    for (const text of ["{}", "hello", '{"ask":{"want":"forget"},"checked":{}}']) expect(await (await worker.fetch(request("/", text), env)).json()).toEqual({ t: "no" });
    expect(await say({ edition: EDITION + 1 })).toEqual({ t: "old" });
    expect(await say({ edition: EDITION + 1, match: MADE_UP })).toEqual({ t: "old" });
    expect(asked).toEqual([]);
  });

  it("passes on nothing that somebody has added to what a phone says", async () => {
    // As if a match had been played again already.
    const finished = { level: 2, won: true, size: 5, court: "arena", cup: -1, score: [99, 0], counts: [0, 0] };
    const more = { checked: { ticks: 1, finished, week: null, mark: "1.0" }, country: "US" } as Partial<Ask>;
    expect(await say({ match: MADE_UP, ...more })).toEqual({ t: "no" });
    expect(await say(more)).toMatchObject({ t: "ok", country: "PH", standing: { week: null } });
  });

  it("does not listen to what is too long, or does not say how long it is", async () => {
    expect((await worker.fetch(request("/", "x".repeat(MOST_LETTERS + 1)), env)).status).toBe(413);
    const silent = request("/", words());
    silent.headers.delete("Content-Length");
    expect((await worker.fetch(silent, env)).status).toBe(413);
    // It says that it is short, and is not.
    expect((await worker.fetch(request("/", "x".repeat(MOST_LETTERS + 1), { "Content-Length": "10" }), env)).status).toBe(413);
    expect(asked).toEqual([]);
  });

  it("tells a phone to wait when its network asks too much, and when nobody can be had, and not why", async () => {
    open = false;
    expect(await say()).toEqual({ t: "wait" });
    expect(asked).toEqual([]);
    open = true;
    broken = true;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await say()).toEqual({ t: "wait" });
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("says that it is closed for the day without asking again, but for whoever wants to be forgotten", async () => {
    full(SHARE.requests);
    expect(await say()).toEqual({ t: "closed" });
    asked = [];
    expect(await say()).toEqual({ t: "closed" });
    expect(await say({ match: MADE_UP })).toEqual({ t: "closed" });
    expect(asked).toEqual([]);
    expect(await say({ want: "forget" })).toEqual({ t: "gone" });
    vi.setSystemTime(now + DAY - 5_000_000);
    expect((await say()).t).toBe("ok");
  });

  it("asks no more of the objects than the season's share of the day, whatever comes in: the hall lives on the rest", async () => {
    const LEFT = 60;
    full(SHARE.requests - LEFT);
    vi.spyOn(console, "log").mockImplementation(() => {});
    const hostile: (() => Promise<unknown>)[] = [
      () => say(), () => say({ want: "lists" }), () => say({ want: "name" }), () => say({ match: MADE_UP }), () => say({ edition: 0 }),
      () => worker.fetch(request("/", "{}"), env), () => worker.fetch(request("/report"), env), () => worker.fetch(request(`/report/${"0".repeat(32)}`), env),
    ];
    for (let i = 0; i < 400; i++) await hostile[i % hostile.length]!();
    // Whoever looks after this may still look, and whoever wants to be forgotten is: until what is put by for that is used up as well.
    expect(asked.length).toBeLessThan(LEFT + 150);
    full(SHARE.requests + SPARE.requests - LEFT);
    running.clear();
    asked = [];
    for (let i = 0; i < 400; i++) await (i % 2 ? say({ want: "forget" }) : hostile[i % hostile.length]!());
    expect(asked.length).toBeLessThanOrEqual(LEFT + 3);
    expect(await say({ want: "forget" })).toEqual({ t: "closed" });
    expect((await worker.fetch(request("/report"), env)).status).toBe(503);
  });

  it("believes nobody who says where they are", async () => {
    const lied = await worker.fetch(request("/", words(), { "X-Country": "US" }), env);
    expect(await lied.json()).toMatchObject({ country: "PH" });
  });
});

describe("the page that says who comes back", () => {
  it("has an address that is written where only the owner reads it", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const asking = await worker.fetch(request("/report"), env);
    expect(await asking.text()).not.toMatch(/[0-9a-f]{32}/);
    const [, path] = /https:\/\/season\.example(\/report\/[0-9a-f]{32})/.exec(String(log.mock.calls[0]?.[0])) ?? [];
    const page = await worker.fetch(request(path!), env);
    expect(page.status).toBe(200);
    expect(page.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(await page.text()).toContain("Who comes back");
    expect((await worker.fetch(request(`/report/${"0".repeat(32)}`), env)).status).toBe(404);
    // It is not written down again and again.
    await worker.fetch(request("/report"), env);
    expect(log).toHaveBeenCalledTimes(1);
  });
});
