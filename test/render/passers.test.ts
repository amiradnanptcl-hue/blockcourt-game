// The people who go about their day round the street court and the beach: where they walk, stand and
// sit. All of it is only to look at, and none of it is in the simulation.
import { statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BEACH_LIFE } from "../../src/render/beachCrowd";
import { BAR, BOARDS, BOAT, KIOSK, TOWER, WALK } from "../../src/render/beachPlaces";
import { SAND_Y, shoreAt, SLAB_X, SLAB_Z } from "../../src/render/beachPlan";
import { Kind, type Life, Passers, stepOf } from "../../src/render/passers";
import { STREET_LIFE } from "../../src/render/streetCrowd";
import { AVENUE, CROSS, LOT, PARKED, ROAD_Y, SIDE } from "../../src/render/streetPlan";
import { BYTES, SHEETS, WALKERS } from "../../src/render/walkersTable";

const MODELS = new URL("../../public/models/", import.meta.url);
const both: readonly (readonly [name: "street" | "beach", life: Life])[] = [
  ["street", STREET_LIFE],
  ["beach", BEACH_LIFE],
];

/** Everybody, a few times a second for so long. */
function watch(life: Life, seconds: number, each: (p: Passers, t: number) => void, every = 0.25): Passers {
  const p = new Passers(life);
  for (let t = 0; t < seconds; t += every) {
    p.update(every);
    each(p, t);
  }
  return p;
}
const place = (p: Passers, i: number): { x: number; y: number; z: number; step: number } => ({ x: p.at[4 * i]!, y: p.at[4 * i + 1]!, z: p.at[4 * i + 2]!, step: p.at[4 * i + 3]! });
const stride = (p: Passers, i: number): number => p.way[4 * i + 2]!;

describe("the walkers' pictures", () => {
  it("are of people from the side, from in front and from behind, and lie on their sheet", () => {
    for (const [name] of both) {
      const [wide, high] = SHEETS[name];
      expect(statSync(new URL(`${name}_walkers.webp`, MODELS)).size).toBe(BYTES[name]);
      const kinds = [0, 0, 0, 0];
      for (const [kind, left, top, w, h, part, hips, middle, reach] of WALKERS[name] as readonly (readonly [number, number, number, number, number, number, number, number, number])[]) {
        kinds[kind]!++;
        expect(left).toBeGreaterThan(0);
        expect(top).toBeGreaterThan(0);
        expect(left + w).toBeLessThan(wide);
        expect(top + h).toBeLessThan(high);
        if (kind === Kind.Sits) continue;
        expect(part).toBeGreaterThan(0.2 * w);
        expect(part).toBeLessThan(0.8 * w);
        expect(hips / h).toBeCloseTo(0.45, 1);
        expect(middle).toBeGreaterThan(0.35 * w);
        expect(middle).toBeLessThan(0.65 * w);
        // Caught at the longest of a stride: near three quarters of a metre from foot to foot.
        if (kind === Kind.Passes) expect(reach).toBeGreaterThan(30);
      }
      expect(kinds[Kind.Passes]).toBeGreaterThan(9);
      expect(kinds[Kind.Comes]).toBe(3);
      expect(kinds[Kind.Goes]).toBe(3);
    }
  });
});

