// Help for a person's feet in defence. A thumb on glass runs a fraction of a second behind the
// play, and one that has nothing to do comes off the stick. Neither should leave the way to the
// basket open. The help is part of the match, so both phones and the server work it out alike.
import { describe, expect, it } from "vitest";
import { EventType } from "../../src/sim/events";
import { attackSign, HOOP_Z } from "../../src/sim/match/court";
import { BallMode } from "../../src/sim/match/state";
import { Court } from "./harness";
import { HANDS_ON } from "./rules";

const GUIDE = 0.6;

/** Two people. The one on team `on` has the ball seven metres from the basket the other guards, who stands off to one side. */
function facing(guide: number, on = 1): Court {
  const c = Court.live({ ...HANDS_ON, guide }, 3);
  const sign = attackSign(on);
  c.place(on, -1.5 * sign, sign * (HOOP_Z - 7));
  c.give(on);
  c.place(1 - on, 1.5 * sign, sign * (HOOP_Z - 4.5));
  return c;
}

/** How far the guard is from an arm's length goal-side of the ball handler. */
function astray(c: Court, on = 1): number {
  const h = c.player(on);
  const d = c.player(1 - on);
  const hx = -h.x;
  const hz = attackSign(on) * HOOP_Z - h.z;
  const n = Math.hypot(hx, hz);
  return Math.hypot(h.x + (hx / n) * 1.2 - d.x, h.z + (hz / n) * 1.2 - d.z);
}

describe("a person's feet in defence", () => {
  it("with the stick at rest their player gets in front of the ball by itself, and stays there", () => {
    const c = facing(GUIDE);
    c.step(120);
    let worst = astray(c);
    for (const way of [5, -5, 5]) {
      c.stick(1, way, 0);
      for (let k = 0; k < 90; k++) {
        c.step();
        worst = Math.max(worst, astray(c));
      }
    }
    expect(worst).toBeLessThan(1.5);
  });

  it("with no help they stand where they were left", () => {
    const c = facing(0);
    const { x, z } = c.player(0);
    c.step(120);
    expect([c.player(0).x, c.player(0).z]).toEqual([x, z]);
  });

  it("a thumb held a moment too long the right way does not carry them past the place", () => {
    const run = (guide: number): number => {
      const c = facing(guide);
      c.stick(0, -7, -2);
      c.step(140);
      return astray(c);
    };
    expect(run(0)).toBeGreaterThan(1.2);
    expect(run(GUIDE)).toBeLessThan(0.6);
  });

  it("a thumb that points the wrong way for a third of a second loses little ground, one that keeps pushing leaves", () => {
    const c = facing(GUIDE);
    c.step(120);
    c.stick(0, 7, 0);
    c.step(40);
    expect(astray(c)).toBeLessThan(0.9);
    c.step(200);
    expect(astray(c)).toBeGreaterThan(3);
  });

  it("can still step right up to the ball handler", () => {
    const c = facing(GUIDE);
    c.step(120);
    const h = c.player(1);
    for (let k = 0; k < 150; k++) {
      const d = c.player(0);
      const n = Math.hypot(h.x - d.x, h.z - d.z);
      c.stick(0, Math.round((7 * (h.x - d.x)) / n), Math.round((7 * (h.z - d.z)) / n));
      c.step();
    }
    expect(Math.hypot(h.x - c.player(0).x, h.z - c.player(0).z)).toBeLessThan(0.75);
  });

  it("is only for defence: with the ball in hand and the stick at rest they stand still", () => {
    const c = facing(GUIDE);
    const { x, z } = c.player(1);
    c.step(120);
    expect(c.s.holder).toBe(1);
    expect([c.player(1).x, c.player(1).z]).toEqual([x, z]);
  });

  it("leaves the button to the thumb", () => {
    const c = facing(GUIDE);
    c.step(150);
    c.seen.length = 0;
    c.step(240);
    expect(c.saw(EventType.Reach) || c.saw(EventType.Leap)).toBe(false);
    c.tap(0);
    expect(c.saw(EventType.Reach)).toBe(true);
  });

  it("goes after a loose ball with the stick at rest", () => {
    const c = facing(GUIDE);
    const s = c.s;
    c.place(1, -6, 0);
    s.ballMode = BallMode.Loose;
    s.holder = -1;
    s.graceT = 0;
    Object.assign(s.ball, { x: 3, y: 0.12, z: HOOP_Z - 3, vx: 0, vy: 0, vz: 0 });
    expect(c.until(() => s.holder === 0, 240)).toBeLessThan(150);
  });

  it("is the same for the person at either end", () => {
    const run = (on: number): number => {
      const c = facing(GUIDE, on);
      c.stick(1 - on, -7 * attackSign(on), -2 * attackSign(on));
      c.step(90);
      return astray(c, on);
    };
    expect(run(1)).toBeCloseTo(run(0), 9);
  });
});
