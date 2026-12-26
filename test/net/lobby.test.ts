// The server around a match: who is online under which guest name, how two people are put
// together, how a phone that dropped gets back into its match, and how a result is agreed.
import { describe, expect, it } from "vitest";
import { NEUTRAL, packCommand } from "../../src/sim/match/command";
import { HASH_EVERY, PROTOCOL, START_DELAY_MS } from "../../src/sim/match/online";
import type { TeamId } from "../../src/sim/match/teams";
import { type Frame, FULL, hallOf, Kind, parseServerMessage, type ServerMessage, writeAt, writeClientInput, writeHash } from "../../src/sim/match/wire";
import { NOTHING, type Wear } from "../../src/sim/season/wear";
import { Lobby, type OpenInvitation, type Room } from "../../server/lobby";
import { framesOf } from "./table";

type Of<T extends ServerMessage["t"]> = Extract<ServerMessage, { t: T }>;

/** A lobby with every connection's post written down. */
class Hall {
  now = 1000;
  readonly texts = new Map<number, ServerMessage[]>();
  readonly frames = new Map<number, Frame[]>();
  readonly closed: number[] = [];
  /** What each was told of why, where it was. */
  readonly whys = new Map<number, number | undefined>();
  private conns = 0;
  private rolls = 7;
  readonly lobby: Lobby;

  /** `tokens` is how many have been given out before: no two halls give out the same. */
  constructor(room: Partial<Room> = {}, private tokens = 0) {
    this.lobby = new Lobby(
      {
        text: (conn, message) => this.texts.get(conn)!.push(this.read(message)),
        bytes: (conn, bytes) => void this.frames.get(conn)!.push(...framesOf(bytes)),
        close: (conn, code) => {
          this.closed.push(conn);
          this.whys.set(conn, code);
        },
      },
      {
        random: () => (this.rolls = (Math.imul(this.rolls, 1103515245) + 12345) >>> 0),
        token: () => `token${++this.tokens}`,
      },
      room,
    );
  }

  /** Everything the server says must be something a phone understands. */
  private read(message: string): ServerMessage {
    const m = parseServerMessage(message);
    expect(m, message).not.toBeNull();
    return m!;
  }

  /** Time passes in a full hall, with every phone in it still awake. */
  wait(ms: number, conns: readonly number[]): void {
    const end = this.now + ms;
    while (this.now < end) {
      this.now += 500;
      if (this.now % 2000 === 0) for (const conn of conns) this.say(conn, { t: "ping", a: this.now });
      this.lobby.tick(this.now);
    }
  }

  private readonly buffer = new Uint8Array(16);
  private readonly view = new DataView(this.buffer.buffer);

  /** A phone connects and says hello, with its page out of sight if `hid`, for the invitation with `code` if it has one, and with its team and what it has put on if it says so. */
  join(token?: string, hid = false, code?: string, club?: TeamId, wear?: Wear): number {
    const conn = ++this.conns;
    this.texts.set(conn, []);
    this.frames.set(conn, []);
    this.lobby.open(conn, this.now);
    this.say(conn, { t: "hello", v: PROTOCOL, ...(token === undefined ? {} : { token }), ...(hid ? { hid } : {}), ...(code === undefined ? {} : { code }), ...(club === undefined ? {} : { club }), ...(wear === undefined ? {} : { wear }) });
    return conn;
  }

  /** Whether this phone was let in, and is still here. */
  inside(conn: number): boolean {
    return this.got(conn, "welcome").length > 0 && !this.closed.includes(conn);
  }

  say(conn: number, message: object): void {
    this.lobby.text(conn, JSON.stringify(message), this.now);
  }

  got<T extends ServerMessage["t"]>(conn: number, t: T): Of<T>[] {
    return this.texts.get(conn)!.filter((m): m is Of<T> => m.t === t);
  }

  last<T extends ServerMessage["t"]>(conn: number, t: T): Of<T> {
    const all = this.got(conn, t);
    expect(all.length, `${t} to ${conn}`).toBeGreaterThan(0);
    return all.at(-1)!;
  }

  /** Two guests, put together by quick match. */
  pair(): [number, number] {
    const a = this.join();
    const b = this.join();
    this.say(a, { t: "quick" });
    this.say(b, { t: "quick" });
    return [a, b];
  }

  input(conn: number, seq: number, tick: number, command: number): void {
    this.lobby.bytes(conn, this.buffer.subarray(0, writeClientInput(this.view, seq, tick, command)), this.now);
  }

  reached(conn: number, tick: number): void {
    this.lobby.bytes(conn, this.buffer.subarray(0, writeAt(this.view, tick)), this.now);
  }

  hash(conn: number, tick: number, hash: number): void {
    this.lobby.bytes(conn, this.buffer.subarray(0, writeHash(this.view, tick, hash)), this.now);
  }

  /** Time passes, with both phones of a match saying how far they have got. */
  play(conns: readonly number[], ms: number): void {
    const t0 = conns.length > 0 ? this.last(conns[0]!, "start").t0 : 0;
    const end = this.now + ms;
    while (this.now < end) {
      this.now += 25;
      const tick = Math.floor((this.now - t0) * 0.12);
      if (tick > 0) for (const conn of conns) this.reached(conn, tick);
      this.lobby.tick(this.now);
    }
  }
}

