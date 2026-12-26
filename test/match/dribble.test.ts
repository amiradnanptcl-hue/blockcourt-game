// The dribble by itself: where the ball is at every step of a bounce, and of a change of hands.
import { describe, expect, it } from "vitest";
import { BALL_RADIUS, GRAVITY, SIM_HZ } from "../../src/sim/constants";
import { CATCH_TICK, crossAt, crossFloor, crossTicks, dribbleAt, PUSH_TICK, type Spot, Style, toFloor } from "../../src/sim/match/dribble";
import { CROSS_COOL, DRIBBLE_TICKS, FOUL_HEIGHT, STEAL_HEIGHT } from "../../src/sim/match/tuning";

const at = (bounce: number, run = 0): Spot => {
  const out = { across: 0, ahead: 0, y: 0 };
  dribbleAt(bounce, run, out);
  return out;
};
const crossing = (from: number, step: number, run = 0, style: number = Style.Front): Spot => {
  const out = { across: 0, ahead: 0, y: 0 };
  crossAt(from, step, run, style, out);
  return out;
};
const gap = (a: Spot, b: Spot): number => Math.hypot(a.across - b.across, a.ahead - b.ahead, a.y - b.y);

describe("one bounce of a dribble", () => {
  it("goes from the floor to the hand and back to the floor", () => {
    expect(at(0).y).toBeCloseTo(BALL_RADIUS, 3);
    expect(at(DRIBBLE_TICKS).y).toBeCloseTo(BALL_RADIUS, 3);
    let high = 0;
    let when = 0;
    for (let b = 0; b <= DRIBBLE_TICKS; b++) {
      expect(at(b).y).toBeGreaterThanOrEqual(BALL_RADIUS - 1e-3);
      if (at(b).y > high) {
        high = at(b).y;
        when = b;
      }
    }
    // Up to the waist, where the hand of a tall player who is upright can stay on it.
    expect(high).toBeGreaterThan(1.05);
    expect(high).toBeLessThan(1.25);
    expect(when).toBeGreaterThan(CATCH_TICK);
    expect(when).toBeLessThan(PUSH_TICK);
    expect(at(CATCH_TICK).y).toBeGreaterThan(0.82);
    expect(at(PUSH_TICK).y).toBeGreaterThan(0.82);
  });

  it("never comes off the floor faster than it went down", () => {
    const down = (at(DRIBBLE_TICKS - 1).y - at(DRIBBLE_TICKS).y) * SIM_HZ;
    const up = (at(1).y - at(0).y) * SIM_HZ;
    expect(up).toBeLessThan(down);
    expect(up).toBeGreaterThan(down * 0.75);
  });

  it("falls and rises as a ball does wherever no hand is on it", () => {
    for (let b = 1; b < DRIBBLE_TICKS; b++) {
      if (b >= CATCH_TICK && b <= PUSH_TICK) continue;
      const bend = (at(b + 1).y - 2 * at(b).y + at(b - 1).y) * SIM_HZ * SIM_HZ;
      expect(bend, `step ${b}`).toBeCloseTo(-GRAVITY, 3);
    }
  });

  it("is met by the hand and pushed down by it without a jerk", () => {
    for (const run of [0, 0.5, 1]) {
      for (let b = 1; b < DRIBBLE_TICKS; b++) {
        const a = at(b - 1, run);
        const c = at(b, run);
        const d = at(b + 1, run);
        for (const k of ["across", "ahead", "y"] as const) {
          const change = Math.abs(d[k] - 2 * c[k] + a[k]) * SIM_HZ;
          expect(change, `${k} at ${b}, running ${run}`).toBeLessThan(0.7);
        }
      }
    }
  });

  it("can be taken for about a quarter of it, and is in the hand for about a third", () => {
    let low = 0;
    let high = 0;
    for (let b = 0; b < DRIBBLE_TICKS; b++) {
      if (at(b).y <= STEAL_HEIGHT) low++;
      if (at(b).y >= FOUL_HEIGHT) high++;
    }
    expect(low / DRIBBLE_TICKS).toBeGreaterThan(0.2);
    expect(low / DRIBBLE_TICKS).toBeLessThan(0.27);
    expect(high / DRIBBLE_TICKS).toBeGreaterThan(0.25);
    expect(high / DRIBBLE_TICKS).toBeLessThan(0.36);
  });

  it("stays beside the foot of a player who stands, and is pushed out ahead of one who runs", () => {
    for (let b = 0; b < DRIBBLE_TICKS; b++) {
      expect(at(b).ahead).toBeLessThan(0.2);
      expect(at(b).across).toBeGreaterThan(0.35);
    }
    // Down in front, and up again by the hip as the runner gets there.
    expect(at(0, 1).ahead).toBeGreaterThan(0.45);
    expect(at(CATCH_TICK, 1).ahead).toBeLessThan(at(0, 1).ahead - 0.2);
    // Never where the legs are.
    for (let b = 0; b < DRIBBLE_TICKS; b++) expect(at(b, 1).across).toBeGreaterThan(0.24);
  });
});

