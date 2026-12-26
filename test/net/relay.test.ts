// The server's part in one match: it passes inputs on, says which step each one counts at,
// says how far the inputs are final, and marks a phone that has gone quiet as away. It never
// runs the match itself.
import { describe, expect, it } from "vitest";
import { AWAY, commandAway, commandHeld, commandLag, decodeRecord, MAX_LAG, NEUTRAL, packCommand, PASS } from "../../src/sim/match/command";
import { AWAY_AFTER_MS, GRACE, HASH_EVERY, LATE_LIMIT } from "../../src/sim/match/online";
import { type Frame, Kind, writeAt, writeClientInput, writeHash, writeSeal } from "../../src/sim/match/wire";
import { Relay } from "../../server/relay";
import { framesOf } from "./table";

const RIGHT = packCommand(7, 0, false, 0, 0);
const LEFT = packCommand(-7, 0, false, 0, 0);
const DOWN = packCommand(0, 0, true, 0, 0);

/** A relay with what it sent to each phone written down. Time is in milliseconds, and step n is at n / 0.12. */
class Desk {
  readonly got: Frame[][] = [[], []];
  readonly raw: Uint8Array[][] = [[], []];
  readonly relay: Relay;
  private readonly buffer = new Uint8Array(16);
  private readonly view = new DataView(this.buffer.buffer);

  constructor() {
    this.relay = new Relay(0, (slot: number, bytes: Uint8Array): void => {
      this.got[slot]!.push(...framesOf(bytes));
      this.raw[slot]!.push(bytes.slice());
    });
  }

  /** The time at which the server's clock reads step `tick`. */
  static at(tick: number): number {
    return tick / 0.12;
  }

  input(slot: number, seq: number, tick: number, command: number, now: number): void {
    this.relay.receive(slot, this.buffer.subarray(0, writeClientInput(this.view, seq, tick, command)), now);
  }

  reached(slot: number, tick: number, now: number): void {
    this.relay.receive(slot, this.buffer.subarray(0, writeAt(this.view, tick)), now);
  }

  hash(slot: number, tick: number, hash: number, now: number): void {
    this.relay.receive(slot, this.buffer.subarray(0, writeHash(this.view, tick, hash)), now);
  }

  /** Both phones keep saying how far they have got, every 25 ms, from step `from` to step `to`. It arrives `late` ms after. */
  both(from: number, to: number, late = 0): void {
    for (let tick = from; tick <= to; tick += 3) {
      const now = Desk.at(tick) + late;
      this.reached(0, tick, now);
      this.reached(1, tick, now);
      this.relay.tick(now);
    }
  }

  inputs(slot: number): Frame[] {
    return this.got[slot]!.filter((f) => f.kind === Kind.ServerInput);
  }

  last(slot: number, kind: number): Frame | undefined {
    return this.got[slot]!.filter((f) => f.kind === kind).at(-1);
  }
}