describe("the team each of them plays with", () => {
  const quick = (h: Hall, conns: readonly number[]): void => conns.forEach((conn) => h.say(conn, { t: "quick" }));

  it("is told to both when their match starts, the same way round for the two", () => {
    const h = new Hall();
    const a = h.join();
    const b = h.join();
    h.say(a, { t: "club", club: "cobras", wear: NOTHING });
    h.say(b, { t: "club", club: "frost", wear: NOTHING });
    quick(h, [a, b]);
    const one = h.last(a, "start");
    const two = h.last(b, "start");
    expect(one.clubs).toEqual(two.clubs);
    expect([one.clubs[one.slot], two.clubs[two.slot]]).toEqual(["cobras", "frost"]);
  });

  it("comes with the first word of a phone, which may be let straight into a match", () => {
    const h = new Hall();
    const a = h.join();
    h.say(a, { t: "club", club: "voltage", wear: NOTHING });
    h.say(a, { t: "invite" });
    const { code } = h.last(a, "invited");
    const b = h.join(undefined, false, code, "ninjas");
    h.say(b, { t: "join", code });
    const start = h.last(b, "start");
    expect(start.clubs[start.slot]).toBe("ninjas");
    expect(start.clubs[1 - start.slot]).toBe("voltage");
  });

  it("may be the same for both, and is the first there is for a phone that has not said", () => {
    const h = new Hall();
    const [a] = h.pair();
    expect(h.last(a, "start").clubs).toEqual(["dragons", "dragons"]);
  });

  it("stays as it was in a match that is on, and is the new one in the next", () => {
    const h = new Hall();
    const a = h.join();
    const b = h.join();
    h.say(a, { t: "club", club: "rhinos", wear: NOTHING });
    quick(h, [a, b]);
    const before = h.last(a, "start");
    h.say(a, { t: "club", club: "riptide", wear: NOTHING });
    h.lobby.closed(a, h.now);
    const back = h.join(h.last(a, "welcome").token);
    expect(h.last(back, "start")).toMatchObject({ resume: true, clubs: before.clubs });
    h.say(back, { t: "leave" });
    h.say(b, { t: "leave" });
    quick(h, [back, b]);
    const after = h.last(back, "start");
    expect(after.resume).toBe(false);
    expect(after.clubs[after.slot]).toBe("riptide");
  });
});

describe("what each of them has put on of the season's looks", () => {
  const BLACK: Wear = { kit: "blackout", shoes: "cherry", joy: "salute" };
  const ICE: Wear = { kit: "", shoes: "ice", joy: "" };
  const quick = (h: Hall, conns: readonly number[]): void => conns.forEach((conn) => h.say(conn, { t: "quick" }));

  it("is told to the other one when their match starts, and is nothing for a phone that has not said", () => {
    const h = new Hall();
    const a = h.join(undefined, false, undefined, "cobras", BLACK);
    const b = h.join();
    quick(h, [a, b]);
    const start = h.last(b, "start");
    expect(start.wears).toEqual(h.last(a, "start").wears);
    expect(start.wears[1 - start.slot]).toEqual(BLACK);
    expect(start.wears[start.slot]).toEqual(NOTHING);
  });

  it("stays as it was in a match that is on, and is the new one in the next", () => {
    const h = new Hall();
    const a = h.join();
    const b = h.join();
    h.say(a, { t: "club", club: "rhinos", wear: BLACK });
    quick(h, [a, b]);
    const before = h.last(a, "start");
    h.say(a, { t: "club", club: "rhinos", wear: ICE });
    h.lobby.closed(b, h.now);
    const back = h.join(h.last(b, "welcome").token);
    expect(h.last(back, "start")).toMatchObject({ resume: true, wears: before.wears });
    h.say(a, { t: "leave" });
    h.say(back, { t: "leave" });
    quick(h, [a, back]);
    const after = h.last(back, "start");
    expect(after.resume).toBe(false);
    expect(after.wears[1 - after.slot]).toEqual(ICE);
  });
});

describe("arriving", () => {
  it("gives a guest name, said to be a guest, and a token to come back with", () => {
    const h = new Hall();
    const a = h.join();
    const welcome = h.last(a, "welcome");
    expect(welcome.name).toMatch(/^Guest \d{4}$/);
    expect(welcome.token).toBe("AAtoken1");
    const b = h.join();
    expect(h.last(b, "welcome").name).not.toBe(welcome.name);
    expect(h.last(b, "welcome").id).not.toBe(welcome.id);
  });

  it("knows a guest who comes back with their token", () => {
    const h = new Hall();
    const a = h.join();
    const first = h.last(a, "welcome");
    h.lobby.closed(a, h.now);
    const again = h.join(first.token);
    expect(h.last(again, "welcome")).toEqual(first);
    expect(first.match).toBe(false);
  });

  it("turns away a phone that speaks another version", () => {
    const h = new Hall();
    const conn = 99;
    h.texts.set(conn, []);
    h.frames.set(conn, []);
    h.lobby.open(conn, h.now);
    h.say(conn, { t: "hello", v: PROTOCOL + 1 });
    expect(h.last(conn, "refused").why).toMatch(/update/i);
    expect(h.closed).toContain(conn);
  });

  it("hears nothing from a phone that has not said hello", () => {
    const h = new Hall();
    const conn = 5;
    h.texts.set(conn, []);
    h.frames.set(conn, []);
    h.lobby.open(conn, h.now);
    h.say(conn, { t: "quick" });
    h.say(conn, { t: "invite" });
    expect(h.texts.get(conn)).toEqual([]);
  });

  it("tells whoever has the online screen open who else is here, and who is in a match", () => {
    const h = new Hall();
    const a = h.join();
    const b = h.join();
    const c = h.join();
    h.say(c, { t: "watch", on: true });
    h.say(a, { t: "quick" });
    h.say(b, { t: "quick" });
    h.say(c, { t: "ping", a: 1 });
    const seen = h.last(c, "lobby").online;
    expect(seen.map((g) => g.name).sort()).toEqual([h.last(a, "welcome").name, h.last(b, "welcome").name].sort());
    expect(seen.filter((g) => g.busy).map((g) => g.id).sort()).toEqual([h.last(a, "welcome").id, h.last(b, "welcome").id].sort());
  });
});

