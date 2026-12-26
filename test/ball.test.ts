import { describe, expect, it } from "vitest";
import { type Ball, createBall, launchAt, stepBall } from "../src/sim/ball";
import {
  BACKBOARD_BOUNCE,
  BACKBOARD_FACE_Z,
  BALL_RADIUS,
  DT,
  ENTRY_TAN,
  FLOOR_BOUNCE,
  GRAVITY,
  RIM_HEIGHT,
  RIM_INNER_RADIUS,
  RIM_TUBE_RADIUS,
} from "../src/sim/constants";
import { createEvents, EventType, type SimEvents } from "../src/sim/events";

function ballAt(x: number, y: number, z: number, vx = 0, vy = 0, vz = 0): Ball {
  const b = createBall();
  b.live = true;
  b.x = b.px = x;
  b.y = b.py = y;
  b.z = b.pz = z;
  b.vx = vx;
  b.vy = vy;
  b.vz = vz;
  return b;
}

function run(b: Ball, seconds: number, each?: (b: Ball) => void, ev: SimEvents = createEvents()): SimEvents {
  for (let i = 0; i < seconds * 120; i++) {
    stepBall(b, ev);
    each?.(b);
  }
  return ev;
}

const has = (ev: SimEvents, type: number) => ev.items.slice(0, ev.count).some((e) => e.type === type);

/** Kinetic, spin and height energy per unit mass. A basketball is close to a hollow sphere. */
function energy(b: Ball): number {
  const spin = (2 / 3) * BALL_RADIUS ** 2 * (b.wx ** 2 + b.wy ** 2 + b.wz ** 2);
  return 0.5 * (b.vx ** 2 + b.vy ** 2 + b.vz ** 2 + spin) + GRAVITY * b.y;
}

describe("flight", () => {
  it("follows the exact parabola, not an approximation of it", () => {
    const b = ballAt(3, 5, 6, 1, 4, -2);
    run(b, 0.5);
    expect(b.x).toBeCloseTo(3 + 0.5, 9);
    expect(b.y).toBeCloseTo(5 + 4 * 0.5 - 0.5 * GRAVITY * 0.25, 9);
    expect(b.z).toBeCloseTo(6 - 1, 9);
  });

  it("keeps the previous position for drawing between steps", () => {
    const b = ballAt(3, 5, 6, 1, 0, 0);
    stepBall(b, createEvents());
    expect(b.px).toBe(3);
    expect(b.x).toBeCloseTo(3 + DT, 9);
  });
});

describe("launch", () => {
  for (const [x, z] of [[0, 4.2], [-3, 3.4], [5, 0.3], [0, 7.1]] as const) {
    it(`from (${x}, ${z}) meets the aim point at the chosen entry angle`, () => {
      const b = createBall();
      launchAt(b, x, 2.7, z, 0, 0);
      let missBy = 1;
      for (let i = 0; i < 400 && b.y > 0.5; i++) {
        const { x: x0, y: y0, z: z0, vy } = b;
        stepBall(b, createEvents());
        if (vy < 0 && y0 >= RIM_HEIGHT && b.y < RIM_HEIGHT) {
          const f = (y0 - RIM_HEIGHT) / (y0 - b.y);
          missBy = Math.hypot(x0 + (b.x - x0) * f, z0 + (b.z - z0) * f);
        }
      }
      expect(missBy).toBeLessThan(0.002);
      expect(b.scored).toBe(true);
      expect(b.touchedRim).toBe(false);
    });
  }

  it("enters at the chosen angle", () => {
    const b = createBall();
    launchAt(b, 0, 2.7, 5, 0, 0);
    const horizontal = Math.hypot(b.vx, b.vz);
    while (b.vy > 0 || b.y > RIM_HEIGHT + 0.02) stepBall(b, createEvents());
    expect(-b.vy / horizontal).toBeCloseTo(ENTRY_TAN, 1);
  });

  it("leaves the hand with backspin", () => {
    const b = createBall();
    launchAt(b, 0, 2.7, 5, 0, 0); // travelling towards -z
    expect(b.wx).toBeGreaterThan(5); // the top of the ball moves back towards the shooter
  });
});