describe("passing inputs on", () => {
  it("sends an input to both phones, with whose it is and the step it counts at", () => {
    const d = new Desk();
    d.input(0, 1, 30, RIGHT, Desk.at(30));
    d.both(33, 45);
    for (const slot of [0, 1]) expect(d.inputs(slot)).toEqual([{ kind: Kind.ServerInput, slot: 0, seq: 1, tick: 30, command: RIGHT, hash: 0, every: 0 }]);
    expect(d.relay.record.read(0, 30)).toBe(RIGHT);
    expect(d.relay.record.read(0, 29)).toBe(NEUTRAL);
  });

  it("sends it to the other person's phone at once, and back to the one it came from with the next word to that", () => {
    const d = new Desk();
    d.both(0, 27);
    const heard = d.raw.map((messages) => messages.length);
    d.input(0, 1, 30, RIGHT, Desk.at(30));
    expect(d.inputs(1)).toHaveLength(1);
    // That phone has shown it at that step already: a message to say so would tell it nothing new.
    expect(d.inputs(0)).toHaveLength(0);
    expect(d.raw[0]!.length).toBe(heard[0]);
    // But it is told before the step is called final.
    d.both(33, 48);
    const kinds = d.got[0]!.filter((f) => f.kind === Kind.ServerInput || (f.kind === Kind.Seal && f.tick >= 30)).map((f) => f.kind);
    expect(kinds[0]).toBe(Kind.ServerInput);
    expect(kinds[1]).toBe(Kind.Seal);
  });

  it("never lets a phone mark anyone as away", () => {
    const d = new Desk();
    d.input(1, 1, 10, RIGHT | AWAY, Desk.at(10));
    expect(d.inputs(0)[0]!.command).toBe(RIGHT);
    expect(commandAway(d.relay.record.read(1, 10))).toBe(false);
  });

  it("takes no notice of a frame that is malformed or is not a phone's to send", () => {
    const d = new Desk();
    const view = new DataView(new ArrayBuffer(16));
    d.relay.receive(0, new Uint8Array([Kind.ClientInput, 1, 2]), 5);
    d.relay.receive(0, new Uint8Array(view.buffer, 0, writeSeal(view, 9000, 1)), 5);
    d.relay.receive(0, new Uint8Array(0), 5);
    expect(d.got[0]).toEqual([]);
    expect(d.relay.sealed).toBe(-1);
  });

  it("never puts an input before the first step", () => {
    const d = new Desk();
    // Half a second before the start: too early to mean anything.
    d.input(0, 1, 0, RIGHT, -1500);
    expect(d.inputs(1)).toEqual([]);
    expect(d.last(0, Kind.Late)).toMatchObject({ seq: 1 });
    // Just before it: it counts from step 0.
    d.input(0, 2, 0, RIGHT, -100);
    expect(d.inputs(1)).toHaveLength(1);
    expect(d.inputs(1)[0]!.tick).toBe(0);
    expect(d.relay.sealed).toBe(-1);
  });

  it("is not led into the future by a phone that says more than there are steps for", () => {
    const d = new Desk();
    d.both(0, 100);
    for (let i = 0; i < 1000; i++) d.input(0, i + 1, 100, i % 2 === 0 ? RIGHT : NEUTRAL, Desk.at(100));
    // Each of them would have counted at a step of its own, more than eight seconds on.
    const steps = d.inputs(1).map((f) => f.tick);
    expect(Math.max(...steps)).toBeLessThan(100 + 121);
    expect(d.relay.record.count(0)).toBeLessThan(125);
    // The phone is told of all the others that they came to nothing.
    d.both(101, 110);
    expect(d.last(0, Kind.Late)).toMatchObject({ seq: 1000 });
  });

  it("says whether what it was handed is a phone's to send", () => {
    const d = new Desk();
    const view = new DataView(new ArrayBuffer(16));
    const bytes = (n: number): Uint8Array => new Uint8Array(view.buffer, 0, n);
    expect(d.relay.receive(0, bytes(writeAt(view, 3)), 25)).toBe(true);
    expect(d.relay.receive(0, bytes(writeSeal(view, 9000, 1)), 25)).toBe(false);
    expect(d.relay.receive(0, bytes(3), 25)).toBe(false);
  });

  it("does not let a phone claim a step far in the future", () => {
    const d = new Desk();
    d.input(0, 1, 90_000, RIGHT, Desk.at(100));
    expect(d.inputs(1)[0]!.tick).toBeLessThan(100 + 121);
    d.reached(0, 90_000, Desk.at(100));
    d.reached(1, 90_000, Desk.at(100));
    expect(d.relay.sealed).toBeLessThan(100 + 121);
  });
});

