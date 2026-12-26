// The phone's line to the match server, against a server made of nothing and a clock that is turned by hand.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Halls } from "../../src/net/halls";
import { Link } from "../../src/net/link";
import { type ClientMessage, FULL, hallLetters, type ServerMessage } from "../../src/sim/match/wire";
import { NOTHING } from "../../src/sim/season/wear";

/** A line that opens when it is told to, and answers the time when it is asked. */
class Wire {
  static made: Wire[] = [];
  static answers = true;
  binaryType = "";
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  readonly said: ClientMessage[] = [];
  closed = false;

  constructor(readonly url: string) {
    Wire.made.push(this);
  }

  send(text: string): void {
    const m = JSON.parse(text) as ClientMessage;
    this.said.push(m);
    if (m.t === "ping" && Wire.answers) queueMicrotask(() => this.onmessage?.({ data: JSON.stringify({ t: "pong", a: m.a, b: m.a + 1000, n: 1 }) }));
  }

  close(): void {
    this.closed = true;
  }

  tell(m: ServerMessage): void {
    this.onmessage?.({ data: JSON.stringify(m) });
  }
}

const pings = (wire: Wire): number => wire.said.filter((m) => m.t === "ping").length;
let downs = 0;
let gones = 0;

function connected(): { link: Link; wire: Wire } {
  const link = new Link(new Halls(["ws://nowhere"]), () => "", { up: () => {}, down: () => downs++, gone: () => gones++, moving: () => {}, full: () => {}, replaced: () => {}, message: () => {}, frame: () => {} });
  link.open();
  const wire = Wire.made.at(-1)!;
  wire.onopen?.();
  return { link, wire };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", Wire);
  Wire.made = [];
  Wire.answers = true;
  downs = gones = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a phone's line to the match server", () => {
  it("finds the server's clock at once, then asks seldom while nothing is going on", async () => {
    const { link, wire } = connected();
    await vi.advanceTimersByTimeAsync(1000);
    expect(link.offset).toBeCloseTo(1000, 0);
    const settled = pings(wire);
    expect(settled).toBeGreaterThanOrEqual(4);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(pings(wire) - settled).toBeLessThanOrEqual(7);
    expect(downs).toBe(0);
  });

  it("asks at once and often when a match is waited for or on, and seldom again after", async () => {
    const { link, wire } = connected();
    await vi.advanceTimersByTimeAsync(9000);
    const before = pings(wire);
    link.pace(true);
    expect(pings(wire)).toBe(before + 1);
    await vi.advanceTimersByTimeAsync(1000);
    // The clock is wanted true before a match can start.
    expect(pings(wire) - before).toBeGreaterThanOrEqual(4);
    const quick = pings(wire);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(pings(wire) - quick).toBeGreaterThanOrEqual(9);
    // Said again, it changes nothing.
    const said = pings(wire);
    link.pace(true);
    expect(pings(wire)).toBe(said);
    link.pace(false);
    await vi.advanceTimersByTimeAsync(3000);
    const slow = pings(wire);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(pings(wire) - slow).toBeLessThanOrEqual(7);
    expect(downs).toBe(0);
  });

  it("finds out that the line is dead whatever the pace, and soonest when somebody is about to play", async () => {
    const { link } = connected();
    await vi.advanceTimersByTimeAsync(2000);
    Wire.answers = false;
    await vi.advanceTimersByTimeAsync(25_000);
    expect(downs).toBe(1);

    const again = connected();
    await vi.advanceTimersByTimeAsync(1000);
    link.close();
    downs = 0;
    Wire.answers = true;
    await vi.advanceTimersByTimeAsync(15_000);
    Wire.answers = false;
    again.link.pace(true);
    await vi.advanceTimersByTimeAsync(2000);
    expect(downs).toBe(1);
  });

  it("is not taken for dead by a page that was only too busy to read what had come, as one is that builds a court", async () => {
    let busy = 0;
    const link = new Link(
      new Halls(["ws://nowhere"]),
      () => "",
      { up: () => {}, down: () => downs++, gone: () => {}, moving: () => {}, full: () => {}, replaced: () => {}, message: () => {}, frame: () => {} },
      () => performance.now() + busy,
    );
    link.open();
    const wire = Wire.made[0]!;
    wire.onopen?.();
    await vi.advanceTimersByTimeAsync(2000);
    // The answer to its last question is there, but it has twenty seconds of work to do before it looks at anything. Then its own watch goes off first.
    Wire.answers = false;
    link.wake();
    const asked = wire.said.at(-1)!;
    busy = 20_000;
    await vi.advanceTimersByTimeAsync(160);
    expect(downs).toBe(0);
    wire.tell({ t: "pong", a: asked.t === "ping" ? asked.a : 0, b: 0, n: 1 });
    await vi.advanceTimersByTimeAsync(1000);
    expect([downs, Wire.made.length]).toEqual([0, 1]);
    // Busy for as long again, and this time there is nothing to read after it: the line is dead, and that is known at once.
    link.wake();
    busy += 20_000;
    await vi.advanceTimersByTimeAsync(300);
    expect(downs).toBe(1);
    link.close();
  });

  it("is tried again at a moment of each phone's own, so that a thousand do not come back at the same one", async () => {
    const waits = [0, 0.999].map((roll) => {
      vi.spyOn(Math, "random").mockReturnValue(roll);
      const { wire } = connected();
      const from = Wire.made.length;
      wire.onclose?.({ code: 1006 });
      let ms = 0;
      while (Wire.made.length === from && ms < 5000) {
        vi.advanceTimersByTime(10);
        ms += 10;
      }
      return ms;
    });
    expect(waits[0]).toBeGreaterThanOrEqual(100);
    expect(waits[1]! - waits[0]!).toBeGreaterThan(200);
    expect(waits[1]).toBeLessThan(1000);
  });

  /** Time goes by with the server not there: whoever tries is turned away at once. How many tries that makes. */
  const without = async (ms: number): Promise<number> => {
    const from = Wire.made.length;
    for (let t = 0; t < ms; t += 50) {
      Wire.made.at(-1)!.onerror?.();
      await vi.advanceTimersByTimeAsync(50);
    }
    return Wire.made.length - from;
  };

  it("is tried less and less often while nobody waits for it, and at once and often when somebody does", async () => {
    const { link } = connected();
    expect(await without(12_000)).toBeGreaterThanOrEqual(4);
    // Every page that is left open somewhere goes on like this, and each try is one of so many a day.
    await without(60_000);
    expect(await without(600_000)).toBeLessThan(35);
    const from = Wire.made.length;
    link.pace(true);
    expect(Wire.made.length).toBe(from + 1);
    expect(await without(60_000)).toBeGreaterThanOrEqual(10);
  });

  /** The server is back: it takes the next try that comes. */
  const back = async (): Promise<void> => {
    for (let t = 0; t < 60_000 && !Wire.made.at(-1)!.onopen; t += 50) await vi.advanceTimersByTimeAsync(50);
    Wire.made.at(-1)!.onopen?.();
    await vi.advanceTimersByTimeAsync(100);
  };

  it("is said to be gone once there has been none for a good while, at the start as later, and never for a short break", async () => {
    const { link } = connected();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(link.gone).toBe(false);
    await without(2000);
    await back();
    await vi.advanceTimersByTimeAsync(20_000);
    expect([link.gone, gones]).toEqual([false, 0]);
    await without(12_000);
    expect([link.gone, gones]).toEqual([true, 1]);
    // One that opens and says nothing is no line either.
    Wire.answers = false;
    await back();
    expect(link.gone).toBe(true);
    await without(12_000);
    Wire.answers = true;
    await back();
    expect([link.gone, gones]).toEqual([false, 1]);

    // And for a page that has never had one.
    const first = new Link(new Halls(["ws://nowhere"]), () => "", { up: () => {}, down: () => {}, gone: () => gones++, moving: () => {}, full: () => {}, replaced: () => {}, message: () => {}, frame: () => {} });
    first.open();
    await without(12_000);
    expect(first.gone).toBe(true);
    link.close();
    first.close();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(gones).toBe(2);
  });

  it("is let go when the page has been out of sight for a while, and is there again as soon as somebody looks", async () => {
    const { link, wire } = connected();
    await vi.advanceTimersByTimeAsync(1000);
    // To another app and back, to send a link or read a message.
    link.rest();
    await vi.advanceTimersByTimeAsync(30_000);
    link.wake();
    await vi.advanceTimersByTimeAsync(60_000);
    expect([Wire.made.length, downs]).toEqual([1, 0]);
    link.rest();
    await vi.advanceTimersByTimeAsync(100_000);
    expect(downs).toBe(1);
    const said = pings(wire);
    await vi.advanceTimersByTimeAsync(3600_000);
    // Not a word, and not a try, however long nobody looks.
    expect([Wire.made.length, pings(wire), gones]).toEqual([1, said, 0]);
    link.wake();
    expect(Wire.made.length).toBe(2);
    expect(link.gone).toBe(false);
  });

  it("is not tried again behind the back of somebody who is not looking", async () => {
    const { link, wire } = connected();
    await vi.advanceTimersByTimeAsync(1000);
    link.rest();
    wire.onclose?.({ code: 1006 });
    await vi.advanceTimersByTimeAsync(600_000);
    expect([Wire.made.length, gones]).toEqual([1, 0]);
    link.wake();
    expect(Wire.made.length).toBe(2);
  });
});