describe("a change of hands", () => {
  const styles = [Style.Front, Style.Legs];

  it("starts from wherever the ball is and ends in the other hand", () => {
    for (const style of styles) {
      for (let b = 0; b < DRIBBLE_TICKS; b++) {
        expect(gap(crossing(b, 0, 0.5, style), at(b, 0.5)), `from ${b}`).toBeLessThan(1e-6);
        const end = crossing(b, crossTicks(b), 0.5, style);
        const there = at(CATCH_TICK, 0.5);
        expect(gap(end, { ...there, across: -there.across }), `from ${b}`).toBeLessThan(1e-6);
      }
    }
  });

  it("puts the ball on the floor once, between the hands, and never through it", () => {
    for (const style of styles) {
      for (let b = 0; b < DRIBBLE_TICKS; b++) {
        const n = crossTicks(b);
        const floor = crossFloor(b);
        expect(floor).toBeGreaterThan(0);
        expect(floor).toBeLessThan(n);
        expect(crossing(b, floor, 0, style).y, `from ${b}`).toBeCloseTo(BALL_RADIUS, 6);
        for (let e = 1; e <= n; e++) {
          expect(crossing(b, e, 0, style).y).toBeGreaterThanOrEqual(BALL_RADIUS - 1e-6);
          // Quick, but a ball: under nine metres a second at every moment.
          expect(gap(crossing(b, e, 0, style), crossing(b, e - 1, 0, style)) * SIM_HZ, `from ${b}, step ${e}`).toBeLessThan(9);
        }
      }
    }
  });

  it("says how long until the ball is next on the floor, for a hand that means to be there", () => {
    expect(toFloor(0, 0)).toBe(0);
    expect(toFloor(DRIBBLE_TICKS - 9, 0)).toBe(9);
    for (const b of [3, 30, 65]) {
      const n = crossTicks(b);
      expect(toFloor(b, n)).toBe(crossFloor(b));
      expect(toFloor(b, n - crossFloor(b))).toBe(0);
      // Past the floor, it is the one after that.
      expect(toFloor(b, 5)).toBe(5 + DRIBBLE_TICKS - CATCH_TICK);
    }
  });

  it("is over by the time another is allowed", () => {
    for (let b = 0; b < DRIBBLE_TICKS; b++) {
      expect(crossTicks(b)).toBeLessThanOrEqual(CROSS_COOL);
      expect(crossTicks(b)).toBeGreaterThan(14);
    }
  });

  it("goes out in front of the body, or in under it between the legs", () => {
    const b = CATCH_TICK + 5;
    expect(crossing(b, crossFloor(b), 0, Style.Front).ahead).toBeGreaterThan(0.3);
    expect(crossing(b, crossFloor(b), 0, Style.Legs).ahead).toBeLessThan(0.1);
  });
});