describe("how far the inputs are final", () => {
  it("is as far as both phones have said all they have to say", () => {
    const d = new Desk();
    d.reached(0, 40, Desk.at(40));
    expect(d.relay.sealed).toBeLessThan(39);
    d.reached(1, 37, Desk.at(40));
    expect(d.relay.sealed).toBe(36);
    expect(d.last(0, Kind.Seal)!.tick).toBe(36);
    expect(d.last(1, Kind.Seal)!.tick).toBe(36);
  });

  it("is said no more often than it is of use, and with it that the server need hear from a phone ten times a second", () => {
    const word = (late: number): { every: number; seals: number } => {
      const d = new Desk();
      d.both(0, 960, late);
      const from = d.got[0]!.length;
      d.both(963, 1200, late);
      const seals = d.got[0]!.slice(from).filter((f) => f.kind === Kind.Seal);
      return { every: seals.at(-1)!.every, seals: seals.length };
    };
    // Two seconds in which each phone spoke eighty times. On a quick line the steps are final long before a phone has to know.
    expect(word(5).every).toBe(12);
    expect(word(5).seals).toBeLessThanOrEqual(21);
    // On a long one they become final by the server's clock, and a phone wants to know as soon as they are.
    expect(word(120).every).toBe(12);
    expect(word(120).seals).toBeGreaterThan(70);
  });

  it("does not wait for a slow phone for long", () => {
    const d = new Desk();
    d.reached(0, 240, Desk.at(240));
    d.relay.tick(Desk.at(240));
    // Phone 1 has said nothing. The steps are final a moment after their time all the same.
    expect(d.relay.sealed).toBe(240 - GRACE);
    d.relay.tick(Desk.at(300));
    expect(d.relay.sealed).toBe(300 - GRACE);
    expect(d.relay.away).toEqual([false, false]);
  });

  it("never goes back", () => {
    const d = new Desk();
    d.both(0, 300);
    const sealed = d.relay.sealed;
    d.reached(0, 10, Desk.at(300));
    d.relay.tick(Desk.at(200));
    expect(d.relay.sealed).toBe(sealed);
  });
});

describe("an input that arrives after its step is final", () => {
  it("counts at the first step that is not, and the phone is told where", () => {
    const d = new Desk();
    d.both(0, 300);
    const sealed = d.relay.sealed;
    d.input(1, 1, sealed - 8, RIGHT, Desk.at(300));
    // At once, both of them: it was shown at another step than it counts at.
    const [echo] = d.inputs(1);
    expect(echo).toMatchObject({ slot: 1, seq: 1, tick: sealed + 1, command: RIGHT });
    expect(d.inputs(0)[0]).toEqual(echo);
  });

  it("keeps its order, so a pass that arrives late with what followed it is still a pass", () => {
    const d = new Desk();
    d.both(0, 300);
    const sealed = d.relay.sealed;
    d.input(1, 1, sealed - 8, packCommand(7, 0, false, PASS, 0), Desk.at(300));
    d.input(1, 2, sealed - 7, RIGHT, Desk.at(300));
    d.input(1, 3, sealed - 2, LEFT, Desk.at(300));
    expect(d.inputs(0).map((f) => f.tick)).toEqual([sealed + 1, sealed + 2, sealed + 3]);
    expect(d.relay.record.read(1, sealed + 1)).toBe(packCommand(7, 0, false, PASS, 0));
    expect(d.relay.record.read(1, sealed + 3)).toBe(LEFT);
  });

  it("is not acted out when it is far too late, but the thumbs end where they were left", () => {
    const d = new Desk();
    d.both(0, 600);
    // Phone 1's line stalls. What it did in the meantime arrives all at once, long after.
    for (let tick = 603; tick <= 900; tick += 3) {
      d.reached(0, tick, Desk.at(tick));
      d.relay.tick(Desk.at(tick));
    }
    const now = Desk.at(900);
    const before = d.inputs(0).length;
    d.input(1, 7, 640, DOWN, now);
    d.input(1, 8, 660, NEUTRAL, now);
    d.input(1, 9, 700, packCommand(0, 7, false, 1, 0), now);
    expect(900 - GRACE - 700).toBeGreaterThan(LATE_LIMIT);
    // Nothing is passed on: a shot from two seconds ago is not taken now.
    expect(d.inputs(0).length).toBe(before);
    expect(d.last(1, Kind.Late)).toMatchObject({ seq: 9 });
    // Then the phone is heard from in the present.
    const sealed = d.relay.sealed;
    d.reached(1, 898, now);
    const fresh = d.inputs(0).slice(before);
    expect(fresh).toHaveLength(1);
    expect(fresh[0]).toMatchObject({ slot: 1, seq: 9, tick: sealed + 1, command: packCommand(0, 7, false, 0, 0) });
  });
});

