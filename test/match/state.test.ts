import { describe, expect, it } from "vitest";
import { createBall } from "../../src/sim/ball";
import { SIM_HZ } from "../../src/sim/constants";
import { hashState } from "../../src/sim/hash";
import {
  carried,
  commandHeld,
  commandLag,
  commandMx,
  commandMz,
  commandSwipe,
  decodeRecord,
  encodeRecord,
  InputRecord,
  NEUTRAL,
  packCommand,
  PASS,
  withStick,
} from "../../src/sim/match/command";
import { copyInto } from "../../src/sim/match/copy";
import { attackSign, HALF_LENGTH, HOOP_Z, toHoop, toWorld } from "../../src/sim/match/court";
import { BallMode, createMatch, MatchPhase } from "../../src/sim/match/state";
import { PRACTICE } from "./rules";

describe("a command", () => {
  it("packs the stick, the button, a swipe and the lag into one number and back", () => {
    for (const [mx, mz, held, swipe, lag] of [
      [0, 0, false, 0, 0],
      [-7, 7, true, 0, 15],
      [7, -7, false, 0, 3],
      [3, -2, true, 0, 0],
      [2, 2, true, 1, 0],
      [2, 2, false, -1, 0],
    ] as const) {
      const c = packCommand(mx, mz, held, swipe, lag);
      expect([commandMx(c), commandMz(c), commandHeld(c), commandSwipe(c), commandLag(c)]).toEqual([mx, mz, held, swipe, lag]);
    }
  });

  it("can have its stick moved and keep all the rest", () => {
    const c = packCommand(7, -7, true, PASS, 9);
    expect(withStick(c, -3, 4)).toBe(packCommand(-3, 4, true, PASS, 9));
  });

  it("is neutral when nothing is touched", () => {
    expect([commandMx(NEUTRAL), commandMz(NEUTRAL), commandHeld(NEUTRAL), commandSwipe(NEUTRAL)]).toEqual([0, 0, false, 0]);
  });
});

describe("the input record", () => {
  const a = packCommand(7, 0, false, 0, 0);
  const b = packCommand(7, 0, true, 0, 2);

  it("keeps only the changes, and gives back the command in force at any step", () => {
    const r = new InputRecord(2);
    r.set(0, 5, a);
    r.set(0, 6, a);
    r.set(0, 9, b);
    expect(r.count(0)).toBe(2);
    expect(r.count(1)).toBe(0);
    const seen: number[] = [];
    for (let tick = 0; tick < 12; tick++) seen.push(r.read(0, tick));
    expect(seen).toEqual([NEUTRAL, NEUTRAL, NEUTRAL, NEUTRAL, NEUTRAL, a, a, a, a, b, b, b]);
    expect(r.read(1, 11)).toBe(NEUTRAL);
  });

  it("refuses to go back in time", () => {
    const r = new InputRecord(2);
    r.set(0, 9, a);
    expect(() => r.set(0, 8, b)).toThrow();
  });

  it("counts a swipe or a pass at its own step only, and leaves the stick and button after it", () => {
    const pass = packCommand(7, 0, true, PASS, 2);
    const cross = packCommand(-3, 0, false, -1, 0);
    const r = new InputRecord(2);
    r.set(0, 5, pass);
    r.set(1, 5, cross);
    // Nothing follows, as when a phone drops out straight after a pass.
    expect(r.read(0, 5)).toBe(pass);
    expect([6, 7, 300].map((tick) => r.read(0, tick))).toEqual([b, b, b]);
    expect(commandSwipe(r.read(1, 5))).toBe(-1);
    expect(r.read(1, 6)).toBe(packCommand(-3, 0, false, 0, 0));
    expect(carried(pass)).toBe(b);
    expect(carried(a)).toBe(a);
  });

  it("keeps a swipe that is given again, each at its own step", () => {
    const cross = packCommand(0, 0, false, 1, 0);
    const r = new InputRecord(2);
    r.set(0, 5, cross);
    r.set(0, 6, cross);
    r.set(0, 9, cross);
    expect(r.count(0)).toBe(3);
    expect([5, 6, 7, 8, 9, 10].map((tick) => commandSwipe(r.read(0, tick)))).toEqual([1, 1, 0, 0, 1, 0]);
    const back = decodeRecord(encodeRecord(r));
    expect(back.count(0)).toBe(3);
    expect([5, 6, 7, 8, 9, 10].map((tick) => commandSwipe(back.read(0, tick)))).toEqual([1, 1, 0, 0, 1, 0]);
  });

  it("survives being packed into bytes", () => {
    const r = new InputRecord(2);
    r.set(0, 5, a);
    r.set(0, 400, b);
    r.set(1, 70000, a);
    const back = decodeRecord(encodeRecord(r));
    expect(back.slots).toBe(2);
    for (const slot of [0, 1]) for (const tick of [0, 5, 399, 400, 69999, 70000]) expect(back.read(slot, tick)).toBe(r.read(slot, tick));
    back.rewind();
    expect(back.read(0, 6)).toBe(a);
  });
});

