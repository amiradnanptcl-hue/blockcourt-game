// Who is watching at the street court, and where they sit and stand.
import { describe, expect, it } from "vitest";
import { type Fan, Side } from "../../src/render/crowdSeats";
import { FANS } from "../../src/render/crowdSheet";
import { planStreetCrowd } from "../../src/render/streetCrowd";
import { BENCHES, LOT, SEATS, SIDE, TABLE } from "../../src/render/streetPlan";

const blocks = planStreetCrowd();
const everyone: Fan[] = blocks.flat();
const inSeats = (f: Fan): number => SEATS.blocks.findIndex((b) => Math.abs(f.z - b.z) < b.wide / 2 && f.x > SEATS.x - 0.1 && f.x < SEATS.x + SEATS.rows * SEATS.deep);
const atFence = (f: Fan): boolean => Math.abs(f.x) < LOT.x && Math.abs(f.z) > LOT.z && Math.abs(f.z) < LOT.z + 0.8;

describe("the people at the street court", () => {
  it("are the same every time, and a crowd without being a hall full", () => {
    expect(planStreetCrowd()).toEqual(blocks);
    expect(everyone.length).toBeGreaterThan(60);
    expect(everyone.length).toBeLessThan(110);
    expect(blocks.length).toBeLessThanOrEqual(3);
  });

  it("fill most of the seats by the wall, with their feet on the row they sit in", () => {
    const seated = everyone.filter((f) => inSeats(f) >= 0);
    const seats = SEATS.blocks.reduce((n, b) => n + SEATS.rows * Math.floor((b.wide - 0.35) / 0.57), 0);
    expect(seated.length / seats).toBeGreaterThan(0.6);
    expect(seated.length / seats).toBeLessThan(0.92);
    for (const f of seated) {
      const row = Math.floor((f.x - SEATS.x) / SEATS.deep);
      expect(f.y).toBeGreaterThanOrEqual(row * SEATS.rise);
      expect(f.y).toBeLessThan(row * SEATS.rise + 0.1);
    }
  });

  it("have elbow room, and nobody is beside themselves", () => {
    for (const block of blocks) {
      block.forEach((a, i) => {
        for (const b of block.slice(i + 1)) {
          const apart = Math.hypot(a.x - b.x, a.z - b.z);
          expect(apart).toBeGreaterThan(0.45);
          if (apart < 0.9 && Math.abs(a.y - b.y) < 0.01) expect(a.person).not.toBe(b.person);
        }
      });
    }
  });

  it("sit on the two benches and at the table, a team at each end", () => {
    const first = everyone.filter((f) => f.side === Side.First);
    const second = everyone.filter((f) => f.side === Side.Second);
    expect(first).toHaveLength(4);
    expect(second).toHaveLength(4);
    for (const f of [...first, ...second]) {
      expect(Math.abs(f.x - BENCHES.x)).toBeLessThan(0.4);
      expect(Math.abs(Math.abs(f.z) - BENCHES.z)).toBeLessThan(BENCHES.long / 2);
    }
    expect(Math.min(...first.map((f) => f.z))).toBeGreaterThan(0);
    expect(Math.max(...second.map((f) => f.z))).toBeLessThan(0);
    const staff = everyone.filter((f) => f.side === Side.Staff);
    expect(staff).toHaveLength(2);
    for (const f of staff) expect(Math.abs(f.z - TABLE.z)).toBeLessThan(TABLE.long / 2);
  });

  it("stand at the fence behind both baskets, outside it, and look in", () => {
    for (const end of [-1, 1]) {
      const here = everyone.filter((f) => atFence(f) && f.z * end > 0);
      expect(here.length).toBeGreaterThanOrEqual(2);
      for (const f of here) {
        expect(f.stands).toBe(true);
        expect(Math.cos(f.facing) * end).toBeLessThan(-0.9);
      }
    }
    // Only they stand: everybody else has something to sit on.
    for (const f of everyone) expect(f.stands === true).toBe(atFence(f));
  });

  it("all look at the court, but those on the steps across the street, who look out over it", () => {
    for (const f of everyone) {
      const far = Math.hypot(f.x, f.z);
      if (f.x < SIDE.far) expect(Math.sin(f.facing)).toBeGreaterThan(0.9);
      else expect((-f.x * Math.sin(f.facing) - f.z * Math.cos(f.facing)) / far).toBeGreaterThan(0.6);
    }
  });

  it("are for both teams, more for the person's own, and none of them has come in a suit", () => {
    const home = everyone.filter((f) => f.side === Side.Home).length;
    const away = everyone.filter((f) => f.side === Side.Away).length;
    expect(away).toBeGreaterThan(8);
    expect(home).toBeGreaterThan(away * 1.5);
    for (const f of everyone) expect(f.person).toBeLessThan(FANS);
  });
});