describe("a button that is heard of late", () => {
  const press = (lag: number): number => packCommand(3, 0, true, 0, lag);
  const letGo = (lag: number): number => packCommand(3, 0, false, 0, lag);

  it("is judged by when the thumb moved: a good release is still one on a bad line", () => {
    const d = new Desk();
    d.both(0, 300);
    const sealed = d.relay.sealed;
    // Pressed in good time, and let go when the line had a bad moment.
    d.input(1, 1, sealed + 1, press(2), Desk.at(300));
    d.both(303, 390);
    const later = d.relay.sealed;
    d.input(1, 2, later - 6, letGo(1), Desk.at(390));
    const [down, up] = d.inputs(0);
    expect(down).toMatchObject({ tick: sealed + 1, command: press(2) });
    // It counts seven steps after it was given, and says so.
    expect(up).toMatchObject({ tick: later + 1, command: letGo(1 + 7) });
  });

  it("is not put further back than the game looks", () => {
    const d = new Desk();
    d.both(0, 300);
    d.input(1, 1, d.relay.sealed - 30, press(0), Desk.at(300));
    expect(d.inputs(0)[0]!.command).toBe(press(MAX_LAG));
  });

  it("is told from a stick that moves, which counts from when it is heard", () => {
    const d = new Desk();
    d.both(0, 300);
    d.input(1, 1, d.relay.sealed - 8, RIGHT, Desk.at(300));
    d.input(1, 2, d.relay.sealed - 7, DOWN, Desk.at(300));
    d.input(1, 3, d.relay.sealed - 6, packCommand(5, 5, true, 0, 0), Desk.at(300));
    const lags = d.inputs(0).map((f) => commandLag(f.command));
    expect(lags[0]).toBe(0);
    expect(lags[1]).toBe(9);
    // The button has not changed since. What it carries of the last time is no matter.
    expect(commandHeld(d.inputs(0)[2]!.command)).toBe(true);
  });
});