describe("a match server with two ways in, of which a network may cut off either", () => {
  const FIRST = "ws://hall0:8443";
  const SECOND = "ws://hall0";
  let told: string[] = [];
  beforeEach(() => {
    told = [];
  });

  const reach = (...halls: string[]): Link => {
    const link = new Link(new Halls(halls.length > 0 ? halls : [`${FIRST} ${SECOND}`]), () => "", {
      up: () => told.push("up"),
      down: () => told.push("down"),
      gone: () => told.push("gone"),
      moving: () => told.push("moving"),
      full: () => told.push("full"),
      replaced: () => {},
      message: () => {},
      frame: () => {},
    });
    link.open();
    return link;
  };
  const urls = (from = 0): string[] => Wire.made.slice(from).map((wire) => wire.url);

  it("is reached by the second at once when the first is cut off, and the page hears nothing of it", async () => {
    const link = reach();
    expect(urls()).toEqual([FIRST]);
    // A browser says both of a line that fails.
    const first = Wire.made[0]!;
    const [error, close] = [first.onerror, first.onclose];
    error?.();
    close?.({ code: 1006 });
    expect(urls()).toEqual([FIRST, SECOND]);
    Wire.made[1]!.onopen?.();
    await vi.advanceTimersByTimeAsync(5000);
    expect([link.connected, told]).toEqual([true, ["up"]]);
    expect(urls()).toEqual([FIRST, SECOND]);
  });

  it("is tried by both when the first says nothing, and whichever opens is taken", async () => {
    for (const winner of [0, 1]) {
      Wire.made = [];
      told = [];
      const link = reach();
      await vi.advanceTimersByTimeAsync(700);
      expect(urls(), "a line from the other end of the world is given its time").toEqual([FIRST]);
      await vi.advanceTimersByTimeAsync(800);
      expect(urls()).toEqual([FIRST, SECOND]);
      const other = Wire.made[1 - winner]!;
      const late = other.onopen;
      Wire.made[winner]!.onopen?.();
      expect([link.connected, other.closed, Wire.made[winner]!.closed]).toEqual([true, true, false]);
      // One that opens in the same moment is no second line.
      late?.();
      await vi.advanceTimersByTimeAsync(20_000);
      expect([other.said.length, Wire.made.length, told]).toEqual([0, 2, ["up"]]);
      link.close();
    }
  });

  it("is not tried by the second when the answer to the first has only not been read yet, by a page that was busy", async () => {
    // A page that builds a court stands still for longer than any line takes. Then it finds that the time is up, and only after that that the line is open.
    const link = reach();
    await vi.advanceTimersByTimeAsync(1000);
    Wire.made[0]!.onopen?.();
    await vi.advanceTimersByTimeAsync(5000);
    expect([link.connected, urls()]).toEqual([true, [FIRST]]);
  });

  it("is not given up when an answer has only not been read yet", async () => {
    const link = reach();
    await vi.advanceTimersByTimeAsync(5000);
    Wire.made[0]!.onopen?.();
    await vi.advanceTimersByTimeAsync(3000);
    expect([link.connected, told, urls()]).toEqual([true, ["up"], [FIRST, SECOND]]);
  });

  it("is given a rest once both have failed, and then tried by both again", async () => {
    reach();
    Wire.made[0]!.onerror?.();
    Wire.made[1]!.onerror?.();
    expect(Wire.made).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(600);
    expect(urls()).toEqual([FIRST, SECOND, FIRST]);
    // The first alone says nothing now. When the second fails beside it, that is no reason to give it up.
    await vi.advanceTimersByTimeAsync(1200);
    expect(urls()).toEqual([FIRST, SECOND, FIRST, SECOND]);
    Wire.made[3]!.onerror?.();
    await vi.advanceTimersByTimeAsync(1000);
    expect(Wire.made).toHaveLength(4);
    Wire.made[2]!.onopen?.();
    expect(told).toEqual(["up"]);
  });

  it("is come back to by the way that let the phone through, and so are the others", async () => {
    reach(`${FIRST} ${SECOND}`, "ws://hall1:8443 ws://hall1");
    Wire.made[0]!.onerror?.();
    Wire.made[1]!.onopen?.();
    Wire.made[1]!.tell({ t: "welcome", id: "a1", name: "Guest 0001", token: `${hallLetters(0)}secret`, match: false });
    Wire.made[1]!.onclose?.({ code: 1006 });
    expect(told).toEqual(["up", "down"]);
    await vi.advanceTimersByTimeAsync(600);
    expect(urls(2)).toEqual([SECOND]);
    Wire.made[2]!.onopen?.();
    Wire.made[2]!.onclose?.({ code: FULL });
    expect(urls(3)).toEqual(["ws://hall1"]);
    // The phone is on another network by now, and that way is cut off there.
    Wire.made[3]!.onerror?.();
    expect(urls(3)).toEqual(["ws://hall1", "ws://hall1:8443"]);
  });

  it("is not tried twice over by a phone that wakes, or by a person who wants to play, while it is being tried", async () => {
    const link = reach();
    link.pace(true);
    link.wake();
    expect(Wire.made).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1500);
    link.pace(false);
    link.pace(true);
    link.wake();
    expect(Wire.made).toHaveLength(2);
  });

  it("is left alone when the page is done with it, by both ways", async () => {
    const link = reach();
    await vi.advanceTimersByTimeAsync(1500);
    link.close();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(Wire.made.map((wire) => wire.closed)).toEqual([true, true]);
    expect(told).toEqual([]);
    // Nor is the second way tried when it has gone before that was due.
    const soon = reach();
    soon.close();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(Wire.made).toHaveLength(3);
  });

  it("is given up for another hall only when neither way gets there", async () => {
    reach(`${FIRST} ${SECOND}`, "ws://hall1:8443 ws://hall1");
    Wire.made[0]!.onerror?.();
    Wire.made[1]!.onerror?.();
    await vi.advanceTimersByTimeAsync(600);
    expect(urls(2)).toEqual(["ws://hall1:8443"]);
  });

  it("is tried again later when its address is none at all, as one that is written wrongly", async () => {
    vi.stubGlobal("WebSocket", class {
      constructor() {
        Wire.made.push(this as unknown as Wire);
        throw new SyntaxError("not an address");
      }
    });
    const link = reach();
    await vi.advanceTimersByTimeAsync(12_000);
    expect(Wire.made.length).toBeGreaterThanOrEqual(6);
    expect(Wire.made.length).toBeLessThan(30);
    expect(told).toEqual(["gone"]);
    link.close();
  });
});

