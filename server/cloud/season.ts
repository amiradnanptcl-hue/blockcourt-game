// The season's server on Cloudflare. It is a script of its own, apart from the hall where online matches are played: it can
// be put there anew without cutting a match, and a match that is being played again keeps nobody waiting who is playing one.
//
// Every request comes to the door first. A match goes from there to one of a few checkers, who play it again and hand on
// what it came to. Everything else goes straight to the one object that keeps the tables, and that one has the last word
// on a match as well: only it knows which starts it has handed out. What it is all told is in season.jsonc.
import { dayOf } from "../../src/sim/season/calendar";
import { type Answer, type Ask, MOST_LETTERS } from "../../src/sim/season/talk";
import { networkOf } from "../network";
import { check, type Checked } from "../season/checker";
import { heed, Office } from "../season/office";
import { reportPage } from "../season/report";
import { Tables } from "../season/tables";

/** The store of an object, which answers at once. */
interface Kept {
  get<T>(key: string): T | undefined;
  put(key: string, value: unknown): void;
  delete(key: string): boolean;
  list<T>(options: { prefix: string; startAfter?: string; limit?: number }): Iterable<[string, T]>;
}
interface Storage {
  readonly kv: Kept;
  transactionSync<T>(act: () => T): T;
  /** When the object wakes by itself. */
  getAlarm(): Promise<number | null>;
  setAlarm(at: number): Promise<void>;
}
interface Stub {
  fetch(request: Request): Promise<Response>;
}
interface Objects {
  idFromName(name: string): object;
  get(id: object, options: { locationHint: string }): Stub;
}

/** What Cloudflare gives the door to work with: see season.jsonc. */
export interface Env {
  TABLES: Objects;
  CHECKERS: Objects;
  /** Counts how often each network asks for something. */
  DOOR: { limit(options: { key: string }): Promise<{ success: boolean }> };
  /** The web addresses the game is served from, separated by commas. Only pages from those may ask. */
  ORIGINS: string;
  /** The part of the world the objects are made in, near the players. The tables stay where they were first made. */
  REGION: string;
}

/** So many may play matches again at the same time. Each takes a fifth of a second or so for one. */
const CHECKERS = 4;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const TEXT = { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" };
const say = (status: number, text: string): Response => new Response(`${text}\n`, { status, headers: TEXT });
/** An answer that a page of the game may read. */
const answer = (origin: string, text: string): Response =>
  new Response(text, { headers: { ...TEXT, "content-type": "application/json; charset=utf-8", "access-control-allow-origin": origin, vary: "Origin" } });

const tablesOf = ({ TABLES, REGION }: Env): Stub => TABLES.get(TABLES.idFromName("tables"), { locationHint: REGION });
const checkerOf = ({ CHECKERS: all, REGION }: Env): Stub => all.get(all.idFromName(`checker ${Math.floor(Math.random() * CHECKERS)}`), { locationHint: REGION });

/** What the door hands on to an object. It has been read with care, so an object can take it as it is. */
interface Passed {
  readonly ask: Ask;
  readonly country: string;
  /** What came of playing their match again. */
  readonly checked?: Checked | null;
}
const pass = (to: Stub, what: Passed): Promise<Response> => to.fetch(new Request("https://season/ask", { method: "POST", body: JSON.stringify(what) }));

const REPORT = /^\/report(\/[0-9a-f]{32})?$/;
/** The day on which the tables have said here that they are closed, and the day on which that went for everybody. Nobody has to be woken again for the rest of it. */
let closedOn = -1;
let shutOn = -1;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname, origin: here } = new URL(request.url);
    const asking = request.method === "POST" && pathname === "/";
    if (request.method === "GET" && pathname === "/") return say(200, "BlockCourt season");
    if (!asking && (request.method !== "GET" || !REPORT.test(pathname))) return say(404, "Not found");

    const origin = request.headers.get("Origin") ?? "";
    const word = (t: Answer["t"]): Response => answer(origin, JSON.stringify({ t }));
    let ask: Ask | null = null;
    if (asking) {
      const home = env.ORIGINS.split(",").map((o) => o.trim());
      if (origin === "" || !home.includes(origin)) return say(403, "Not from there");
      const length = Number(request.headers.get("Content-Length") ?? NaN);
      if (!(length <= MOST_LETTERS)) return say(413, "Too long");
      const text = await request.text();
      if (text.length > MOST_LETTERS) return say(413, "Too long");
      const heeded = heed(text);
      if (typeof heeded === "string") return word(heeded);
      ask = heeded;
    }
    // On a day that is full there is something left for whoever wants to be forgotten and for whoever looks after this.
    const spare = ask === null || ask.want === "forget";
    const today = dayOf(Date.now());
    if (shutOn === today || (closedOn === today && !spare)) return ask ? word("closed") : say(503, "Closed for today");
    if (!(await env.DOOR.limit({ key: networkOf(request.headers.get("CF-Connecting-IP") ?? "") })).success) return ask ? word("wait") : say(429, "Too many tries. Wait a minute");
    try {
      if (!ask) {
        const page = await tablesOf(env).fetch(new Request(`${here}${pathname}`));
        if (page.status === 503) shutOn = today;
        return page;
      }
      const country = (request as { cf?: { country?: string } }).cf?.country ?? "";
      const said = await (await pass(ask.match ? checkerOf(env) : tablesOf(env), { ask, country })).text();
      if (said === '{"t":"closed"}') {
        if (spare) shutOn = today;
        else closedOn = today;
      }
      return answer(origin, said);
    } catch (err) {
      console.error("The season cannot be had:", err);
      return ask ? word("wait") : say(503, "Closed for now");
    }
  },
};

