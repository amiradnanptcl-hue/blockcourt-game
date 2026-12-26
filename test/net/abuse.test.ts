// What somebody can do who does not play fair: with a changed phone, a script, or a great many connections at once. Nothing
// a phone says is taken for true that the server can tell is not, and nobody can take the hall away from everybody else.
import { describe, expect, it } from "vitest";
import { SIM_HZ } from "../../src/sim/constants";
import { formatRules, PROTOCOL } from "../../src/sim/match/online";
import { type Frame, parseServerMessage, type ServerMessage, writeAt, writeClientInput } from "../../src/sim/match/wire";
import { Lobby, type Room } from "../../server/lobby";
import { networkOf, networkOutside } from "../../server/network";
import { framesOf } from "./table";

type Of<T extends ServerMessage["t"]> = Extract<ServerMessage, { t: T }>;
const HELLO = { t: "hello", v: PROTOCOL };
/** The fewest steps a match can take: both halves, with the clock never stopped. */
const SHORTEST = 2 * (formatRules("five")?.halfSeconds ?? 0) * SIM_HZ;

class Hall {
  now = 1000;
  readonly texts = new Map<number, ServerMessage[]>();
  readonly frames = new Map<number, Frame[]>();
  readonly closed: number[] = [];
  readonly lobby: Lobby;
  private conns = 0;
  private rolls = 7;
  private tokens = 0;
  private readonly buffer = new Uint8Array(16);
  private readonly view = new DataView(this.buffer.buffer);

  constructor(room: Partial<Room> = {}) {
    this.lobby = new Lobby(
      {
        text: (conn, message) => void this.texts.get(conn)?.push(parseServerMessage(message)!),
        bytes: (conn, bytes) => void this.frames.get(conn)?.push(...framesOf(bytes)),
        close: (conn) => void this.closed.push(conn),
      },
      { random: () => (this.rolls = (Math.imul(this.rolls, 1103515245) + 12345) >>> 0), token: () => `token${++this.tokens}` },
      room,
    );
  }

  /** A line from this network, on which nothing has been said yet. */
  line(from = `net ${this.conns}`): number {
    const conn = ++this.conns;
    this.texts.set(conn, []);
    this.frames.set(conn, []);
    this.lobby.open(conn, this.now, from);
    return conn;
  }

  guest(from?: string, token?: string): number {
    const conn = this.line(from);
    this.say(conn, { ...HELLO, ...(token === undefined ? {} : { token }) });
    return conn;
  }

  say(conn: number, message: object | string): void {
    this.lobby.text(conn, typeof message === "string" ? message : JSON.stringify(message), this.now);
  }

  got<T extends ServerMessage["t"]>(conn: number, t: T): Of<T>[] {
    return this.texts.get(conn)!.filter((m): m is Of<T> => m?.t === t);
  }

  id(conn: number): string {
    return this.got(conn, "welcome").at(-1)!.id;
  }

  /** Two people in a match with one another. */
  pair(one?: string, other?: string): [number, number] {
    const two: [number, number] = [this.guest(one), this.guest(other)];
    for (const conn of two) this.say(conn, { t: "quick" });
    return two;
  }

  reached(conn: number, tick: number): void {
    this.lobby.bytes(conn, this.buffer.subarray(0, writeAt(this.view, tick)), this.now);
  }

  input(conn: number, seq: number, tick: number, command: number): void {
    this.lobby.bytes(conn, this.buffer.subarray(0, writeClientInput(this.view, seq, tick, command)), this.now);
  }

  /** The match these two are in runs on until so many of its steps have gone by, with both of them saying how far they have got. */
  play(conns: readonly number[], to: number, start = this.got(conns[0]!, "start").at(-1)!.t0): void {
    while (this.now < start + (to * 1000) / SIM_HZ) {
      this.now += 100;
      const tick = Math.floor(((this.now - start) * SIM_HZ) / 1000);
      if (tick > 0) for (const conn of conns) this.reached(conn, tick);
      this.lobby.tick(this.now);
    }
  }

  /** Time goes by, and these phones ask the time as phones do. */
  wait(ms: number, conns: readonly number[] = []): void {
    const end = this.now + ms;
    while (this.now < end) {
      this.now += 500;
      if (this.now % 2000 === 0) for (const conn of conns) if (!this.closed.includes(conn)) this.say(conn, { t: "ping", a: this.now });
      this.lobby.tick(this.now);
    }
  }
}

