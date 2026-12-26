// The match server on Cloudflare: what is different there from a machine of our own. The hall may be stopped whenever
// nobody is connected and started again with nothing but what it put by. Each message has its price out of a day's
// allowance, and whatever comes in comes from the open internet.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HASH_EVERY, PROTOCOL, START_DELAY_MS } from "../../src/sim/match/online";
import { type Frame, FULL, Kind, parseServerMessage, type ServerMessage, writeAt, writeClientInput, writeHash } from "../../src/sim/match/wire";
import { voidLine } from "../../server/lobby";
import { CloudHall, type Line, type Store } from "../../server/cloud/hall";
import door, { type Env } from "../../server/cloud/worker";
import { framesOf } from "./table";

type Of<T extends ServerMessage["t"]> = Extract<ServerMessage, { t: T }>;

/** What the hall puts by, as Cloudflare keeps it: a copy, which outlives the hall. */
class Shelf implements Store {
  readonly kept = new Map<string, unknown>();
  puts = 0;
  get<T>(key: string): Promise<T | undefined> {
    return Promise.resolve(structuredClone(this.kept.get(key)) as T | undefined);
  }
  put(key: string, value: unknown): Promise<void> {
    this.puts++;
    this.kept.set(key, structuredClone(value));
    return Promise.resolve();
  }
}

/** A phone, on the other end of a WebSocket as Cloudflare hands one over. */
class Phone implements Line {
  binaryType = "blob";
  taken = false;
  /** Set when the hall has hung up: with which code, or 1000 when it gave none. */
  code = 0;
  /** Every send from now on fails, as on a line that has died under the hall. */
  dead = false;
  readonly texts: ServerMessage[] = [];
  readonly raw: Uint8Array[] = [];
  private readonly heard: ((e: { data: string | ArrayBuffer }) => void)[] = [];
  private readonly over: (() => void)[] = [];
  private readonly buffer = new Uint8Array(16);
  private readonly view = new DataView(this.buffer.buffer);

  accept(): void {
    // From then on what comes in is given to whoever listens: as bytes only if that was asked for before.
    expect(this.binaryType).toBe("arraybuffer");
    expect(this.heard.length).toBe(1);
    this.taken = true;
  }
  addEventListener(type: "message" | "close" | "error", f: never): void {
    (type === "message" ? this.heard : (this.over as unknown[])).push(f);
  }
  send(message: string | Uint8Array): void {
    if (this.dead || this.code !== 0) throw new TypeError("Can't call WebSocket send() after close().");
    if (typeof message === "string") {
      const m = parseServerMessage(message);
      expect(m, message).not.toBeNull();
      this.texts.push(m!);
    } else this.raw.push(message);
  }
  close(code = 1000): void {
    this.code ||= code;
  }

  say(message: object | string): void {
    const data = typeof message === "string" ? message : JSON.stringify(message);
    for (const f of this.heard) f({ data });
  }
  bytes(n: number): void {
    const data = this.buffer.slice(0, n).buffer;
    for (const f of this.heard) f({ data });
  }
  input(seq: number, tick: number, command: number): void {
    this.bytes(writeClientInput(this.view, seq, tick, command));
  }
  reached(tick: number): void {
    this.bytes(writeAt(this.view, tick));
  }
  hash(tick: number, hash: number): void {
    this.bytes(writeHash(this.view, tick, hash));
  }
  /** Its line has ended. */
  gone(): void {
    for (const f of this.over) f();
  }

  get frames(): Frame[] {
    return this.raw.flatMap(framesOf);
  }
  got<T extends ServerMessage["t"]>(t: T): Of<T>[] {
    return this.texts.filter((m): m is Of<T> => m.t === t);
  }
  last<T extends ServerMessage["t"]>(t: T): Of<T> {
    expect(this.got(t).length, t).toBeGreaterThan(0);
    return this.got(t).at(-1)!;
  }
}

const DAY_MS = 24 * 3600_000;
/** Some morning, in the middle of nowhere in particular. */
const MORNING = 20_800 * DAY_MS + 9 * 3600_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(MORNING);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** A hall that has just been started, with what is on the shelf. */
async function start(shelf: Store = new Shelf(), limits: ConstructorParameters<typeof CloudHall>[1] = {}): Promise<CloudHall> {
  const hall = new CloudHall(shelf, limits);
  await hall.wake();
  return hall;
}

let addresses = 0;
function join(hall: CloudHall, token?: string, code?: string): Phone {
  const phone = new Phone();
  hall.enter(phone, `10.0.0.${++addresses}`);
  phone.say({ t: "hello", v: PROTOCOL, ...(token === undefined ? {} : { token }), ...(code === undefined ? {} : { code }) });
  return phone;
}