/** The one that keeps the tables. */
export class SeasonTables {
  private readonly tables: Tables;
  private readonly office: Office;
  /** When the address of the report was last written down. */
  private told = -Infinity;

  private readonly storage: Storage;

  constructor({ storage }: { storage: Storage }) {
    this.storage = storage;
    const { kv } = storage;
    this.tables = new Tables({
      get: (key) => kv.get(key),
      put: (key, value) => kv.put(key, value),
      delete: (key) => void kv.delete(key),
      list: (prefix, after, most) => kv.list({ prefix, ...(after && { startAfter: after }), ...(most !== undefined && { limit: most }) }),
      atOnce: (act) => storage.transactionSync(act),
    });
    this.office = new Office(this.tables);
    const wake = async (): Promise<void> => {
      if ((await storage.getAlarm()) === null) await storage.setAlarm(Date.now() + DAY);
    };
    wake().catch((err: unknown) => console.error("It will not wake by itself:", err));
  }

  /** Once a day, whether anybody is there or not. */
  async alarm(): Promise<void> {
    await this.office.tidy(() => new Promise((go) => setTimeout(go, 0)));
    await this.storage.setAlarm(Date.now() + DAY);
  }

  async fetch(request: Request): Promise<Response> {
    const { pathname, origin } = new URL(request.url);
    const now = Date.now();
    if (pathname === "/ask") {
      const { ask, country, checked } = (await request.json()) as Passed;
      return new Response(JSON.stringify(await this.office.hear(ask, country, now, checked)));
    }
    const path = `/report/${await this.office.password()}`;
    if (pathname === path) {
      const report = this.tables.report(now);
      if (report === "closed") return say(503, "Closed for today");
      return new Response(reportPage(report, now), { headers: { ...TEXT, "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" } });
    }
    if (this.tables.missed(now) === "closed") return say(503, "Closed for today");
    if (pathname !== "/report") return say(404, "Not found");
    if (now - this.told > HOUR) {
      this.told = now;
      console.log(`Who comes back: ${origin}${path}`);
    }
    return say(200, "Its address has been written down in the server's own log");
  }
}

/** One of those who play matches again. */
export class SeasonChecker {
  constructor(
    _: unknown,
    private readonly env: Env,
  ) {}

  async fetch(request: Request): Promise<Response> {
    const { ask, country } = (await request.json()) as Passed;
    const { match } = ask;
    if (!match) return pass(tablesOf(this.env), { ask, country });
    const checked = await check(match, Date.now());
    // What the thumbs did is of no more use to anybody.
    return pass(tablesOf(this.env), { ask: { ...ask, match: { ...match, record: "" } }, country, checked });
  }
}