describe("a great many people", () => {
  /** So many phones, all awake. */
  const crowd = (h: Hall, n: number): number[] => Array.from({ length: n }, () => h.join());

  it("are counted for everyone, and named only to those with the online screen open", () => {
    const h = new Hall();
    const all = crowd(h, 300);
    h.say(all[7]!, { t: "watch", on: true });
    h.wait(6000, all);
    for (const conn of all) expect(h.last(conn, "pong").n).toBe(300);
    expect(all.filter((conn) => h.got(conn, "lobby").length > 0)).toEqual([all[7]]);
  });

  it("are each shown some of the others, and all as often, so that not everybody asks the same few", () => {
    const h = new Hall();
    const all = crowd(h, 300);
    for (const conn of all) h.say(conn, { t: "watch", on: true });
    const seen = new Map<string, number>();
    for (const conn of all) {
      const names = h.last(conn, "lobby").online.map((g) => g.name);
      expect(names).toHaveLength(40);
      expect(names).not.toContain(h.last(conn, "welcome").name);
      for (const name of names) seen.set(name, (seen.get(name) ?? 0) + 1);
    }
    expect(seen.size).toBe(300);
    expect(new Set(seen.values())).toEqual(new Set([40]));
  });

  it("are all shown when they are few", () => {
    const h = new Hall();
    const all = crowd(h, 6);
    for (const conn of all) {
      h.say(conn, { t: "watch", on: true });
      expect(h.last(conn, "lobby").online).toHaveLength(5);
    }
  });

  it("are shown with those who are free first", () => {
    const h = new Hall();
    const all = crowd(h, 90);
    // Those who come next after the last of them are in matches.
    for (const conn of all.slice(0, 60)) h.say(conn, { t: "quick" });
    h.say(all[89]!, { t: "watch", on: true });
    const busy = h.last(all[89]!, "lobby").online.map((g) => g.busy);
    expect(busy).toEqual([...Array(29).fill(false), ...Array(11).fill(true)]);
  });

  it("are not shown while their page is out of sight, and are again when it is back", () => {
    const h = new Hall();
    const all = crowd(h, 30);
    const [late] = crowd(h, 1);
    const names = (): string[] => {
      h.say(late!, { t: "ping", a: 1 });
      return h.last(late!, "lobby").online.map((g) => g.name).sort();
    };
    const named = (conns: readonly number[]): string[] => conns.map((conn) => h.last(conn, "welcome").name).sort();
    h.say(late!, { t: "watch", on: true });
    expect(names()).toEqual(named(all));
    // Those in the middle, at the start and at the end go to another app, and one is cut off.
    const away = [0, 7, 8, 15, 28, 29].map((i) => all[i]!);
    for (const conn of away) h.say(conn, { t: "ping", a: 1, hid: true });
    h.lobby.closed(all[20]!, h.now);
    expect(names()).toEqual(named(all.filter((conn) => !away.includes(conn) && conn !== all[20])));
    for (const conn of away) h.say(conn, { t: "ping", a: 1 });
    expect(names()).toEqual(named(all.filter((conn) => conn !== all[20])));
    expect(h.last(late!, "pong").n).toBe(30);
  });

  it("are never all spoken to at once: a phone is told what has changed when it asks the time", () => {
    const h = new Hall();
    const all = crowd(h, 200);
    for (const conn of all) h.say(conn, { t: "watch", on: true });
    const said = (): number => all.reduce((n, conn) => n + h.texts.get(conn)!.length, 0);
    const before = said();
    // Others come, one by one, and time passes.
    for (let i = 0; i < 8; i++) {
      h.join();
      h.wait(500, []);
    }
    expect(said()).toBe(before);
    // Nobody it was shown has gone since, so it is told the time and the count, and no names.
    const heard = h.texts.get(all[0]!)!.length;
    h.say(all[0]!, { t: "ping", a: 1 });
    expect(h.texts.get(all[0]!)!.slice(heard).map((m) => m.t)).toEqual(["pong"]);
  });

  it("stop being told once their screen is closed", () => {
    const h = new Hall();
    const all = crowd(h, 5);
    h.say(all[0]!, { t: "watch", on: true });
    h.wait(4000, all);
    h.say(all[0]!, { t: "watch", on: false });
    const before = h.got(all[0]!, "lobby").length;
    all.push(h.join());
    h.wait(6000, all);
    expect(h.got(all[0]!, "lobby").length).toBe(before);
    expect(h.last(all[0]!, "pong").n).toBe(6);
  });

  it("each have a name of their own", () => {
    const h = new Hall();
    const names = crowd(h, 1500).map((conn) => h.last(conn, "welcome").name);
    expect(new Set(names).size).toBe(1500);
  });
});

describe("a hall among others", () => {
  it("begins its codes and tokens with letters of its own, so that a phone knows where to take them", () => {
    const h = new Hall({ hall: 37 });
    const a = h.join();
    h.say(a, { t: "invite" });
    expect(hallOf(h.last(a, "welcome").token)).toBe(37);
    expect(hallOf(h.last(a, "invited").code)).toBe(37);
  });

  it("sends a newcomer on when it is full, and has room again when somebody goes", () => {
    const h = new Hall({ phones: 2 });
    const [a, b, c] = [h.join(), h.join(), h.join()];
    expect([a, b, c].map((conn) => h.inside(conn))).toEqual([true, true, false]);
    expect(h.whys.get(c)).toBe(FULL);
    h.lobby.closed(a, h.now);
    expect(h.inside(h.join())).toBe(true);
    expect(h.inside(h.join())).toBe(false);
  });

  it("lets in those it knows and those who come for an invitation that is open here, however full it is", () => {
    const h = new Hall({ phones: 2 });
    const a = h.join();
    const b = h.join();
    h.say(a, { t: "invite" });
    const { code } = h.last(a, "invited");
    const { token } = h.last(b, "welcome");
    h.lobby.closed(b, h.now);
    const c = h.join();
    expect(h.inside(c)).toBe(true);
    // Its place has gone to somebody else, but it was here before.
    expect(h.inside(h.join(token))).toBe(true);
    expect(h.inside(h.join(undefined, false, "AAZZZZZ"))).toBe(false);
    const friend = h.join(undefined, false, code);
    expect(h.inside(friend)).toBe(true);
    h.say(friend, { t: "join", code });
    expect(h.got(friend, "start")).toHaveLength(1);
  });

  it("sends on whoever wants a match with anyone once it has as many as it can carry, and is done with them", () => {
    const h = new Hall({ matches: 1 });
    h.pair();
    const c = h.join();
    const { token, name } = h.last(c, "welcome");
    h.say(c, { t: "quick" });
    expect(h.closed).toContain(c);
    expect(h.whys.get(c)).toBe(FULL);
    // It has been sent away on purpose. Should it come here again it is somebody new, and its name is free.
    expect(h.last(h.join(token), "welcome").name).not.toBe(name);
  });

  it("still starts a match between two who have found each other, though not without end", () => {
    const h = new Hall({ matches: 10 });
    for (let i = 0; i < 10; i++) h.pair();
    const invited = (): [number, number] => {
      const a = h.join();
      const b = h.join();
      h.say(a, { t: "ask", id: h.last(b, "welcome").id });
      if (h.got(b, "asked").length > 0) h.say(b, { t: "join", code: h.last(b, "asked").code });
      return [a, b];
    };
    const [a, b] = invited();
    expect(h.got(a, "start")).toHaveLength(1);
    expect(h.got(b, "start")).toHaveLength(1);
    let turned = 0;
    for (let i = 0; i < 5; i++) turned += h.got(invited()[0], "refused").length;
    expect(turned).toBeGreaterThan(0);
    expect(h.lobby.matches).toBeLessThanOrEqual(12);
  });

  it("forgets those who have been gone longest sooner than it turns anybody away", () => {
    const h = new Hall({ phones: 50 });
    const tokens: string[] = [];
    // Many thousands look in for a moment within a few minutes. There are ten thousand names for guests.
    for (let i = 0; i < 9000; i++) {
      const conn = h.join();
      expect(h.inside(conn)).toBe(true);
      tokens.push(h.last(conn, "welcome").token);
      h.lobby.closed(conn, h.now);
      h.now += 20;
    }
    const known = (token: string): boolean => h.last(h.join(token), "welcome").token === token;
    expect(known(tokens.at(-1)!)).toBe(true);
    expect(known(tokens[0]!)).toBe(false);
  });
});