/** Two guests put together, on a court that has opened. */
function match(hall: CloudHall): [Phone, Phone] {
  const two: [Phone, Phone] = [join(hall), join(hall)];
  for (const phone of two) phone.say({ t: "quick" });
  vi.advanceTimersByTime(START_DELAY_MS + 100);
  return two;
}

/** Time goes by, and these phones are awake. */
function wait(ms: number, phones: readonly Phone[] = []): void {
  for (let t = 0; t < ms; t += 2000) {
    vi.advanceTimersByTime(Math.min(2000, ms - t));
    for (const phone of phones) phone.say({ t: "ping", a: t });
  }
}

describe("a hall on Cloudflare", () => {
  it("lets a phone in, says who it is, and tells it the time", async () => {
    const hall = await start();
    const a = join(hall);
    expect(a.taken).toBe(true);
    expect(a.last("welcome").name).toMatch(/^Guest \d{4}$/);
    expect(a.last("welcome").token).toMatch(/^AA[A-Za-z0-9_-]{22}$/);
    a.say({ t: "ping", a: 3.5 });
    expect(a.last("pong")).toEqual({ t: "pong", a: 3.5, b: MORNING, n: 1 });
  });

  it("puts two in a match, passes on what they do, and calls the steps final by its own clock", async () => {
    const hall = await start();
    const [a, b] = match(hall);
    expect(a.last("start").seed).toBe(b.last("start").seed);
    a.input(1, 5, 7);
    const passed = (phone: Phone): Frame | undefined => phone.frames.find((f) => f.kind === Kind.ServerInput);
    expect(passed(b)).toMatchObject({ slot: 0, tick: 5, command: 7 });
    // Its own phone has shown it already, and is told with the next word it gets.
    vi.advanceTimersByTime(200);
    expect(passed(a)).toEqual(passed(b));
    // Nobody says a word for a second, and the clock runs on.
    const sealed = (): number => b.frames.filter((f) => f.kind === Kind.Seal).at(-1)?.tick ?? -1;
    const was = sealed();
    vi.advanceTimersByTime(1000);
    expect(sealed()).toBeGreaterThan(was + 100);
  });

  it("hands over bytes of its own each time, since they are sent only later and the relay writes over its buffer", async () => {
    const hall = await start();
    const [a, b] = match(hall);
    a.input(1, 5, 7);
    const first = b.raw.at(-1)!;
    const said = [...first];
    a.input(2, 9, 21);
    vi.advanceTimersByTime(500);
    expect([...first]).toEqual(said);
    expect(first.byteLength).toBe(first.buffer.byteLength);
  });

  it("hangs up on whoever sends something far too long, and on whoever floods it", async () => {
    const hall = await start();
    const [a, b, c] = [join(hall), join(hall), join(hall)];
    a.say("x".repeat(5000));
    expect(a.code).not.toBe(0);
    for (let i = 0; i < 100; i++) b.say({ t: "ping", a: i });
    expect(b.code).not.toBe(0);
    c.say({ t: "ping", a: 1 });
    expect(c.last("pong").n).toBe(1);
    expect(c.code).toBe(0);
  });

  it("lets a phone go that has not said a word for half a minute, as one has whose battery died", async () => {
    const hall = await start();
    const [a, b] = [join(hall), join(hall)];
    wait(40_000, [b]);
    expect(a.code).not.toBe(0);
    expect(b.code).toBe(0);
    expect(hall.online).toBe(1);
  });

  it("lets a phone go whose line fails as it is written to, and is not brought down by it", async () => {
    const hall = await start();
    const [a, b] = match(hall);
    a.dead = true;
    b.input(1, 5, 7);
    expect(hall.online).toBe(1);
    a.gone();
    // The match goes on for the other one, and the first may come back to it.
    const again = join(hall, a.last("welcome").token);
    expect(again.last("start").resume).toBe(true);
    expect(again.frames[0]?.kind).toBe(Kind.Record);
  });

  it("takes only so many from one address, and has room for the next when one goes", async () => {
    const hall = await start(new Shelf(), { each: 3 });
    const three = [1, 2, 3].map(() => new Phone());
    for (const phone of three) expect(hall.enter(phone, "10.1.1.1")).toBe(true);
    expect(hall.enter(new Phone(), "10.1.1.1")).toBe(false);
    expect(hall.enter(new Phone(), "10.1.1.2")).toBe(true);
    three[0]!.gone();
    expect(hall.enter(new Phone(), "10.1.1.1")).toBe(true);
  });

  it("takes all the addresses of the newer kind that one home has for one", async () => {
    const hall = await start(new Shelf(), { each: 3 });
    for (let i = 0; i < 3; i++) expect(hall.enter(new Phone(), `2001:db8:1:200:${i}::7`)).toBe(true);
    expect(hall.enter(new Phone(), "2001:db8:1:2ff:9:9:9:9")).toBe(false);
    expect(hall.enter(new Phone(), "2001:db8:1:300::7")).toBe(true);
  });

  it("writes down a match whose phones do not agree, and does so before they have gone, but not for ever", async () => {
    const said = vi.spyOn(console, "warn").mockImplementation(() => {});
    const hall = await start();
    const quarrel = (): void => {
      const [a, b] = match(hall);
      a.input(1, 5, 7);
      vi.advanceTimersByTime(1500);
      a.hash(HASH_EVERY, 1);
      b.hash(HASH_EVERY, 2);
      for (const phone of [a, b]) {
        expect(phone.got("void")).toHaveLength(1);
        phone.gone();
      }
    };
    quarrel();
    expect(said).toHaveBeenCalledTimes(1);
    expect(said.mock.calls[0]![0]).toMatch(/^Void match: seed \d+, five, record [A-Za-z0-9+/=]+$/);
    for (let i = 0; i < 70; i++) quarrel();
    expect(said.mock.calls.length).toBeLessThanOrEqual(50);
    // Nor does it write a book because somebody has stuffed one.
    expect(voidLine({ seed: 1, format: "five", record: new Uint8Array(500_000) }).length).toBeLessThan(200);
  });

  it("tells a phone in a way it can read that there is no room", async () => {
    const hall = await start(new Shelf(), { room: { phones: 1 } });
    join(hall);
    expect(join(hall).code).toBe(FULL);
  });

  it("keeps no clock running with nobody here, so that it may be stopped, but does while a match waits for its people", async () => {
    const hall = await start();
    expect(vi.getTimerCount()).toBe(0);
    const [a, b] = match(hall);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    a.gone();
    b.gone();
    vi.advanceTimersByTime(30_000);
    expect(join(hall, a.last("welcome").token).last("welcome").match).toBe(true);
    const c = join(hall, b.last("welcome").token);
    c.say({ t: "leave" });
    c.gone();
    // The first one is not heard from again either.
    vi.advanceTimersByTime(3 * 60_000);
    expect(hall.online).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("writes down a match whose phones disagreed, with what it takes to play it again and nothing of who they were", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const hall = await start();
    const [a, b] = match(hall);
    vi.advanceTimersByTime(2000);
    a.hash(HASH_EVERY, 1);
    b.hash(HASH_EVERY, 2);
    expect(a.last("void").why).toMatch(/did not agree/);
    vi.advanceTimersByTime(2500);
    expect(log).toHaveBeenCalledTimes(1);
    const line = String(log.mock.calls[0]?.[0]);
    expect(line).toContain(`seed ${a.last("start").seed}`);
    expect(line).not.toContain(a.last("welcome").token);
    expect(line).not.toMatch(/10\.0\.0\./);
  });
});

describe("a hall that Cloudflare stops and starts again", () => {
  it("still has the invitation whose sender is away in another app, sending the link", async () => {
    const shelf = new Shelf();
    const hall = await start(shelf);
    const a = join(hall);
    a.say({ t: "invite" });
    const { code } = a.last("invited");
    a.gone();
    // Nobody is left: the hall is gone from memory after a minute or two.
    vi.advanceTimersByTime(4 * 60_000);

    const next = await start(shelf);
    const friend = join(next, undefined, code);
    friend.say({ t: "join", code });
    expect(friend.last("held").by).toBe(a.last("welcome").name);
    join(next, a.last("welcome").token);
    expect(friend.got("start")).toHaveLength(1);
  });

  it("still has it when it is stopped with everybody connected, a moment after", async () => {
    const shelf = new Shelf();
    const hall = await start(shelf);
    const a = join(hall);
    a.say({ t: "invite" });
    vi.advanceTimersByTime(1500);
    const next = await start(shelf);
    const back = join(next, a.last("welcome").token);
    back.say({ t: "invite" });
    expect(back.last("invited").code).toBe(a.last("invited").code);
  });

  it("puts nothing by while nothing changes", async () => {
    const shelf = new Shelf();
    const hall = await start(shelf);
    const a = join(hall);
    a.say({ t: "invite" });
    wait(10_000, [a]);
    const { puts } = shelf;
    wait(60_000, [a]);
    expect(shelf.puts).toBe(puts);
  });

  it("is not kept from starting by something on the shelf that it cannot read", async () => {
    const shelf = new Shelf();
    shelf.kept.set("invitations", [{ code: 7 }, null, "x"]);
    shelf.kept.set("day", "yesterday");
    const hall = await start(shelf);
    expect(join(hall).last("welcome").match).toBe(false);
  });
});

describe("the day's allowance", () => {
  /** Uses up some of it: each connection counts for one, and twenty messages together for another. They are from all over the place, or from one. */
  const use = (hall: CloudHall, requests: number, from?: string): void => {
    for (let i = 0; i < requests; i++) {
      const phone = new Phone();
      hall.enter(phone, from ?? `10.9.${i >> 8}.${i & 255}`);
      phone.gone();
    }
  };

  it("counts each connection, and each twenty messages", async () => {
    const hall = await start();
    const a = join(hall);
    for (let i = 0; i < 20; i++) a.say({ t: "ping", a: i });
    expect(hall.used).toBeCloseTo(1 + 21 / 20, 5);
  });

  it("starts no more matches when it is nearly used up, and says so, while those that are on go on", async () => {
    const hall = await start(new Shelf(), { requests: 200 });
    const [a, b] = match(hall);
    const c = join(hall);
    use(hall, 200);
    c.say({ t: "quick" });
    expect(c.last("refused").why).toMatch(/today/);
    expect(c.code).toBe(0);
    a.input(1, 5, 7);
    expect(b.frames.some((f) => f.kind === Kind.ServerInput)).toBe(true);
  });

  it("is remembered when the hall is stopped, all but a little of it", async () => {
    const shelf = new Shelf();
    const hall = await start(shelf, { requests: 5000 });
    use(hall, 5000);
    const next = await start(shelf, { requests: 5000 });
    expect(next.used).toBeGreaterThan(4970);
    // And it does not write that down for every one of them.
    expect(shelf.puts).toBeLessThan(300);
  });

  it("begins again at midnight, for a hall that is up and for one that has slept", async () => {
    const shelf = new Shelf();
    const hall = await start(shelf, { requests: 2000 });
    const a = join(hall);
    use(hall, 2100);
    a.say({ t: "quick" });
    expect(a.got("queued")).toHaveLength(0);
    while (Date.now() < MORNING + 15 * 3600_000 + 30_000) {
      vi.setSystemTime(Date.now() + 19_000);
      a.say({ t: "ping", a: 1 });
      vi.advanceTimersByTime(1000);
    }
    a.say({ t: "quick" });
    expect(a.got("queued")).toHaveLength(1);
    expect(hall.used).toBeLessThan(5);

    vi.setSystemTime(MORNING);
    const slept = new Shelf();
    use(await start(slept, { requests: 5000 }), 5000);
    vi.setSystemTime(MORNING + DAY_MS);
    expect((await start(slept, { requests: 5000 })).used).toBe(0);
  });

  it("is not one network's to use up: the rest of the world has most of it left", async () => {
    const hall = await start(new Shelf(), { requests: 400 });
    use(hall, 1000, "10.9.9.9");
    expect(hall.used).toBeLessThan(0.35 * 400);
    const [a, b] = match(hall);
    expect(a.last("start").seed).toBe(b.last("start").seed);
  });

  it("lets a network that has had its share finish the matches it is in, start no more, and use no more than that", async () => {
    const hall = await start(new Shelf(), { requests: 400 });
    const from = "10.9.9.9";
    const [a, b, c] = [1, 2, 3].map(() => {
      const phone = new Phone();
      hall.enter(phone, from);
      phone.say({ t: "hello", v: PROTOCOL });
      return phone;
    }) as [Phone, Phone, Phone];
    for (const phone of [a, b]) phone.say({ t: "quick" });
    vi.advanceTimersByTime(START_DELAY_MS + 100);
    use(hall, 100, from);
    c.say({ t: "quick" });
    expect(c.last("refused").why).toMatch(/today/);
    a.input(1, 5, 7);
    expect(b.frames.some((f) => f.kind === Kind.ServerInput)).toBe(true);
    use(hall, 30, from);
    a.input(2, 9, 21);
    expect(a.code).not.toBe(0);
    expect(hall.enter(new Phone(), from)).toBe(false);
    // The next day is another matter.
    vi.setSystemTime(MORNING + DAY_MS);
    expect(hall.enter(new Phone(), from)).toBe(true);
  });

  it("can be read, with who is here, and says nothing about anybody", async () => {
    const hall = await start();
    const [a] = match(hall);
    expect(hall.report).toMatch(/2 online, 1 match\b/);
    expect(hall.report).toMatch(/Today: 1 match, \d+ of 70,000 requests/);
    expect(hall.report).not.toContain(a.last("welcome").name);
  });
});

describe("the door in front of it", () => {
  const HOME = "https://game.example";
  interface Call {
    name: string;
    where: unknown;
    path: string;
  }

  function guarded(more: { open?: boolean; broken?: boolean } = {}): { env: Env; calls: Call[]; keys: string[] } {
    const calls: Call[] = [];
    const keys: string[] = [];
    const env = {
      ORIGINS: `${HOME}, https://other.example`,
      REGION: "weur",
      HALLS: {
        idFromName: (name: string) => ({ name }),
        get: ({ name }: { name: string }, options: unknown) => ({
          fetch: (request: Request) => {
            if (more.broken) return Promise.reject(new Error("Exceeded allowed duration in Durable Objects free tier."));
            calls.push({ name, where: options, path: new URL(request.url).pathname });
            return Promise.resolve(new Response("the hall"));
          },
        }),
      },
      DOOR: {
        limit: ({ key }: { key: string }) => {
          keys.push(key);
          return Promise.resolve({ success: more.open !== false });
        },
      },
    };
    return { env: env as unknown as Env, calls, keys };
  }

  const ask = (path: string, headers: Record<string, string> = {}, method = "GET"): Request =>
    new Request(`https://match.example${path}`, { method, headers: { "CF-Connecting-IP": "192.0.2.7", ...headers } });
  const upgrade = (origin?: string): Request => ask("/", { Upgrade: "websocket", ...(origin === undefined ? {} : { Origin: origin }) });

  it("passes on a page of the game's own, to the one hall there is, in the part of the world it is told", async () => {
    const { env, calls, keys } = guarded();
    expect((await door.fetch(upgrade(HOME), env)).status).toBe(200);
    expect(calls).toEqual([{ name: "hall 0 weur", where: { locationHint: "weur" }, path: "/" }]);
    expect(keys).toEqual(["192.0.2.7"]);
    expect((await door.fetch(upgrade("https://other.example"), env)).status).toBe(200);
  });

  it("lets in no page from anywhere else, and nothing that does not say where it is from", async () => {
    const { env, calls } = guarded();
    for (const origin of ["https://elsewhere.example", "https://game.example.evil.example", "http://game.example", "null", undefined]) {
      expect((await door.fetch(upgrade(origin), env)).status, origin).toBe(403);
    }
    expect(calls).toEqual([]);
  });

  it("lets nobody in at all when it has not been told whose pages may come", async () => {
    const { env, calls } = guarded();
    for (const origins of ["", " , "]) expect((await door.fetch(upgrade(""), { ...env, ORIGINS: origins })).status).toBe(403);
    expect(calls).toEqual([]);
  });

  it("counts the knocks of one home together, whichever of its many addresses each is from", async () => {
    const { env, keys } = guarded();
    const from = (address: string): Request => ask("/", { Upgrade: "websocket", Origin: HOME, "CF-Connecting-IP": address });
    for (const address of ["2001:db8:1:200::7", "2001:db8:1:2ff:9:9:9:9"]) await door.fetch(from(address), env);
    expect(keys[1]).toBe(keys[0]);
  });

  it("turns away an address that knocks too often", async () => {
    const { env, calls } = guarded({ open: false });
    expect((await door.fetch(upgrade(HOME), env)).status).toBe(429);
    expect((await door.fetch(ask("/now"), env)).status).toBe(429);
    expect(calls).toEqual([]);
  });

  it("answers those who only look round by itself, without waking the hall", async () => {
    const { env, calls, keys } = guarded();
    const home = await door.fetch(ask("/"), env);
    expect(home.status).toBe(200);
    expect(await home.text()).toBe("BlockCourt match server\n");
    for (const path of ["/.env", "/wp-login.php", "/now/", "/index.html"]) expect((await door.fetch(ask(path), env)).status, path).toBe(404);
    expect((await door.fetch(ask("/", {}, "POST"), env)).status).toBe(404);
    expect([calls, keys]).toEqual([[], []]);
  });

  it("asks the hall how things are when somebody wants to know", async () => {
    const { env, calls } = guarded();
    expect(await (await door.fetch(ask("/now"), env)).text()).toBe("the hall");
    expect(calls).toHaveLength(1);
  });

  it("says that it is closed when the hall cannot be had, as when the day's allowance is gone, and not why", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { env } = guarded({ broken: true });
    const answer = await door.fetch(upgrade(HOME), env);
    expect(answer.status).toBe(503);
    expect(await answer.text()).not.toMatch(/Durable|allowed/);
    expect(log).toHaveBeenCalledTimes(1);
  });
});