describe.each(both)("the life round the %s", (_name, life) => {
  it("is the same every time, and not too much of it", () => {
    const a = watch(life, 5, () => {});
    const b = watch(life, 5, () => {});
    expect(b.at).toEqual(a.at);
    expect(b.who).toEqual(a.who);
    expect(a.count).toBeGreaterThan(24);
    expect(a.count).toBeLessThan(90);
  });

  it("has people who walk at a walk, and never stand in one another", () => {
    let before: Float32Array | null = null;
    let near = Number.POSITIVE_INFINITY;
    let who = "";
    watch(life, 90, (p) => {
      for (let i = 0; i < p.count; i++) {
        const a = place(p, i);
        if (before) {
          const gone = Math.hypot(a.x - before[4 * i]!, a.z - before[4 * i + 2]!);
          // They go from one end of their line to the other when they come to it.
          if (stride(p, i) === 0) expect(gone).toBe(0);
          else if (gone < 20) expect(gone / 0.25).toBeLessThan(1.9);
        }
        for (let k = i + 1; k < p.count; k++) {
          const apart = Math.hypot(a.x - p.at[4 * k]!, a.z - p.at[4 * k + 2]!);
          if (apart < near) [near, who] = [apart, `${i} and ${k} at ${a.x.toFixed(1)}, ${a.z.toFixed(1)}`];
        }
      }
      before = p.at.slice();
    });
    expect(near, who).toBeGreaterThan(0.38);
  });

  it("puts one foot before the other as fast as they go, so that no foot slides", () => {
    const p = new Passers(life);
    const walks = Array.from({ length: p.count }, (_, i) => i).filter((i) => stride(p, i) > 0);
    expect(walks.length).toBeGreaterThan(16);
    for (const i of walks) {
      const from = place(p, i);
      p.update(0.2);
      const to = place(p, i);
      const gone = Math.hypot(to.x - from.x, to.z - from.z);
      // Somebody who has just begun again at the other end.
      if (gone > 20) continue;
      const steps = (to.step - from.step + 2) % 2;
      // Round a corner the way is a little longer than from one place to the other.
      expect(steps * stepOf(life.place, p.who[4 * i]!, p.who[4 * i + 3]!)).toBeCloseTo(gone, 1);
    }
  });

  it("shows everybody walking the way they go", () => {
    const p = new Passers(life);
    for (let i = 0; i < p.count; i++) {
      if (stride(p, i) === 0) continue;
      const from = place(p, i);
      p.update(0.02);
      const to = place(p, i);
      const gone = Math.hypot(to.x - from.x, to.z - from.z);
      expect(((to.x - from.x) * p.way[4 * i]! + (to.z - from.z) * p.way[4 * i + 1]!) / gone).toBeGreaterThan(0.9);
    }
  });

  it("does not have the same person twice close together", () => {
    watch(
      life,
      40,
      (p) => {
        for (let i = 0; i < p.count; i++)
          for (let k = i + 1; k < p.count; k++) {
            const apart = Math.hypot(p.at[4 * i]! - p.at[4 * k]!, p.at[4 * i + 2]! - p.at[4 * k + 2]!);
            // Two who only stand there show their fronts, and nobody sees those two from the side.
            const still = stride(p, i) === 0;
            if (still !== (stride(p, k) === 0)) continue;
            if (apart < (still ? 2 : 1.2)) expect(p.who[4 * i + (still ? 1 : 0)]).not.toBe(p.who[4 * k + (still ? 1 : 0)]);
          }
      },
      1,
    );
  });
});