describe("getting a match", () => {
  it("puts two people who ask for a quick match together, on the same seed, one in each slot", () => {
    const h = new Hall();
    const a = h.join();
    const b = h.join();
    h.say(a, { t: "quick" });
    expect(h.got(a, "queued")).toHaveLength(1);
    expect(h.got(a, "start")).toHaveLength(0);
    h.say(b, { t: "quick" });
    const sa = h.last(a, "start");
    const sb = h.last(b, "start");
    expect(sa.seed).toBe(sb.seed);
    expect(sa.seed).toBeGreaterThan(0);
    expect([sa.slot, sb.slot]).toEqual([0, 1]);
    expect(sa.names).toEqual([h.last(a, "welcome").name, h.last(b, "welcome").name]);
    expect(sb.names).toEqual(sa.names);
    expect(sa.format).toBe("five");
    expect(sa.t0).toBe(h.now + START_DELAY_MS);
    expect(sb.t0).toBe(sa.t0);
    expect(sa.resume).toBe(false);
  });

  it("does not match a person with themselves, or with someone who has gone", () => {
    const h = new Hall();
    const a = h.join();
    h.say(a, { t: "quick" });
    h.say(a, { t: "quick" });
    expect(h.got(a, "start")).toHaveLength(0);
    h.lobby.closed(a, h.now);
    const b = h.join();
    h.say(b, { t: "quick" });
    expect(h.got(b, "start")).toHaveLength(0);
    expect(h.got(b, "queued")).toHaveLength(1);
  });

  it("stops waiting when asked to", () => {
    const h = new Hall();
    const a = h.join();
    const b = h.join();
    h.say(a, { t: "quick" });
    h.say(a, { t: "cancel" });
    h.say(b, { t: "quick" });
    expect(h.got(b, "start")).toHaveLength(0);
  });

  it("starts a match for whoever joins with an invitation's code", () => {
    const h = new Hall();
    const a = h.join();
    const b = h.join();
    h.say(a, { t: "invite" });
    const code = h.last(a, "invited").code;
    expect(code).toMatch(/^AA[A-HJ-NP-Z2-9]{5}$/);
    h.say(b, { t: "join", code });
    expect(h.last(a, "start").slot).toBe(0);
    expect(h.last(b, "start").slot).toBe(1);
    // A code is good for one match.
    const c = h.join();
    h.say(c, { t: "join", code });
    expect(h.last(c, "refused").why).toMatch(/invitation/i);
  });

  it("refuses a code that is unknown, or one's own", () => {
    const h = new Hall();
    const a = h.join();
    h.say(a, { t: "join", code: "ZZZZZ" });
    expect(h.got(a, "refused")).toHaveLength(1);
    h.say(a, { t: "invite" });
    h.say(a, { t: "join", code: h.last(a, "invited").code });
    expect(h.got(a, "refused")).toHaveLength(2);
    expect(h.got(a, "start")).toHaveLength(0);
  });

  it("passes an invitation to a guest who is online, by name", () => {
    const h = new Hall();
    const a = h.join();
    const b = h.join();
    h.say(a, { t: "ask", id: h.last(b, "welcome").id });
    const asked = h.last(b, "asked");
    expect(asked.from).toBe(h.last(a, "welcome").name);
    h.say(b, { t: "join", code: asked.code });
    expect(h.last(a, "start").slot).toBe(0);
    expect(h.last(b, "start").slot).toBe(1);
  });

  it("tells the person who asked when the other says no, and stops their waiting", () => {
    const h = new Hall();
    const a = h.join();
    const b = h.join();
    h.say(a, { t: "ask", id: h.last(b, "welcome").id });
    const asked = h.last(b, "asked");
    h.say(b, { t: "decline", code: asked.code });
    expect(h.last(a, "refused").why).toBe(`${h.last(b, "welcome").name} cannot play just now`);
    // The invitation is closed with it.
    h.say(b, { t: "join", code: asked.code });
    expect(h.got(a, "start")).toHaveLength(0);
    expect(h.got(b, "refused")).toHaveLength(1);
  });

  it("takes no for an answer only from the person who was asked", () => {
    const h = new Hall();
    const a = h.join();
    const b = h.join();
    const c = h.join();
    h.say(a, { t: "ask", id: h.last(b, "welcome").id });
    const code = h.last(b, "asked").code;
    h.say(c, { t: "decline", code });
    expect(h.got(a, "refused")).toHaveLength(0);
    // An open invitation, sent round as a link, is nobody's to turn down.
    h.say(c, { t: "invite" });
    h.say(b, { t: "decline", code: h.last(c, "invited").code });
    expect(h.got(c, "refused")).toHaveLength(0);
    h.say(b, { t: "join", code });
    expect(h.last(a, "start").slot).toBe(0);
  });

  it("does not put a person with a phone that has gone quiet, and puts them together when it wakes", () => {
    const h = new Hall();
    const a = h.join();
    h.say(a, { t: "quick" });
    // Its screen goes dark. One that is on asks the time every two seconds.
    h.now += 8000;
    const b = h.join();
    h.say(b, { t: "quick" });
    h.lobby.tick(h.now);
    expect(h.got(b, "queued")).toHaveLength(1);
    expect(h.got(b, "start")).toHaveLength(0);
    h.now += 1000;
    h.say(a, { t: "ping", a: 1 });
    h.lobby.tick(h.now);
    expect(h.last(a, "start").slot).toBe(0);
    expect(h.last(b, "start").slot).toBe(1);
  });

  it("still counts somebody who is only playing the computer, whose phone speaks every ten seconds, and lets them be asked", () => {
    const h = new Hall();
    const a = h.join();
    const b = h.join();
    for (let second = 1; second <= 69; second++) {
      h.now += 1000;
      if (second % 10 === 0) for (const conn of [a, b]) h.say(conn, { t: "ping", a: 1 });
      h.lobby.tick(h.now);
    }
    expect(h.got(a, "pong").map((m) => m.n)).toEqual([2, 2, 2, 2, 2, 2]);
    h.say(a, { t: "ask", id: h.last(b, "welcome").id });
    expect(h.last(b, "asked").from).toBe(h.last(a, "welcome").name);
  });

  it("lets two who are looking play while a third sleeps", () => {
    const h = new Hall();
    const a = h.join();
    h.say(a, { t: "quick" });
    h.say(a, { t: "ping", a: 1, hid: true });
    const b = h.join();
    const c = h.join();
    h.say(b, { t: "quick" });
    h.say(c, { t: "quick" });
    expect(h.got(a, "start")).toHaveLength(0);
    expect(h.last(b, "start").names).toEqual([h.last(b, "welcome").name, h.last(c, "welcome").name]);
    expect(h.last(c, "start").slot).toBe(1);
  });

  it("lists nobody whose page is out of sight, until it is back", () => {
    const h = new Hall();
    const a = h.join();
    const b = h.join();
    const seen = (): string[] => h.last(b, "lobby").online.map((g) => g.name);
    h.say(b, { t: "watch", on: true });
    const second = (hid: boolean): void => {
      h.now += 1100;
      h.say(a, hid ? { t: "ping", a: 1, hid: true } : { t: "ping", a: 1 });
      h.say(b, { t: "ping", a: 1 });
      h.lobby.tick(h.now);
    };
    second(false);
    expect(seen()).toContain(h.last(a, "welcome").name);
    second(true);
    expect(seen()).toEqual([]);
    // And it cannot be asked by somebody whose list is a moment old.
    h.say(b, { t: "ask", id: h.last(a, "welcome").id });
    expect(h.got(a, "asked")).toHaveLength(0);
    expect(h.got(b, "refused")).toHaveLength(1);
    second(false);
    expect(seen()).toContain(h.last(a, "welcome").name);
  });

  it("keeps an invitation open when the phone that made it is cut off, as it is when its person goes to send the link", () => {
    const h = new Hall();
    const a = h.join();
    const b = h.join();
    h.say(a, { t: "invite" });
    const { code } = h.last(a, "invited");
    h.lobby.closed(a, h.now);
    h.now += 60_000;
    h.say(b, { t: "join", code });
    // The friend is told who the match is waiting for.
    expect(h.got(b, "refused")).toHaveLength(0);
    expect(h.last(b, "held").by).toBe(h.last(a, "welcome").name);
    h.now += 3000;
    h.say(b, { t: "ping", a: 1 });
    const again = h.join(h.last(a, "welcome").token);
    expect(h.last(again, "start").slot).toBe(0);
    expect(h.last(b, "start").slot).toBe(1);
    expect(h.last(b, "start").resume).toBe(false);
  });

  it("starts a match by a link when both people are looking, and not before", () => {
    const h = new Hall();
    const a = h.join();
    const b = h.join();
    h.say(a, { t: "invite" });
    h.say(a, { t: "ping", a: 1, hid: true });
    h.say(b, { t: "join", code: h.last(a, "invited").code });
    expect(h.got(b, "start")).toHaveLength(0);
    // Now the friend puts their phone down, and it is the first one that looks.
    h.say(b, { t: "ping", a: 2, hid: true });
    h.say(a, { t: "ping", a: 3 });
    expect(h.got(a, "start")).toHaveLength(0);
    h.say(b, { t: "ping", a: 4 });
    expect(h.got(a, "start")).toHaveLength(1);
    expect(h.got(b, "start")).toHaveLength(1);
  });

  it("does not take a phone whose line comes back while its page is out of sight for one that is looking", () => {
    const h = new Hall();
    const a = h.join();
    const b = h.join();
    h.say(a, { t: "invite" });
    h.lobby.closed(a, h.now);
    h.say(b, { t: "join", code: h.last(a, "invited").code });
    const again = h.join(h.last(a, "welcome").token, true);
    expect(h.got(again, "start")).toHaveLength(0);
    h.say(again, { t: "ping", a: 1 });
    expect(h.got(again, "start")).toHaveLength(1);
    expect(h.got(b, "start")).toHaveLength(1);
  });

  it("waits for a friend whose game is still loading, and tells the person who sent the link that they are on their way", () => {
    const h = new Hall();
    const a = h.join();
    h.say(a, { t: "invite" });
    const { code } = h.last(a, "invited");
    // The page behind the link has found the server, and its loading screen is still up.
    const b = h.join(undefined, true, code);
    h.say(b, { t: "join", code });
    expect(h.got(a, "start")).toHaveLength(0);
    expect(h.last(a, "held").by).toBe(h.last(b, "welcome").name);
    // Nobody keeps the friend waiting.
    expect(h.got(b, "held")).toHaveLength(0);
    h.say(b, { t: "ping", a: 1 });
    expect(h.last(a, "start").slot).toBe(0);
    expect(h.last(b, "start").slot).toBe(1);
  });

  it("says that a friend is on their way to somebody who comes back from sending the link, by another line too", () => {
    const h = new Hall();
    const a = h.join();
    h.say(a, { t: "invite" });
    const { code } = h.last(a, "invited");
    h.say(a, { t: "ping", a: 1, hid: true });
    const b = h.join(undefined, true, code);
    h.say(b, { t: "join", code });
    expect(h.got(a, "held")).toHaveLength(0);
    h.say(a, { t: "ping", a: 2 });
    const { name } = h.last(b, "welcome");
    expect(h.last(a, "held").by).toBe(name);
    // Its line drops, and what it was waiting for it asks for again.
    h.lobby.closed(a, h.now);
    const again = h.join(h.last(a, "welcome").token);
    h.say(again, { t: "invite" });
    expect(h.texts.get(again)!.at(-1)).toEqual({ t: "held", by: name });
    h.say(b, { t: "ping", a: 1 });
    expect(h.got(again, "start")).toHaveLength(1);
  });

  it("tells a friend who is ready that it is the sender who is not, though that was the other way about when they came", () => {
    const h = new Hall();
    const a = h.join();
    h.say(a, { t: "invite" });
    const { code } = h.last(a, "invited");
    const b = h.join(undefined, true, code);
    h.say(b, { t: "join", code });
    h.say(a, { t: "ping", a: 1, hid: true });
    expect(h.got(b, "held")).toHaveLength(0);
    h.say(b, { t: "ping", a: 1 });
    expect(h.last(b, "held").by).toBe(h.last(a, "welcome").name);
    h.say(a, { t: "ping", a: 2 });
    expect(h.got(b, "start")).toHaveLength(1);
  });

  it("tells the sender when a friend who was on their way will not come, and the link is as good as before", () => {
    const h = new Hall();
    const a = h.join();
    h.say(a, { t: "invite" });
    const { code } = h.last(a, "invited");
    const b = h.join(undefined, true, code);
    h.say(b, { t: "join", code });
    // The page is closed before it has loaded.
    h.lobby.closed(b, h.now);
    expect(h.texts.get(a)!.at(-1)).toEqual({ t: "invited", code });
    const c = h.join(undefined, false, code);
    h.say(c, { t: "join", code });
    expect(h.last(c, "start").slot).toBe(1);
  });

  it("plays whoever of those with the link is there first, and tells the others that they are too late", () => {
    const h = new Hall();
    const a = h.join();
    h.say(a, { t: "invite" });
    const { code } = h.last(a, "invited");
    // A page opened inside the app that brought the link, and the same friend's browser, to which they changed at once.
    const inApp = h.join(undefined, true, code);
    h.say(inApp, { t: "join", code });
    const browser = h.join(undefined, true, code);
    h.say(browser, { t: "join", code });
    expect(h.got(browser, "refused")).toHaveLength(0);
    h.say(browser, { t: "ping", a: 1 });
    expect(h.last(browser, "start").slot).toBe(1);
    expect(h.last(inApp, "refused").why).toMatch(/invitation/i);
    // The one that was too late is not brought into anything by being looked at.
    h.say(inApp, { t: "ping", a: 1 });
    expect(h.got(inApp, "start")).toHaveLength(0);
  });

  it("goes by who took the invitation up first while its sender is away, and passes over a friend who stops waiting", () => {
    const h = new Hall();
    const [a, b, c, d] = [h.join(), h.join(), h.join(), h.join()];
    h.say(a, { t: "invite" });
    const { code } = h.last(a, "invited");
    h.say(a, { t: "ping", a: 1, hid: true });
    for (const friend of [b, c, d]) h.say(friend, { t: "join", code });
    // Taking it up twice is no better than once.
    h.say(d, { t: "join", code });
    h.say(b, { t: "cancel" });
    h.say(a, { t: "ping", a: 2 });
    expect(h.got(b, "start")).toHaveLength(0);
    expect(h.last(c, "start").slot).toBe(1);
    expect(h.got(d, "start")).toHaveLength(0);
    expect(h.got(d, "refused")).toHaveLength(1);
  });

  it("tells a friend who is waiting when the invitation is taken back, or its phone never comes back", () => {
    const h = new Hall();
    const a = h.join();
    const b = h.join();
    h.say(a, { t: "invite" });
    h.say(a, { t: "ping", a: 1, hid: true });
    h.say(b, { t: "join", code: h.last(a, "invited").code });
    h.say(a, { t: "cancel" });
    expect(h.last(b, "refused").why).toMatch(/invitation/i);
    h.say(a, { t: "invite" });
    h.lobby.closed(a, h.now);
    h.say(b, { t: "join", code: h.last(a, "invited").code });
    expect(h.got(b, "held")).toHaveLength(2);
    h.now += 11 * 60_000;
    h.lobby.tick(h.now);
    expect(h.got(b, "refused")).toHaveLength(2);
  });

  it("does not let a person in a match be asked into another", () => {
    const h = new Hall();
    const [a] = h.pair();
    const c = h.join();
    h.say(c, { t: "ask", id: h.last(a, "welcome").id });
    expect(h.got(a, "asked")).toHaveLength(0);
    expect(h.got(c, "refused")).toHaveLength(1);
  });
});

