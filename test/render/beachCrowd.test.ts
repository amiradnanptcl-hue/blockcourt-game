// Who is watching at the beach, and where they sit.
import { describe, expect, it } from "vitest";
import { planBeachCrowd } from "../../src/render/beachCrowd";
import { BAR, BENCHES, ROW, STANDS, TABLE, WALK } from "../../src/render/beachPlaces";
import { SAND_Y } from "../../src/render/beachPlan";
import { type Fan, Side } from "../../src/render/crowdSeats";
import { FANS } from "../../src/render/crowdSheet";

const blocks = planBeachCrowd();
const everyone: Fan[] = blocks.flat();
const inStand = (f: Fan): number =>
  STANDS.findIndex((s) => {
    const back = s.turn === 0 ? f.z - s.z : f.x - s.x;
    const along = s.turn === 0 ? f.x - s.x : f.z - s.z;
    return back > 0 && back < s.rows * ROW.deep && Math.abs(along) < s.wide / 2;
  });

describe("the people at the beach", () => {
  it("are the same every time, and not too many to draw", () => {
    expect(planBeachCrowd()).toEqual(blocks);
    expect(everyone.length).toBeGreaterThan(110);
    expect(everyone.length).toBeLessThan(220);
    expect(blocks.length).toBeLessThanOrEqual(3);
  });

  it("have their feet on the row they sit in, with the next row's feet behind them", () => {
    const seated = everyone.filter((f) => inStand(f) >= 0);
    expect(seated.length).toBeGreaterThan(100);
    for (const f of seated) {
      const s = STANDS[inStand(f)]!;
      const back = s.turn === 0 ? f.z - s.z : f.x - s.x;
      expect(f.y).toBeCloseTo(SAND_Y + Math.floor(back / ROW.deep) * ROW.rise, 5);
    }
  });

  it("nearly fill the seats behind the basket, which are on the screen half of the time, and leave some free at the side", () => {
    STANDS.forEach((s, i) => {
      const seats = s.rows * Math.floor((s.wide - 0.35) / ROW.apart);
      const share = everyone.filter((f) => inStand(f) === i).length / seats;
      expect(share).toBeLessThan(0.97);
      expect(share).toBeGreaterThan(s.turn === 0 ? 0.85 : 0.6);
    });
  });

  it("have elbow room, and nobody sits beside themselves", () => {
    for (const block of blocks) {
      block.forEach((a, i) => {
        for (const b of block.slice(i + 1)) {
          const apart = Math.hypot(a.x - b.x, a.z - b.z);
          expect(apart).toBeGreaterThan(0.45);
          if (apart < 0.8 && a.y === b.y) expect(a.person).not.toBe(b.person);
        }
      });
    }
  });

  it("all look at the court", () => {
    for (const f of everyone) {
      // The way they face, against the way to the middle of the court.
      const far = Math.hypot(f.x, f.z);
      expect((-f.x * Math.sin(f.facing) - f.z * Math.cos(f.facing)) / far).toBeGreaterThan(0.6);
    }
  });

  it("put the first team's bench at +z and the second's at -z, four to a bench, with the table between them", () => {
    const first = everyone.filter((f) => f.side === Side.First);
    const second = everyone.filter((f) => f.side === Side.Second);
    expect(first).toHaveLength(4);
    expect(second).toHaveLength(4);
    for (const f of [...first, ...second]) {
      expect(Math.abs(f.x - BENCHES.x)).toBeLessThan(0.5);
      expect(Math.abs(Math.abs(f.z) - BENCHES.z)).toBeLessThan(BENCHES.long / 2);
    }
    expect(Math.min(...first.map((f) => f.z))).toBeGreaterThan(0);
    expect(Math.max(...second.map((f) => f.z))).toBeLessThan(0);
    const staff = everyone.filter((f) => f.side === Side.Staff && Math.abs(f.z) < TABLE.long / 2);
    expect(staff).toHaveLength(2);
  });

  it("are for both teams, the person's own more than the other", () => {
    const home = everyone.filter((f) => f.side === Side.Home).length;
    const away = everyone.filter((f) => f.side === Side.Away).length;
    expect(away).toBeGreaterThan(15);
    expect(home).toBeGreaterThan(away * 1.5);
  });

  it("wear the colours of whoever plays: a few of the person's own friends, and all of the other's", () => {
    const dressed = (side: number): number => {
      const of = everyone.filter((f) => f.side === side);
      return of.filter((f) => typeof f.shirt === "number").length / of.length;
    };
    expect(dressed(Side.Home)).toBeGreaterThan(0.15);
    expect(dressed(Side.Home)).toBeLessThan(0.45);
    expect(dressed(Side.Away)).toBe(1);
  });

  it("have some at the bar and somebody on their feet behind it, and nobody has come in a suit", () => {
    const at = everyone.filter((f) => f.x > BAR.x0 && f.x < BAR.x1 && f.z > WALK.from && f.z < BAR.z1);
    expect(at.filter((f) => !f.stands).length).toBeGreaterThanOrEqual(3);
    expect(at.filter((f) => f.stands)).toHaveLength(1);
    for (const f of everyone) expect(f.person).toBeLessThan(FANS);
  });
});