describe("a phone that goes quiet", () => {
  it("is marked as away after three seconds, from the first step that is not final", () => {
    const d = new Desk();
    d.both(0, 240);
    d.input(1, 1, 240, RIGHT, Desk.at(240));
    const quietFrom = Desk.at(240);
    let tick = 243;
    for (; Desk.at(tick) < quietFrom + AWAY_AFTER_MS - 30; tick += 3) {
      d.reached(0, tick, Desk.at(tick));
      d.relay.tick(Desk.at(tick));
    }
    expect(d.relay.away).toEqual([false, false]);
    // Until then the other phone is not held up, and the quiet one carries on as it was.
    expect(d.relay.sealed).toBeGreaterThan(tick - 3 - GRACE - 1);
    expect(d.relay.record.read(1, d.relay.sealed)).toBe(RIGHT);
    for (; Desk.at(tick) < quietFrom + AWAY_AFTER_MS + 60; tick += 3) {
      d.reached(0, tick, Desk.at(tick));
      d.relay.tick(Desk.at(tick));
    }
    expect(d.relay.away).toEqual([false, true]);
    const mark = d.inputs(0).at(-1)!;
    expect(mark).toMatchObject({ slot: 1, seq: 0, command: NEUTRAL | AWAY });
    expect(mark.tick).toBeGreaterThan(240 + 0.12 * AWAY_AFTER_MS - GRACE - 8);
    expect(commandAway(d.relay.record.read(1, mark.tick))).toBe(true);
    expect(commandAway(d.relay.record.read(1, mark.tick - 1))).toBe(false);
    // With one phone away, the other's word is enough.
    d.reached(0, tick + 40, Desk.at(tick + 40));
    expect(d.relay.sealed).toBe(tick + 39);
  });

  it("is back from the step it is heard from again, with its thumbs where it left them", () => {
    const d = new Desk();
    d.both(0, 240);
    d.input(1, 1, 240, RIGHT, Desk.at(240));
    for (let tick = 243; tick <= 900; tick += 3) {
      d.reached(0, tick, Desk.at(tick));
      d.relay.tick(Desk.at(tick));
    }
    expect(d.relay.away[1]).toBe(true);
    d.reached(1, 900, Desk.at(900));
    expect(d.relay.away[1]).toBe(false);
    const back = d.inputs(0).at(-1)!;
    expect(back).toMatchObject({ slot: 1, command: RIGHT });
    expect(back.tick).toBeGreaterThan(d.relay.sealed);
    expect(commandAway(d.relay.record.read(1, back.tick))).toBe(false);
  });

  it("is not marked as away before the match has begun", () => {
    const d = new Desk();
    d.relay.tick(-2000);
    d.relay.tick(-10);
    expect(d.relay.away).toEqual([false, false]);
    expect(d.relay.sealed).toBe(-1);
    expect(d.got[0]).toEqual([]);
  });

  it("is not told that a step is final when it comes back before the first, as the other person may be pushing already", () => {
    const d = new Desk();
    d.relay.tick(-1000);
    d.relay.resume(1);
    expect(d.got[1]!.map((f) => f.kind)).toEqual([Kind.Record]);
    d.input(0, 1, 0, RIGHT, -100);
    expect(d.inputs(1)).toHaveLength(1);
  });

  it("gets the whole record and how far it is final when it comes back on a new line", () => {
    const d = new Desk();
    d.both(0, 240);
    d.input(0, 1, 240, RIGHT, Desk.at(240));
    d.input(1, 1, 241, LEFT, Desk.at(241));
    d.both(243, 480);
    d.raw[1]!.length = 0;
    d.got[1]!.length = 0;
    d.relay.resume(1);
    expect(d.got[1]!.map((f) => f.kind)).toEqual([Kind.Record, Kind.Seal]);
    const record = decodeRecord(d.raw[1]![0]!.subarray(1));
    expect(record.read(0, 300)).toBe(RIGHT);
    expect(record.read(1, 300)).toBe(LEFT);
    expect(d.got[1]![1]!.tick).toBe(d.relay.sealed);
  });
});

describe("the two phones' hashes", () => {
  it("are compared step for step, whichever arrives first", () => {
    const d = new Desk();
    d.both(0, 400);
    d.hash(0, HASH_EVERY, 0xabcdef01, Desk.at(400));
    d.hash(1, HASH_EVERY * 2, 0x11111111, Desk.at(400));
    expect(d.relay.agreed).toBe(0);
    d.hash(1, HASH_EVERY, 0xabcdef01, Desk.at(400));
    d.hash(0, HASH_EVERY * 2, 0x11111111, Desk.at(400));
    expect(d.relay.agreed).toBe(2);
    expect(d.relay.voided).toBe(false);
  });

  it("make the match void the moment they differ", () => {
    const d = new Desk();
    d.both(0, 400);
    d.hash(0, HASH_EVERY, 0xabcdef01, Desk.at(400));
    d.hash(1, HASH_EVERY, 0xabcdef02, Desk.at(400));
    expect(d.relay.voided).toBe(true);
  });

  it("are not taken for a step that is not final, or is not one that is checked", () => {
    const d = new Desk();
    d.both(0, 200);
    d.hash(0, HASH_EVERY * 5, 1, Desk.at(200));
    d.hash(1, HASH_EVERY * 5, 2, Desk.at(200));
    d.hash(0, 77, 1, Desk.at(200));
    d.hash(1, 77, 2, Desk.at(200));
    expect(d.relay.voided).toBe(false);
    expect(d.relay.agreed).toBe(0);
  });
});