describe("in a match", () => {
  it("passes one person's inputs to both, through the relay", () => {
    const h = new Hall();
    const [a, b] = h.pair();
    h.now += START_DELAY_MS + 500;
    const right = packCommand(7, 0, false, 0, 0);
    h.input(a, 1, 60, right);
    h.input(b, 1, 61, right);
    h.play([a, b], 200);
    for (const conn of [a, b]) {
      expect(h.frames.get(conn)!.filter((f) => f.kind === Kind.ServerInput)).toMatchObject([
        { slot: 0, seq: 1, tick: 60, command: right },
        { slot: 1, seq: 1, tick: 61, command: right },
      ]);
    }
  });

  it("takes no frames from someone who is not in a match", () => {
    const h = new Hall();
    const a = h.join();
    h.input(a, 1, 60, NEUTRAL);
    expect(h.frames.get(a)).toEqual([]);
  });

  it("lets a phone that dropped back in with its token, and sends it the match so far", () => {
    const h = new Hall();
    const [a, b] = h.pair();
    h.play([a, b], START_DELAY_MS + 2000);
    const start = h.last(b, "start");
    h.lobby.closed(b, h.now);
    h.play([a], 1000);
    const again = h.join(h.last(b, "welcome").token);
    expect(h.last(again, "welcome").match).toBe(true);
    const resumed = h.last(again, "start");
    expect(resumed).toEqual({ ...start, resume: true });
    expect(h.frames.get(again)!.map((f) => f.kind).slice(0, 2)).toEqual([Kind.Record, Kind.Seal]);
    // And it is in the match again: what it sends is passed on.
    h.input(again, 1, Math.floor((h.now - start.t0) * 0.12), packCommand(0, 7, false, 0, 0));
    expect(h.frames.get(a)!.filter((f) => f.kind === Kind.ServerInput).at(-1)).toMatchObject({ slot: 1, command: packCommand(0, 7, false, 0, 0) });
  });

  it("tells a phone that comes back after its match has ended that there is none", () => {
    const h = new Hall();
    const [a, b] = h.pair();
    h.play([a, b], START_DELAY_MS + 21_720 / 0.12);
    const report = { t: "over", k: 21_700, h: "0a0b0c0d", s: [41, 38], w: 0 };
    h.say(b, report);
    h.lobby.closed(b, h.now);
    h.say(a, report);
    const again = h.join(h.last(b, "welcome").token);
    expect(h.last(again, "welcome").match).toBe(false);
    expect(h.got(again, "start")).toHaveLength(0);
  });

  it("closes the old connection when the same guest arrives on a new one", () => {
    const h = new Hall();
    const [a, b] = h.pair();
    h.play([a, b], START_DELAY_MS + 500);
    const again = h.join(h.last(a, "welcome").token);
    expect(h.closed).toContain(a);
    expect(h.last(again, "start").resume).toBe(true);
  });

  it("is void for both the moment their hashes differ", () => {
    const h = new Hall();
    const [a, b] = h.pair();
    h.play([a, b], START_DELAY_MS + 2500);
    h.hash(a, HASH_EVERY, 1);
    h.hash(b, HASH_EVERY, 2);
    expect(h.last(a, "void").why).toMatch(/did not agree/);
    expect(h.got(a, "void")).toHaveLength(1);
    expect(h.got(b, "void")).toHaveLength(1);
    expect(h.lobby.voided).toHaveLength(1);
    // Both are free to play again.
    h.say(a, { t: "quick" });
    h.say(b, { t: "quick" });
    expect(h.got(a, "start")).toHaveLength(2);
  });
});