describe("a phone among several match servers", () => {
  /** What has been said to the page, in order. */
  let told: string[] = [];
  let token = "";
  beforeEach(() => {
    told = [];
    token = "";
  });

  const among = (n: number, code = ""): Link => {
    const link = new Link(new Halls(Array.from({ length: n }, (_, i) => `ws://hall${i}`), code), () => token, {
      up: () => told.push("up"),
      down: () => told.push("down"),
      gone: () => {},
      moving: () => told.push("moving"),
      full: () => told.push("full"),
      replaced: () => {},
      message: () => {},
      frame: () => {},
    });
    link.open();
    return link;
  };
  /** The try being made now, and the hall it goes to. */
  const now = (): Wire => Wire.made.at(-1)!;
  const hall = (): number => Number(now().url.slice("ws://hall".length));
  const open = (): void => now().onopen?.();
  const hello = (wire = now()): ClientMessage => wire.said.find((m) => m.t === "hello")!;
  const letIn = (match = false): void => {
    open();
    token = `${hallLetters(hall())}secret`;
    now().tell({ t: "welcome", id: "a1", name: "Guest 0001", token, match });
  };
  const turnAway = (): void => {
    open();
    now().onclose?.({ code: FULL });
  };
  /** Waits for the next try, and says how long that took. */
  const next = async (): Promise<number> => {
    const before = Wire.made.length;
    let ms = 0;
    for (; Wire.made.length === before && ms < 60_000; ms += 50) await vi.advanceTimersByTimeAsync(50);
    return ms;
  };
  /** Every hall that is tried in this many milliseconds, while none answers. */
  const tried = async (ms: number): Promise<number[]> => {
    const halls: number[] = [];
    for (let t = 0; t < ms; t += 50) {
      const before = Wire.made.length;
      await vi.advanceTimersByTimeAsync(50);
      if (Wire.made.length === before) continue;
      halls.push(hall());
      now().onclose?.({ code: 1006 });
    }
    return halls;
  };

  it("goes on to the next at once where there is no room, and the page need not say that the line is down", () => {
    among(3);
    expect(hall()).toBe(0);
    turnAway();
    expect(Wire.made).toHaveLength(2);
    expect(hall()).toBe(1);
    letIn();
    expect(told).toEqual(["up", "moving", "up"]);
  });

  it("lets a while go by once all have said so, and says so", async () => {
    among(3);
    for (let i = 0; i < 3; i++) turnAway();
    expect(Wire.made).toHaveLength(3);
    expect(told.slice(-2)).toEqual(["down", "full"]);
    // Thousands may be waiting like this one. They must not make it worse.
    const wait = await next();
    expect(wait).toBeGreaterThanOrEqual(10_000);
    expect(wait).toBeLessThanOrEqual(30_100);
    expect(hall()).toBe(0);
  });

  it("shows its token to the hall that gave it and no other, and goes back there when the line drops", async () => {
    among(3);
    turnAway();
    letIn();
    now().onclose?.({ code: 1006 });
    await vi.advanceTimersByTimeAsync(600);
    expect(hall()).toBe(1);
    open();
    expect(hello()).toMatchObject({ token });
    now().onclose?.({ code: FULL });
    expect(hall()).toBe(0);
    open();
    expect(hello()).not.toHaveProperty("token");
  });

  it("comes for the invitation it was opened with", () => {
    const code = `${hallLetters(2)}KKKKK`;
    among(3, code);
    expect(hall()).toBe(2);
    open();
    expect(hello()).toMatchObject({ code });
  });

  it("says which team its person plays with, at once and to every hall it comes to", () => {
    const link = among(2);
    link.wear("ninjas", NOTHING);
    turnAway();
    letIn();
    expect(hello()).toMatchObject({ club: "ninjas", wear: NOTHING });
    const wear = { ...NOTHING, shoes: "volt" };
    link.wear("cobras", wear);
    expect(now().said.at(-1)).toEqual({ t: "club", club: "cobras", wear });
    now().onclose?.({ code: FULL });
    letIn();
    expect(hello()).toMatchObject({ club: "cobras", wear });
  });

  it("tries no other hall while a match of its own is on, and others when it is over", async () => {
    among(3);
    turnAway();
    letIn();
    now().tell({ t: "start", seed: 1, format: "five", slot: 0, names: ["a", "b"], clubs: ["dragons", "frost"], wears: [NOTHING, NOTHING], t0: 0, resume: false });
    now().onclose?.({ code: 1006 });
    expect(new Set(await tried(60_000))).toEqual(new Set([1]));
    await next();
    letIn(true);
    now().tell({ t: "ended", score: [2, 0], winner: 0 });
    await vi.advanceTimersByTimeAsync(100);
    now().onclose?.({ code: 1006 });
    expect(new Set(await tried(60_000))).toEqual(new Set([0, 1, 2]));
  });

  it("is free to go elsewhere once its person has left the match, even with no line to say so on", async () => {
    const link = among(3);
    letIn();
    now().tell({ t: "start", seed: 1, format: "five", slot: 0, names: ["a", "b"], clubs: ["dragons", "frost"], wears: [NOTHING, NOTHING], t0: 0, resume: false });
    now().onclose?.({ code: 1006 });
    link.say({ t: "leave" });
    expect(new Set(await tried(60_000))).toEqual(new Set([0, 1, 2]));
  });

  it("looks again from the first when it has asked for a match with anyone and nobody has come, and stays if that is where it is", async () => {
    const link = among(3);
    turnAway();
    letIn();
    // Somebody who asks for nothing is left where they are.
    await vi.advanceTimersByTimeAsync(40_000);
    expect(Wire.made).toHaveLength(2);
    link.pace(true);
    link.say({ t: "quick" });
    await vi.advanceTimersByTimeAsync(5000);
    expect(Wire.made).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(5000);
    expect(Wire.made).toHaveLength(3);
    expect(hall()).toBe(0);
    expect(told.at(-1)).toBe("moving");
    letIn();
    link.say({ t: "quick" });
    await vi.advanceTimersByTimeAsync(40_000);
    expect(Wire.made).toHaveLength(3);
  });

  it("does not go looking when it waits for somebody in particular, or no more", async () => {
    for (const next of [{ t: "cancel" }, { t: "invite" }, { t: "ask", id: "b2" }, { t: "join", code: "AAKKKKK" }] satisfies ClientMessage[]) {
      const link = among(3);
      turnAway();
      letIn();
      link.pace(true);
      link.say({ t: "quick" });
      link.say(next);
      const tries = Wire.made.length;
      await vi.advanceTimersByTimeAsync(30_000);
      expect(Wire.made.length, next.t).toBe(tries);
      link.close();
    }
  });

  it("begins with the hall that knows it when the phone has woken without a line", async () => {
    const link = among(3);
    turnAway();
    letIn();
    now().onclose?.({ code: 1006 });
    await tried(20_000);
    link.wake();
    expect(hall()).toBe(1);
  });
});
