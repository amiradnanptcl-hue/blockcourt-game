// What drives past the street court: cars that keep to their lanes, stop for the lights and for one
// another, and a train now and then. All of it is only to look at, and none of it is in the simulation.
import { describe, expect, it } from "vitest";
import { AVENUE, CROSS, LANES, RAILWAY } from "../../src/render/streetPlan";
import { Lamp, lampsAt, Traffic, trainAt, TRAIN_CARS, CYCLE } from "../../src/render/streetTraffic";

const DT = 1 / 60;

function watch(seconds: number, each: (t: Traffic, at: number) => void): Traffic {
  const traffic = new Traffic();
  for (let i = 0; i < seconds * 60; i++) {
    traffic.update(DT);
    each(traffic, i * DT);
  }
  return traffic;
}

describe("the lights at the avenue", () => {
  it("never let both roads go, and always show each of them one lamp", () => {
    let street = 0;
    let avenue = 0;
    for (let t = 0; t < 2 * CYCLE; t += 0.05) {
      const [a, b] = lampsAt(t);
      expect(a === Lamp.Red || b === Lamp.Red, `at ${t.toFixed(2)} s`).toBe(true);
      if (a === Lamp.Green) street++;
      if (b === Lamp.Green) avenue++;
    }
    expect(street).toBeGreaterThan(avenue);
    expect(avenue).toBeGreaterThan(60);
  });
});

describe("the traffic", () => {
  it("stays on the roads it was given, in its own lane", () => {
    watch(120, (traffic) => {
      for (const c of traffic.cars) {
        if (!c.on) continue;
        const z = Math.abs(c.z);
        const crossing = z > CROSS.kerb && z < CROSS.far;
        const avenue = Math.abs(c.x) < AVENUE.road && c.z < -CROSS.kerb;
        expect(crossing || avenue, `${c.x.toFixed(1)}, ${c.z.toFixed(1)}`).toBe(true);
        expect(Math.hypot(c.dx, c.dz)).toBeCloseTo(1, 3);
        // Going straight along a street it is on the right-hand side of it.
        if (Math.abs(c.dx) > 0.9999) expect(c.z).toBeCloseTo(c.dx > 0 ? (c.z < 0 ? LANES.north.east : LANES.south.east) : c.z < 0 ? LANES.north.west : LANES.south.west, 1);
      }
    });
  });

  it("never runs into the car in front", () => {
    watch(180, (traffic) => {
      const on = traffic.cars.filter((c) => c.on);
      for (const a of on) {
        for (const b of on) {
          if (a === b) continue;
          const ahead = (b.x - a.x) * a.dx + (b.z - a.z) * a.dz;
          const side = Math.abs((b.x - a.x) * -a.dz + (b.z - a.z) * a.dx);
          if (side < 1.4 && ahead > 0) expect(ahead, `${a.x}, ${a.z} and ${b.x}, ${b.z}`).toBeGreaterThan((a.long + b.long) / 2 + 0.2);
        }
      }
    });
  });

  it("waits at a red light, and goes when it is green", () => {
    let waited = 0;
    let through = 0;
    const before = new Map<number, number>();
    watch(150, (traffic, at) => {
      const [street] = lampsAt(at + DT);
      traffic.cars.forEach((c, i) => {
        if (!c.on || Math.abs(c.dx) < 0.999 || c.z > 0) return before.delete(i);
        // The nose passing the line it has to stop at.
        const nose = c.x * Math.sign(c.dx) + c.long / 2;
        const line = -8.6;
        const was = before.get(i);
        if (was !== undefined && was < line && nose >= line) {
          through++;
          expect(street, "went on red").not.toBe(Lamp.Red);
        }
        if (nose < line && nose > line - 2 && c.v < 0.1) waited++;
        before.set(i, nose);
      });
    });
    expect(through).toBeGreaterThan(4);
    expect(waited).toBeGreaterThan(60);
  });

  it("makes nothing new while it runs", () => {
    const traffic = new Traffic();
    const cars = traffic.cars;
    const first = cars[0];
    for (let i = 0; i < 600; i++) traffic.update(DT);
    expect(traffic.cars).toBe(cars);
    expect(traffic.cars[0]).toBe(first);
  });
});

describe("the train", () => {
  it("comes by now and then, one way and the other, and is out of sight in between", () => {
    const seen = new Set<number>();
    let away = 0;
    for (let t = 0; t < 200; t += 0.1) {
      const train = trainAt(t);
      if (!train.on) {
        away++;
        continue;
      }
      seen.add(train.way);
      // All of it is over the street it crosses, or on its way there.
      expect(Math.abs(train.x)).toBeLessThan(RAILWAY.x + TRAIN_CARS * 16);
      expect(train.z).toBeGreaterThan(RAILWAY.z0);
      expect(train.z).toBeLessThan(RAILWAY.z1);
    }
    expect([...seen].sort()).toEqual([-1, 1]);
    expect(away).toBeGreaterThan(600);
  });
});