describe("the result", () => {
  const report = { t: "over", k: 21_700, h: "0a0b0c0d", s: [41, 38], w: 0 };
  /** Until that step is final. */
  const WHOLE = START_DELAY_MS + 21_720 / 0.12;

  it("is confirmed to both once both phones report the same", () => {
    const h = new Hall();
    const [a, b] = h.pair();
    h.play([a, b], WHOLE);
    h.say(a, report);
    expect(h.got(a, "ended")).toHaveLength(0);
    h.say(b, report);
    for (const conn of [a, b]) expect(h.last(conn, "ended")).toEqual({ t: "ended", score: [41, 38], winner: 0 });
  });

  it("is void if the two reports differ in any way", () => {
    const h = new Hall();
    const [a, b] = h.pair();
    h.play([a, b], WHOLE);
    h.say(a, report);
    h.say(b, { ...report, s: [41, 39] });
    expect(h.got(a, "ended")).toHaveLength(0);
    expect(h.got(a, "void")).toHaveLength(1);
    expect(h.got(b, "void")).toHaveLength(1);
  });

  it("is taken from the one phone still there when the other never reports", () => {
    const h = new Hall();
    const [a, b] = h.pair();
    h.play([a, b], WHOLE);
    h.lobby.closed(b, h.now);
    h.play([a], 4000);
    h.say(a, report);
    h.play([a], 6000);
    expect(h.last(a, "ended")).toEqual({ t: "ended", score: [41, 38], winner: 0 });
  });

  it("frees both people for another match", () => {
    const h = new Hall();
    const [a, b] = h.pair();
    h.play([a, b], WHOLE);
    h.say(a, report);
    h.say(b, report);
    h.say(a, { t: "quick" });
    h.say(b, { t: "quick" });
    expect(h.got(a, "start")).toHaveLength(2);
    expect(h.last(a, "start").seed).not.toBe(h.got(a, "start")[0]!.seed);
  });
});