describe("the street", () => {
  it("has its people on the pavements: never in the cage, never in a road where cars go, never in a car", () => {
    watch(STREET_LIFE, 150, (p) => {
      for (let i = 0; i < p.count; i++) {
        const { x, y, z } = place(p, i);
        const where = `${x.toFixed(1)}, ${z.toFixed(1)}`;
        expect(Math.abs(x) < LOT.x + 0.15 && Math.abs(z) < LOT.z + 0.15, where).toBe(false);
        const off = Math.abs(z);
        const crossing = off > CROSS.kerb - 0.2 && off < CROSS.far + 0.2;
        expect(crossing, where).toBe(false);
        if (z < -CROSS.far) expect(Math.abs(x) < AVENUE.road + 0.2, where).toBe(false);
        const west = x < SIDE.kerb && x > SIDE.far;
        expect(y).toBeCloseTo(west ? ROAD_Y : 0, 5);
        for (const [cx, cz] of PARKED) expect(Math.hypot(x - cx, z - cz)).toBeGreaterThan(1.2);
      }
    });
  });

  it("goes round what stands on the pavement", () => {
    // The two carts, the bins, the hydrants, the letter boxes, the crates and the posts, as street_set.py puts them,
    // with how far each reaches across and along the street.
    const things = [
      [10.7, -18.2, 1.0, 0.45],
      [-9.0, 18.2, 1.0, 0.45],
      [-9.2, -18.7, 0.2, 0.2],
      [9.6, 18.7, 0.2, 0.2],
      [-14.2, 8, 0.2, 0.2],
      [-11.3, -28.2, 0.35, 0.3],
      [11.2, 28.4, 0.35, 0.3],
      [8.5, -28, 0.25, 0.25],
      [-7.9, -18.4, 0.25, 0.25],
      [7.4, 18.5, 0.25, 0.25],
      [-14.1, -3.2, 0.25, 0.25],
      [-9.95, -29.3, 0.6, 0.28],
      [1.15, 29.4, 0.6, 0.28],
      [6.6, -28.1, 0.15, 0.15],
      [-6.6, -18.7, 0.15, 0.15],
    ] as const;
    watch(STREET_LIFE, 150, (p) => {
      for (let i = 0; i < p.count; i++) {
        const { x, z } = place(p, i);
        // Nobody's middle comes closer than a hand's width to any of it.
        for (const [tx, tz, w, d] of things) expect(Math.max(Math.abs(x - tx) - w, Math.abs(z - tz) - d), `${x.toFixed(2)}, ${z.toFixed(2)} by ${tx}, ${tz}`).toBeGreaterThan(0.08);
      }
    });
  });

  it("shows a few behind either basket at any time, and some who have stopped at the fence to look", () => {
    let least = 99;
    watch(STREET_LIFE, 120, (p) => {
      for (const end of [-1, 1]) {
        let seen = 0;
        for (let i = 0; i < p.count; i++) {
          const { x, z } = place(p, i);
          if (stride(p, i) > 0 && z * end > LOT.z && z * end < 31 && Math.abs(x) < 15) seen++;
        }
        least = Math.min(least, seen);
      }
    });
    expect(least).toBeGreaterThanOrEqual(3);
    const p = new Passers(STREET_LIFE);
    let looks = 0;
    for (let i = 0; i < p.count; i++) {
      const { x, z } = place(p, i);
      if (stride(p, i) === 0 && Math.abs(Math.abs(z) - LOT.z) < 0.6 && Math.abs(x) < LOT.x) {
        // They look at the court.
        expect(p.way[4 * i + 1]! * z).toBeLessThan(0);
        looks++;
      }
    }
    expect(looks).toBeGreaterThanOrEqual(4);
  });
});

describe("the beach", () => {
  it("has its people on the boardwalk and on the sand, with dry feet or nearly, and never on the court or in what stands there", () => {
    watch(BEACH_LIFE, 150, (p) => {
      for (let i = 0; i < p.count; i++) {
        const { x, y, z } = place(p, i);
        const where = `${x.toFixed(1)}, ${z.toFixed(1)}`;
        expect(Math.abs(x) < SLAB_X + 0.4 && Math.abs(z) < SLAB_Z + 0.4, where).toBe(false);
        const planks = z > WALK.from && z < WALK.to;
        expect(y).toBeCloseTo(planks ? WALK.up : SAND_Y, 5);
        expect(z, where).toBeGreaterThan(shoreAt(x) + 0.3);
        expect(x > BAR.x0 && x < BAR.x1 && z > BAR.z0 - 0.6, where).toBe(false);
        expect(x > KIOSK.x0 && x < KIOSK.x1 && z > KIOSK.z0 - 0.2, where).toBe(false);
        expect(Math.abs(x - TOWER.x) < TOWER.half && Math.abs(z - TOWER.z) < TOWER.half, where).toBe(false);
        for (const [bx, bz] of BOARDS) expect(Math.hypot(x - bx, z - bz), where).toBeGreaterThan(0.6);
        expect(Math.hypot(x - BOAT.x, z - BOAT.z), where).toBeGreaterThan(1.4);
      }
    });
  });

  it("has a few along the water at any time, and some who sit on the sand", () => {
    let least = 99;
    watch(BEACH_LIFE, 120, (p) => {
      let seen = 0;
      for (let i = 0; i < p.count; i++) if (stride(p, i) > 0 && place(p, i).z < 0 && Math.abs(place(p, i).x) < 15) seen++;
      least = Math.min(least, seen);
    });
    expect(least).toBeGreaterThanOrEqual(1);
    const p = new Passers(BEACH_LIFE);
    const sitting = Array.from({ length: p.count }, (_, i) => i).filter((i) => WALKERS.beach[p.who[4 * i]!]![0] === Kind.Sits);
    expect(sitting.length).toBeGreaterThanOrEqual(6);
    expect(sitting.length).toBeLessThanOrEqual(12);
  });
});
