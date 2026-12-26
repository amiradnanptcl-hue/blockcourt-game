import { describe, expect, it } from "vitest";
import { createBall, stepBall } from "../src/sim/ball";
import { RIM_HEIGHT } from "../src/sim/constants";
import { createEvents } from "../src/sim/events";
import { bodySpot, type Carry, carried, Kind, launchFinish, leaves, reachAhead, rise, timing } from "../src/sim/finish";
import { aimError, heldBall, IDEAL_TICK, jumpHeight, TAKEOFF_TICK } from "../src/sim/shot";

const KINDS = Object.values(Kind);
const FINISHES = [Kind.Layup, Kind.Dunk, Kind.Slam];
const DUNKS = [Kind.Dunk, Kind.Slam];
const degrees = (a: number) => (a * Math.PI) / 180;

/** Lets a finish go at step `t` with the body `out` metres from the ring at `angle` from straight in front, and follows the ball. */
function finish(kind: Kind, t: number, out: number, angle: number, scale = 1.43) {
  const at: Carry = { f: 0, s: 0, y: 0 };
  carried(kind, leaves(kind, t), at);
  const x = Math.sin(degrees(angle)) * out;
  const z = Math.cos(degrees(angle)) * out;
  const ux = -x / out;
  const uz = -z / out;
  const aim = { along: 0, across: 0 };
  aimError(t - timing(kind).ideal, scale, aim);
  const b = createBall();
  const f = reachAhead(kind, at.f, out);
  launchFinish(b, kind, x + ux * f, at.y, z + uz * f, aim);
  const from = { x: b.x, y: b.y, z: b.z, vy: b.vy };
  const ev = createEvents();
  let top = b.y;
  let steps = 0;
  while (!b.done && steps++ < 480) {
    stepBall(b, ev);
    top = Math.max(top, b.y);
  }
  return { from, top, steps, board: b.touchedBoard, scored: b.scored };
}

describe("the clock of each way of shooting", () => {
  it("runs in order: off the floor, the top, let go, by itself, down, free", () => {
    for (const kind of KINDS) {
      const c = timing(kind);
      expect(c.takeoff).toBeGreaterThan(20);
      expect(c.ideal).toBeGreaterThan(c.takeoff);
      expect(c.auto).toBeGreaterThan(c.ideal);
      expect(c.land).toBeGreaterThan(c.auto);
      expect(c.end).toBeGreaterThan(c.land);
    }
  });

  it("leaves the jump shot exactly as it was", () => {
    const now: Carry = { f: 0, s: 0, y: 0 };
    const was = { f: 0, y: 0 };
    expect(timing(Kind.Jumper).takeoff).toBe(TAKEOFF_TICK);
    expect(timing(Kind.Jumper).ideal).toBe(IDEAL_TICK);
    for (let t = 0; t < 130; t++) {
      expect(rise(Kind.Jumper, t)).toBe(jumpHeight(t));
      carried(Kind.Jumper, t, now);
      heldBall(t, was);
      expect(now.f).toBe(was.f);
      expect(now.y).toBe(was.y);
      expect(now.s).toBe(0);
    }
  });

  it("keeps a free throw's feet on the floor, with the hands of a jump shot", () => {
    const a: Carry = { f: 0, s: 0, y: 0 };
    const b: Carry = { f: 0, s: 0, y: 0 };
    for (let t = 0; t < 130; t++) {
      expect(rise(Kind.Set, t)).toBe(0);
      carried(Kind.Set, t, a);
      carried(Kind.Jumper, t, b);
      expect(a.y).toBeCloseTo(b.y - jumpHeight(t), 12);
      expect(a.f).toBe(b.f);
    }
  });
});

describe("how high each finish goes", () => {
  it("leaves the floor and comes back to it, and nothing else", () => {
    for (const kind of FINISHES) {
      const c = timing(kind);
      expect(rise(kind, c.takeoff)).toBe(0);
      expect(rise(kind, c.takeoff + 3)).toBeGreaterThan(0.05);
      expect(rise(kind, c.land - 3)).toBeGreaterThan(0.05);
      expect(rise(kind, c.land + 1)).toBe(0);
      expect(rise(kind, 0)).toBe(0);
    }
  });

  it("lifts a dunk far over a lay-up, high enough for the ball to go in from above", () => {
    const at: Carry = { f: 0, s: 0, y: 0 };
    for (const kind of DUNKS) {
      expect(rise(kind, timing(kind).ideal)).toBeGreaterThan(rise(Kind.Layup, timing(Kind.Layup).ideal) + 0.4);
      carried(kind, timing(kind).ideal, at);
      expect(at.y).toBeGreaterThan(RIM_HEIGHT + 0.15);
    }
  });

  it("moves without a jolt, through the hang on the ring as well", () => {
    for (const kind of FINISHES) {
      const c = timing(kind);
      let last = 0;
      for (let t = c.takeoff + 1; t < c.land - 1; t++) {
        const speed = rise(kind, t + 1) - rise(kind, t);
        // no faster than the leap itself, and never a sudden change
        expect(Math.abs(speed)).toBeLessThan(0.04);
        if (t > c.takeoff + 1) expect(Math.abs(speed - last)).toBeLessThan(0.0025);
        last = speed;
      }
    }
  });

  it("hangs on the ring for a moment, and then drops", () => {
    for (const kind of DUNKS) {
      const falling = (timing(kind).land - timing(kind).top) / 120;
      const top = rise(kind, timing(kind).top);
      expect(falling).toBeGreaterThan(Math.sqrt((2 * top) / 9.81) + 0.15);
    }
  });
});