describe("a hall that has to stop, and the one that takes over", () => {
  /** The next hall in the place of `h`, a while later. It knows what the first put by, and nothing else. */
  const after = (h: Hall, ms: number): Hall => {
    const put = JSON.parse(JSON.stringify(h.lobby.invitations)) as OpenInvitation[];
    const next = new Hall({}, 1000);
    next.now = h.now + ms;
    next.lobby.resume(put, next.now);
    return next;
  };

  it("keep an invitation that is out as a link: the friend finds it open, and the match starts when its sender is back", () => {
    const h = new Hall();
    const a = h.join(undefined, false, undefined, "cobras");
    h.say(a, { t: "invite" });
    const { code } = h.last(a, "invited");
    const { token, name, id } = h.last(a, "welcome");
    h.lobby.closed(a, h.now);

    const next = after(h, 200_000);
    const friend = next.join(undefined, false, code);
    next.say(friend, { t: "join", code });
    expect(next.last(friend, "held").by).toBe(name);
    const back = next.join(token);
    expect(next.last(back, "welcome")).toMatchObject({ name, id, token, match: false });
    expect(next.last(back, "start").names).toEqual([name, next.last(friend, "welcome").name]);
    expect(next.last(back, "start").clubs[0]).toBe("cobras");
    expect(next.got(friend, "start")).toHaveLength(1);
  });

  it("keep it for a phone that was here when the hall stopped, which has the same one again when it asks", () => {
    const h = new Hall();
    const a = h.join();
    h.say(a, { t: "invite" });
    // It has waited with the game in front of it for longer than anybody is remembered who has gone.
    h.wait(15 * 60_000, [a]);
    const next = after(h, 1000);
    const back = next.join(h.last(a, "welcome").token);
    next.say(back, { t: "invite" });
    expect(next.last(back, "invited").code).toBe(h.last(a, "invited").code);
  });

  it("let it go ten minutes after its phone was last here, whichever hall that was", () => {
    const h = new Hall();
    const a = h.join();
    h.say(a, { t: "invite" });
    h.lobby.closed(a, h.now);
    const soon = after(h, 6 * 60_000);
    expect(soon.lobby.invitations).toHaveLength(1);
    expect(after(soon, 5 * 60_000).lobby.invitations).toHaveLength(0);
    // And without another change of halls.
    soon.wait(5 * 60_000, []);
    expect(soon.lobby.invitations).toHaveLength(0);
  });

  it("put nothing by that is over: one that was taken back, or used, or was for a guest asked by name", () => {
    const h = new Hall();
    const [a, b, c, d] = [h.join(), h.join(), h.join(), h.join()];
    h.say(a, { t: "invite" });
    h.say(b, { t: "invite" });
    h.say(c, { t: "ask", id: h.last(d, "welcome").id });
    expect(h.lobby.invitations.map((i) => i.code)).toEqual([h.last(a, "invited").code, h.last(b, "invited").code]);
    h.say(a, { t: "cancel" });
    h.say(d, { t: "join", code: h.last(b, "invited").code });
    expect(h.got(b, "start")).toHaveLength(1);
    expect(h.lobby.invitations).toEqual([]);
  });

  it("make a link of an invitation that was for somebody by name, once it is asked for", () => {
    const h = new Hall();
    const [a, b, c] = [h.join(), h.join(), h.join()];
    h.say(a, { t: "ask", id: h.last(b, "welcome").id });
    h.say(a, { t: "invite" });
    // Its phone goes to send the link.
    h.lobby.closed(a, h.now);
    h.say(c, { t: "join", code: h.last(a, "invited").code });
    expect(h.got(c, "held")).toHaveLength(1);
  });
});