describe("floor", () => {
  it("bounces back to the height its bounce value allows", () => {
    const b = ballAt(3, 1.5 + BALL_RADIUS, 5);
    let top = 0;
    let bounced = false;
    run(b, 1.2, () => {
      if (b.vy > 0) bounced = true;
      if (bounced) top = Math.max(top, b.y - BALL_RADIUS);
    });
    expect(top / 1.5).toBeCloseTo(FLOOR_BOUNCE ** 2, 1);
  });

  it("comes to rest on the floor instead of jittering", () => {
    const b = ballAt(3, 1.2, 5, 0.6, 0, 0.2);
    run(b, 14);
    expect(b.y).toBeCloseTo(BALL_RADIUS, 3);
    expect(Math.hypot(b.vx, b.vz)).toBeLessThan(0.05);
  });

  it("reports the bounce with its strength", () => {
    const ev = run(ballAt(3, 1.2, 5), 0.6);
    const e = ev.items.find((i) => i.type === EventType.Floor);
    expect(e?.strength).toBeGreaterThan(4);
  });
});

describe("backboard", () => {
  it("returns a flat hit at its bounce value", () => {
    const b = ballAt(0.5, 3.5, BACKBOARD_FACE_Z + 0.5, 0, 0, -4);
    run(b, 0.2);
    expect(b.vz).toBeCloseTo(4 * BACKBOARD_BOUNCE, 1);
    expect(b.touchedBoard).toBe(true);
  });

  it("never lets a fast ball through", () => {
    const b = ballAt(0.3, 3.3, 2, 0, 1, -16);
    run(b, 0.6, () => expect(b.z).toBeGreaterThan(BACKBOARD_FACE_Z));
  });

  it("lets a ball pass beside it", () => {
    const b = ballAt(1.1, 3.5, 0.5, 0, 2, -6);
    run(b, 0.4);
    expect(b.z).toBeLessThan(BACKBOARD_FACE_Z);
    expect(b.touchedBoard).toBe(false);
  });
});

describe("rim", () => {
  it("lets a centred ball drop through untouched, and counts it once", () => {
    const b = ballAt(0, 4, 0);
    const ev = run(b, 1.5);
    expect(b.scored).toBe(true);
    expect(b.touchedRim).toBe(false);
    expect(ev.items.slice(0, ev.count).filter((e) => e.type === EventType.Score)).toHaveLength(1);
  });

  it("does not count a ball that drops outside the ring", () => {
    const b = ballAt(0.5, 4, 0.3);
    run(b, 1.5);
    expect(b.scored).toBe(false);
  });

  it("does not count a ball thrown up through the net from below", () => {
    const b = ballAt(0, 2.4, 0, 1.6, 5, 0);
    run(b, 1.5);
    expect(b.y).toBeLessThan(RIM_HEIGHT);
    expect(b.scored).toBe(false);
  });

  it("is solid from every side and never adds energy", () => {
    const ringRadius = RIM_INNER_RADIUS + RIM_TUBE_RADIUS;
    for (let i = 0; i < 60; i++) {
      const a = i * 0.7;
      const r = 0.1 + (i % 12) * 0.03;
      const b = ballAt(Math.cos(a) * r, 3.7, Math.sin(a) * r, 0.5, -3, -0.7);
      let before = energy(b);
      run(b, 0.8, () => {
        const flat = Math.hypot(b.x, b.z);
        const gap = Math.hypot(flat - ringRadius, b.y - RIM_HEIGHT) - RIM_TUBE_RADIUS - BALL_RADIUS;
        expect(gap).toBeGreaterThan(-0.012);
        const now = energy(b);
        expect(now).toBeLessThan(before + 0.12);
        before = now;
      });
    }
  });

  it("can bounce a ball out", () => {
    const b = ballAt(0, 4.1, 0.3);
    const ev = run(b, 1.5);
    expect(has(ev, EventType.Rim)).toBe(true);
    expect(b.scored).toBe(false);
  });

  it("shakes free a ball wedged between the rim and the board", () => {
    const b = ballAt(0, 3.35, -0.305);
    run(b, 4);
    expect(b.y).toBeLessThan(2.5);
  });
});