describe("when the ball leaves the hand", () => {
  it("is the moment it is let go, but for a dunk not before it is over the ring", () => {
    for (const kind of [Kind.Jumper, Kind.Set, Kind.Layup]) for (const t of [55, 72, 90]) expect(leaves(kind, t)).toBe(t);
    const at: Carry = { f: 0, s: 0, y: 0 };
    for (const kind of DUNKS) {
      const { takeoff, ideal, auto } = timing(kind);
      const over = leaves(kind, takeoff);
      expect(over).toBeLessThanOrEqual(ideal);
      carried(kind, over, at);
      expect(at.y).toBeGreaterThan(RIM_HEIGHT + 0.12);
      expect(at.f).toBeGreaterThan(0.3);
      for (const t of [ideal, ideal + 5, auto]) expect(leaves(kind, t)).toBe(t);
    }
  });
});

describe("where the hands carry the ball", () => {
  it("moves it smoothly, with no jumps", () => {
    const a: Carry = { f: 0, s: 0, y: 0 };
    const b: Carry = { f: 0, s: 0, y: 0 };
    for (const kind of KINDS) {
      for (let t = 0; t < 130; t++) {
        carried(kind, t, a);
        carried(kind, t + 1, b);
        expect(Math.hypot(a.f - b.f, a.s - b.s, a.y - b.y)).toBeLessThan(0.075);
      }
    }
  });
});

describe("a finish let go at the right moment", () => {
  it("lays the ball in from every side of the basket", () => {
    const spot = { x: 0, z: 0 };
    for (let angle = -100; angle <= 100; angle += 5) {
      bodySpot(Kind.Layup, Math.sin(degrees(angle)) * 3, Math.cos(degrees(angle)) * 3, spot);
      const out = Math.hypot(spot.x, spot.z);
      const at = (Math.atan2(spot.x, spot.z) * 180) / Math.PI;
      for (const more of [0, 0.15, 0.3, 0.6]) {
        const f = finish(Kind.Layup, timing(Kind.Layup).ideal, out + more, at);
        expect(f.scored, `from ${angle} degrees, ${(out + more).toFixed(2)} m`).toBe(true);
        expect(f.top).toBeGreaterThan(RIM_HEIGHT + 0.2);
        expect(f.top).toBeLessThan(RIM_HEIGHT + 0.75);
      }
    }
  });

  it("uses the glass from the side, and the front of the ring from straight on", () => {
    const go = (angle: number) => finish(Kind.Layup, timing(Kind.Layup).ideal, 1.2, angle);
    for (const angle of [-55, -45, 45, 55]) expect(go(angle).board, `${angle}`).toBe(true);
    for (const angle of [-10, 0, 10, 95]) expect(go(angle).board, `${angle}`).toBe(false);
  });

  it("throws a dunk down through the ring", () => {
    const spot = { x: 0, z: 0 };
    for (const kind of DUNKS) {
      for (let angle = -90; angle <= 90; angle += 10) {
        bodySpot(kind, Math.sin(degrees(angle)) * 3, Math.cos(degrees(angle)) * 3, spot);
        const at = (Math.atan2(spot.x, spot.z) * 180) / Math.PI;
        for (const more of [-0.1, 0, 0.1]) {
          const f = finish(kind, timing(kind).ideal, Math.hypot(spot.x, spot.z) + more, at);
          expect(f.scored, `${kind} from ${angle} degrees, ${more} out`).toBe(true);
          expect(f.from.vy).toBeLessThan(-1);
          // from the hand to the net in under a fifth of a second
          expect(f.steps).toBeLessThan(24);
        }
      }
    }
  });
});

describe("a finish let go at the wrong moment", () => {
  it("misses, whichever way it is wrong", () => {
    for (const kind of FINISHES) {
      const { takeoff, ideal, auto } = timing(kind);
      const out = kind === Kind.Layup ? 1.2 : 0.45;
      for (const angle of [-50, 0, 50]) {
        // off the floor and let go at once: a lay-up from further out, a dunk still carried to the ring
        expect(finish(kind, takeoff + 2, kind === Kind.Layup ? out + 1 : out, angle).scored, `${kind} at take-off from ${angle}`).toBe(false);
        // held to the end against a hand in the face: half the window
        expect(finish(kind, auto, out, angle, 0.7).scored, `${kind} held too long from ${angle}`).toBe(false);
      }
      expect(auto - ideal).toBeGreaterThan(15);
    }
  });
});

describe("where the body goes to finish", () => {
  const spot = { x: 0, z: 0 };

  it("is on the line from the ring to where the drive began", () => {
    for (const kind of FINISHES) {
      bodySpot(kind, 1.5, 2, spot);
      expect(spot.x / spot.z).toBeCloseTo(1.5 / 2, 6);
      expect(Math.hypot(spot.x, spot.z)).toBeLessThan(1.4);
    }
  });

  it("never ends up behind the glass", () => {
    for (const kind of FINISHES) {
      for (let angle = 90; angle <= 180; angle += 10) {
        bodySpot(kind, Math.sin(degrees(angle)) * 2, Math.cos(degrees(angle)) * 2, spot);
        expect(spot.z).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("is closer to the ring for a dunk than for a lay-up", () => {
    bodySpot(Kind.Layup, 0, 3, spot);
    const lay = spot.z;
    bodySpot(Kind.Dunk, 0, 3, spot);
    expect(spot.z).toBeLessThan(lay - 0.4);
  });
});