describe("the two hoops", () => {
  it("team 0 attacks up the screen, towards -z, and team 1 the other way", () => {
    expect(attackSign(0)).toBe(-1);
    expect(attackSign(1)).toBe(1);
  });

  it("each see the court the way the ball physics expects: hoop at the origin, court towards +z", () => {
    const ball = createBall();
    ball.x = 1;
    ball.y = 2;
    ball.z = -HOOP_Z;
    ball.vz = 3;
    toHoop(ball, -1);
    expect([ball.x, ball.y, ball.z, ball.vz]).toEqual([1, 2, 0, 3]);
    toWorld(ball, -1);
    expect([ball.x, ball.z, ball.vz]).toEqual([1, -HOOP_Z, 3]);

    ball.z = HOOP_Z - 2;
    ball.vz = -3;
    ball.wx = 5;
    toHoop(ball, 1);
    // Two metres out from the far hoop, moving away from it, seen from that hoop.
    expect([ball.x, ball.z, ball.vz, ball.wx]).toEqual([-1, 2, 3, -5]);
    toWorld(ball, 1);
    expect(ball.x).toBe(1);
    expect(ball.z).toBeCloseTo(HOOP_Z - 2, 12);
  });
});

describe("a new match", () => {
  const s = createMatch(7, PRACTICE);

  it("starts level, in the first half, with the full clocks", () => {
    expect(s.score).toEqual([0, 0]);
    expect(s.half).toBe(1);
    expect(s.clock).toBe(PRACTICE.halfSeconds * SIM_HZ);
    expect(s.shotClock).toBe(PRACTICE.shotClockSeconds * SIM_HZ);
    expect(s.phase).toBe(MatchPhase.Reset);
  });

  it("gives team 0 the ball under its own basket, with the defender near halfway", () => {
    expect(s.offence).toBe(0);
    expect(s.holder).toBe(0);
    expect(s.ballMode).toBe(BallMode.Held);
    // Team 0 defends the +z basket, so that is where it starts.
    expect(s.players[0]!.markZ).toBeGreaterThan(HALF_LENGTH - 4);
    expect(Math.abs(s.players[1]!.markZ)).toBeLessThan(2);
  });

  it("knows which side is the computer", () => {
    expect(s.computer).toEqual([false, true]);
  });
});

describe("saving the state", () => {
  /** Gives every number in the state a different value, so a field that is not copied shows. */
  function scramble(node: Record<string, unknown>, from: number): number {
    let n = from;
    for (const key of Object.keys(node)) {
      const v = node[key];
      if (typeof v === "number") node[key] = ++n;
      else if (typeof v === "boolean") node[key] = n++ % 2 === 0;
      else if (typeof v === "object" && v !== null) n = scramble(v as Record<string, unknown>, n);
    }
    return n;
  }

  it("copies every value into another state and shares nothing with it", () => {
    const a = createMatch(1, PRACTICE);
    const b = createMatch(2, PRACTICE);
    scramble(a as unknown as Record<string, unknown>, 100);
    copyInto(b, a);
    expect(b).toEqual(a);
    expect(hashState(b)).toBe(hashState(a));
    a.players[1]!.x = -5;
    a.score[0] = 99;
    a.ball.vy = 12;
    expect(b.players[1]!.x).not.toBe(-5);
    expect(b.score[0]).not.toBe(99);
    expect(b.ball.vy).not.toBe(12);
  });
});