describe("the net", () => {
  /** A ball as it goes through the ring and as it comes out of the net, for a shot from (x, z). */
  const through = (x: number, z: number): { came: number; left: number; flat: number; off: number; took: number } => {
    const b = createBall();
    launchAt(b, x, 2.7, z, 0, 0);
    let came = 0;
    let ticks = 0;
    for (let i = 0; i < 600; i++) {
      stepBall(b, createEvents());
      if (b.vy < 0 && b.y < RIM_HEIGHT) ticks++;
      if (ticks === 1) came = -b.vy;
      if (ticks > 0 && b.y < RIM_HEIGHT - 0.5) break;
    }
    expect(b.scored).toBe(true);
    return { came, left: -b.vy, flat: Math.hypot(b.vx, b.vz), off: Math.hypot(b.x, b.z), took: ticks / 120 };
  };

  it("drops the ball under the ring, wherever the shot came from", () => {
    for (const [x, z] of [[0, 1.8], [-3, 3.4], [5, 0.3], [0, 7.1], [0, 13]] as const) {
      const { flat, off } = through(x, z);
      expect(off, `from ${x}, ${z}`).toBeLessThan(0.1);
      expect(flat, `from ${x}, ${z}`).toBeLessThan(1.3);
    }
  });

  it("takes about half of its speed, and a moment to let it go", () => {
    for (const [x, z] of [[0, 4.2], [0, 7.1], [0, 13]] as const) {
      const { came, left, took } = through(x, z);
      expect(left / came).toBeLessThan(0.65);
      expect(left / came).toBeGreaterThan(0.35);
      expect(took).toBeGreaterThan(0.07);
      expect(took).toBeLessThan(0.2);
    }
  });

  it("never keeps a ball, however softly it falls in", () => {
    const b = ballAt(0.05, RIM_HEIGHT + 0.03, -0.04);
    let ticks = 0;
    run(b, 1, () => {
      if (b.y > RIM_HEIGHT - 0.5) ticks++;
    });
    expect(ticks / 120).toBeLessThan(0.45);
  });

  it("leaves alone a ball that did not go in, and one that is out of it", () => {
    const b = ballAt(-0.7, 2.6, 0.02, 3, 1, 0);
    run(b, 0.3);
    expect(b.x).toBeCloseTo(-0.7 + 0.9, 6);
    const c = ballAt(0, 3.6, 0);
    run(c, 1, () => {
      if (c.y > RIM_HEIGHT - 0.46 || c.y < 1) return;
      const { y, vy } = c;
      const d = { ...c };
      stepBall(d, createEvents());
      expect(d.vy).toBeCloseTo(vy - GRAVITY * DT, 9);
      expect(d.y).toBeLessThan(y);
    });
  });
});

describe("a shot is over", () => {
  it("as soon as it scores", () => {
    const b = ballAt(0, 3.6, 0);
    run(b, 0.6);
    expect(b.done).toBe(true);
  });

  it("once a miss has dropped below the ring, not before", () => {
    const b = ballAt(1.5, 4, 1.5);
    run(b, 0.3);
    expect(b.done).toBe(false);
    run(b, 0.5);
    expect(b.done).toBe(true);
    expect(b.scored).toBe(false);
  });

  it("within a few seconds whatever happens", () => {
    for (let i = 0; i < 40; i++) {
      const b = ballAt(0.01 * i - 0.2, 3.9, -0.3 + 0.015 * i);
      run(b, 4.5);
      expect(b.done).toBe(true);
    }
  });
});