describe("somebody who says that their match is over", () => {
  const won = (k: number): object => ({ t: "over", k, h: "0a0b0c0d", s: [99, 0], w: 0 });

  it("is not believed before it can be: a match lasts as long as its two halves", () => {
    const h = new Hall();
    const [liar, honest] = h.pair();
    h.play([liar, honest], 1200);
    for (const k of [1, 1200, SHORTEST - 1, SHORTEST, SHORTEST * 2]) h.say(liar, won(k));
    h.play([liar, honest], 3000);
    expect(h.got(honest, "ended")).toEqual([]);
    expect(h.got(honest, "void")).toEqual([]);
    expect(h.lobby.matches).toBe(1);
  });

  it("does not end it for the other, who is still playing", () => {
    const h = new Hall();
    const [liar, honest] = h.pair();
    // Level after two halves: the next basket wins. A changed phone says that it has.
    h.play([liar, honest], SHORTEST + 600);
    h.say(liar, won(SHORTEST + 500));
    h.play([honest], SHORTEST + 3000);
    expect(h.got(honest, "ended")).toEqual([]);
    expect(h.got(honest, "void")).toEqual([]);
    // It goes on to its real end, and what that phone says of it stands, whatever the other has claimed before.
    h.say(honest, { t: "over", k: SHORTEST + 2900, h: "01020304", s: [21, 23], w: 1 });
    h.play([honest], SHORTEST + 4200);
    expect(h.got(honest, "ended")).toEqual([{ t: "ended", score: [21, 23], winner: 1 }]);
    expect(h.got(honest, "void")).toEqual([]);
    expect(h.lobby.matches).toBe(0);
  });

  it("does not take the match from somebody whose line has just dropped: they find it as they left it", () => {
    const h = new Hall();
    const [liar, honest] = h.pair();
    h.play([liar, honest], SHORTEST + 600);
    const { token } = h.got(honest, "welcome")[0]!;
    h.lobby.closed(honest, h.now);
    h.say(liar, won(SHORTEST + 500));
    h.play([liar], SHORTEST + 2000);
    const again = h.guest(undefined, token);
    expect(h.got(again, "ended")).toEqual([]);
    expect(h.got(again, "start")[0]).toMatchObject({ resume: true });
  });

  it("is free for another match soon after, when it is true and the other phone never says so", () => {
    const h = new Hall();
    const [a, b] = h.pair();
    h.play([a, b], SHORTEST + 600);
    h.lobby.closed(b, h.now);
    h.say(a, won(SHORTEST + 500));
    h.play([a], SHORTEST + 1300);
    expect(h.got(a, "ended")).toEqual([{ t: "ended", score: [99, 0], winner: 0 }]);
    const c = h.guest();
    for (const conn of [a, c]) h.say(conn, { t: "quick" });
    expect(h.got(a, "start")).toHaveLength(2);
    // And the other's place is not kept for ever.
    h.wait(70_000, [a, c]);
    expect(h.lobby.matches).toBe(1);
  });
});