describe("a hall that can start no more matches for the day", () => {
  it("says so to whoever wants one, keeps them, and lets those that are on go on", () => {
    const h = new Hall();
    const [a, b] = h.pair();
    const [c, d, e] = [h.join(), h.join(), h.join()];
    h.say(c, { t: "invite" });
    const why = "Come back tomorrow";
    h.lobby.shut = why;
    h.say(d, { t: "quick" });
    h.say(e, { t: "join", code: h.last(c, "invited").code });
    h.say(c, { t: "ask", id: h.last(d, "welcome").id });
    for (const conn of [c, d, e]) {
      expect(h.last(conn, "refused").why).toBe(why);
      expect(h.inside(conn)).toBe(true);
    }
    expect(h.got(d, "queued")).toHaveLength(0);
    h.play([a, b], START_DELAY_MS + 5000);
    expect(h.lobby.matches).toBe(1);
    // The next day.
    h.lobby.shut = "";
    h.say(d, { t: "quick" });
    expect(h.got(d, "queued")).toHaveLength(1);
  });
});

describe("looking after itself", () => {
  it("hears a phone out that has much to say at once, as one that comes back to its match has, but not one that goes on like that", () => {
    const h = new Hall({ frames: 200 });
    const [a, b] = h.pair();
    h.play([a, b], START_DELAY_MS + 1000);
    for (let i = 0; i < 400; i++) h.reached(a, 100);
    expect(h.closed).toEqual([]);
    // Two hundred a second it may go on with for as long as it likes, and three hundred not.
    const say = (each: number, ms: number): void => {
      for (let t = 0; t < ms; t += 20) {
        h.now += 20;
        for (let i = 0; i < each; i++) h.reached(a, 100);
      }
    };
    say(4, 20_000);
    expect(h.closed).toEqual([]);
    say(6, 10_000);
    expect(h.closed).toEqual([a]);
  });

  it("drops a connection that floods it", () => {
    const h = new Hall();
    const a = h.join();
    for (let i = 0; i < 400; i++) h.say(a, { t: "ping", a: i });
    expect(h.closed).toContain(a);
  });

  it("drops one that floods it with a match's frames when it is in no match, or has not even said who it is", () => {
    const h = new Hall();
    const [a, nobody] = [h.join(), 77];
    h.lobby.open(nobody, h.now);
    for (const conn of [a, nobody]) for (let i = 0; i < 1000; i++) h.reached(conn, 1);
    expect(h.closed).toEqual([a, nobody]);
    expect(h.lobby.online).toBe(0);
  });

  it("tells both phones when it lets go of a match that has gone on for far too long", () => {
    const h = new Hall();
    const [a, b] = h.pair();
    h.play([a, b], START_DELAY_MS + 1000);
    h.now += 21 * 60_000;
    h.lobby.tick(h.now);
    expect(h.lobby.matches).toBe(0);
    for (const conn of [a, b]) expect(h.last(conn, "void").why).toMatch(/too long/);
    // Nothing went wrong between the phones, so there is nothing to keep.
    expect(h.lobby.voided).toHaveLength(0);
  });

  it("lets a match go when both people have left it", () => {
    const h = new Hall();
    const [a, b] = h.pair();
    h.play([a, b], START_DELAY_MS + 1000);
    expect(h.lobby.matches).toBe(1);
    h.say(a, { t: "leave" });
    h.lobby.closed(b, h.now);
    h.play([], 30_000);
    expect(h.lobby.matches).toBe(1);
    h.play([], 40_000);
    expect(h.lobby.matches).toBe(0);
  });

  it("answers a ping with its own time, for the phone to set its clock by", () => {
    const h = new Hall();
    const a = h.join();
    h.say(a, { t: "ping", a: 12.5 });
    expect(h.last(a, "pong")).toEqual({ t: "pong", a: 12.5, b: h.now, n: 1 });
  });
});