describe("somebody who asks people to play", () => {
  it("may not go on asking the same person", () => {
    const h = new Hall();
    const [pest, other] = [h.guest(), h.guest()];
    const ask = { t: "ask", id: h.id(other) };
    h.say(pest, ask);
    for (let i = 0; i < 20; i++) {
      h.wait(500);
      h.say(pest, { t: "cancel" });
      h.say(pest, ask);
    }
    expect(h.got(other, "asked")).toHaveLength(1);
    expect(h.got(pest, "refused").length).toBeGreaterThan(0);
    // Some time later is another matter.
    h.wait(30_000, [pest, other]);
    h.say(pest, ask);
    expect(h.got(other, "asked")).toHaveLength(2);
  });

  it("takes no for an answer, for longer each time", () => {
    const h = new Hall();
    const [pest, other] = [h.guest(), h.guest()];
    const again = (ms: number): number => {
      h.wait(ms, [pest, other]);
      h.say(pest, { t: "ask", id: h.id(other) });
      return h.got(other, "asked").length;
    };
    const no = (): void => h.say(other, { t: "decline", code: h.got(other, "asked").at(-1)!.code });
    expect(again(0)).toBe(1);
    // A phone says no by itself while its person is in the middle of something. So the first no is soon over.
    no();
    expect(again(20_000)).toBe(1);
    expect(again(15_000)).toBe(2);
    no();
    expect(again(35_000)).toBe(2);
    expect(again(30_000)).toBe(3);
    no();
    expect(again(90_000)).toBe(3);
  });

  it("cannot, with a crowd of others, keep a person's screen covered", () => {
    const h = new Hall();
    const other = h.guest();
    const crowd = Array.from({ length: 60 }, () => h.guest());
    for (let round = 0; round < 10; round++) {
      for (const pest of crowd) h.say(pest, { t: "ask", id: h.id(other) });
      h.wait(1000, [other, ...crowd]);
    }
    // Ten seconds, six hundred askings.
    expect(h.got(other, "asked").length).toBeLessThanOrEqual(4);
  });

  it("does not get through everybody who is there", () => {
    const h = new Hall();
    const pest = h.guest();
    const others = Array.from({ length: 100 }, () => h.guest());
    for (const other of others) {
      h.say(pest, { t: "ask", id: h.id(other) });
      h.wait(500, [pest, ...others]);
    }
    // Fifty seconds.
    expect(others.filter((other) => h.got(other, "asked").length > 0).length).toBeLessThanOrEqual(16);
  });

  it("still finds one who says no and one who says yes, one after the other", () => {
    const h = new Hall();
    const [me, ...others] = Array.from({ length: 4 }, () => h.guest());
    for (const other of others) {
      h.say(me!, { t: "ask", id: h.id(other) });
      expect(h.got(other, "asked")).toHaveLength(1);
      h.wait(1500, [me!, ...others]);
    }
    h.say(others[2]!, { t: "join", code: h.got(others[2]!, "asked")[0]!.code });
    expect(h.got(me!, "start")).toHaveLength(1);
  });
});

describe("somebody who tries codes until one fits", () => {
  it("is not told any more, even of one that does", () => {
    const h = new Hall();
    const [host, thief] = [h.guest(), h.guest()];
    h.say(host, { t: "invite" });
    const { code } = h.got(host, "invited")[0]!;
    for (let i = 0; i < 25; i++) h.say(thief, { t: "join", code: `AAB${"CDEFGHJK"[i % 8]}${"LMNPQRST"[(i * 3) % 8]}AA` });
    h.say(thief, { t: "join", code });
    expect(h.got(thief, "start")).toEqual([]);
    expect(h.got(host, "start")).toEqual([]);
    // Whoever was given it has no trouble.
    h.say(h.guest(), { t: "join", code });
    expect(h.got(host, "start")).toHaveLength(1);
  });

  it("is anybody who mistypes one or two, and those get in with the right one", () => {
    const h = new Hall();
    const [host, friend] = [h.guest(), h.guest()];
    h.say(host, { t: "invite" });
    for (const code of ["AABBBBB", "AACCCCC", "AADDDDD"]) h.say(friend, { t: "join", code });
    h.say(friend, { t: "join", code: h.got(host, "invited")[0]!.code });
    expect(h.got(friend, "start")).toHaveLength(1);
  });
});

describe("a line that is no phone of ours", () => {
  it("is let go when it has not said who it is after a few seconds", () => {
    const h = new Hall();
    const [silent, phone] = [h.line(), h.guest()];
    h.wait(4000, [phone]);
    expect(h.closed).toEqual([]);
    h.wait(12_000, [phone]);
    expect(h.closed).toEqual([silent]);
    expect(h.lobby.online).toBe(1);
  });

  it("is let go after a little nonsense, where a phone's own words may be many", () => {
    const h = new Hall();
    const [fool, phone] = [h.guest(), h.guest()];
    for (let i = 0; i < 12; i++) {
      h.say(fool, "{ what");
      h.say(phone, { t: "ping", a: i });
    }
    expect(h.closed).toEqual([fool]);
  });

  it("cannot go on sending a match's frames while it is in none", () => {
    const h = new Hall();
    const idle = h.guest();
    for (let s = 0; s < 60 && h.closed.length === 0; s++) {
      for (let i = 0; i < 40; i++) h.reached(idle, 1);
      h.now += 1000;
      h.lobby.tick(h.now);
    }
    expect(h.closed).toEqual([idle]);
  });

  it("is not a phone whose match has just been called off, with a few of its frames still on their way", () => {
    const h = new Hall();
    const [a, b] = h.pair();
    h.play([a, b], 1200);
    h.say(a, { t: "leave" });
    for (let i = 0; i < 80; i++) h.input(a, i + 1, 1200 + i, i % 14);
    h.wait(3000, [a, b]);
    expect(h.closed).toEqual([]);
  });

  it("may tap its way through every screen as fast as fingers go", () => {
    const h = new Hall();
    const quick = h.guest();
    for (let i = 0; i < 100; i++) {
      for (const m of [{ t: "watch", on: i % 2 === 0 }, { t: "quick" }, { t: "cancel" }]) h.say(quick, m);
      h.now += 400;
      h.lobby.tick(h.now);
    }
    expect(h.closed).toEqual([]);
  });
});

describe("one network with a great many phones", () => {
  it("leaves half of the matches to everybody else", () => {
    const h = new Hall({ matches: 16 });
    const crowd = Array.from({ length: 40 }, () => h.guest("one place"));
    for (const conn of crowd) h.say(conn, { t: "quick" });
    expect(h.lobby.matches).toBe(8);
    for (let i = 0; i < 8; i++) {
      const [a, b] = h.pair(`home ${i}`, `flat ${i}`);
      expect(h.got(a, "start"), String(i)).toHaveLength(1);
      expect(h.got(b, "start"), String(i)).toHaveLength(1);
    }
    expect(h.lobby.matches).toBe(16);
  });

  it("is no such thing where nobody can say what network a phone is in", () => {
    const h = new Hall({ matches: 16 });
    const crowd = Array.from({ length: 40 }, () => h.guest(""));
    for (const conn of crowd) h.say(conn, { t: "quick" });
    expect(h.lobby.matches).toBe(16);
  });

  it("is told why, and may play again as soon as some of its own are done", () => {
    const h = new Hall({ matches: 4 });
    const crowd = Array.from({ length: 6 }, () => h.guest("one place"));
    for (const conn of crowd) h.say(conn, { t: "quick" });
    expect(h.lobby.matches).toBe(2);
    expect(h.got(crowd[5]!, "refused")[0]!.why).toMatch(/full/);
    for (const conn of crowd.slice(0, 2)) h.say(conn, { t: "leave" });
    for (const conn of crowd.slice(4)) h.say(conn, { t: "quick" });
    expect(h.got(crowd[5]!, "start")).toHaveLength(1);
  });
});

describe("the network somebody comes from", () => {
  it("is the whole address of the older kind", () => {
    expect(networkOf("192.0.2.7")).toBe("192.0.2.7");
    expect(networkOf("::ffff:192.0.2.7")).toBe("192.0.2.7");
    expect(networkOf("::FFFF:c000:207")).toBe("192.0.2.7");
  });

  it("is what one home is given of the newer kind, which has more addresses than it could ever use up", () => {
    const home = networkOf("2001:db8:12:3400::1");
    for (const same of ["2001:db8:12:3400:ffff::9", "2001:0db8:0012:34ff:1:2:3:4", "2001:DB8:12:3412::"]) expect(networkOf(same), same).toBe(home);
    for (const other of ["2001:db8:12:3500::1", "2001:db8:13:3400::1", "2001:db9:12:3400::1"]) expect(networkOf(other), other).not.toBe(home);
  });

  it("is something for anything, and never the same for two that cannot be read", () => {
    expect(networkOf("")).toBe("");
    expect(networkOf("somewhere")).toBe("somewhere");
    expect(networkOf("1:2")).not.toBe(networkOf("1:3"));
  });

  it("is not known from an address that is only good inside: that is whatever stands in front of the server, and everybody comes through it", () => {
    const inside = ["127.0.0.1", "::1", "::ffff:127.0.0.1", "10.2.3.4", "172.16.0.9", "172.31.255.1", "192.168.1.7", "100.64.0.1", "169.254.1.1", "fd12:3456::1", "fe80::1", ""];
    for (const address of inside) expect(networkOutside(address), address).toBe("");
    for (const address of ["192.0.2.7", "172.32.0.1", "11.0.0.1", "100.128.0.1", "2001:db8::1"]) expect(networkOutside(address), address).toBe(networkOf(address));
  });
});
