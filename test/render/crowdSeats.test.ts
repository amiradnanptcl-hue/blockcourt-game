// Who sits where in the arena.
import { describe, expect, it } from "vitest";
import { COURTSIDE, LOWER, PIECES, planSeats, rowAt, UPPER } from "../../src/render/arenaPlan";
import { type Fan, planCrowd, Side, Worn } from "../../src/render/crowdSeats";
import { FANS, PEOPLE } from "../../src/render/crowdSheet";

const blocks = planCrowd();
const everyone: Fan[] = blocks.flat();
const stands = everyone.filter((f) => f.y > 0);
const floor = everyone.filter((f) => f.y === 0);
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

describe("the people in the arena", () => {
  it("is the same crowd every time", () => {
    expect(planCrowd()).toEqual(blocks);
  });

  it("nearly fills the house, and the good seats best", () => {
    const seats = planSeats(LOWER).length + planSeats(UPPER).length;
    expect(stands.length / seats).toBeGreaterThan(0.85);
    expect(stands.length / seats).toBeLessThan(0.97);
    const high = rowAt(UPPER, 0).y - 0.01;
    const share = (deck: typeof LOWER, up: boolean): number => stands.filter((f) => f.y > high === up).length / planSeats(deck).length;
    expect(share(LOWER, false)).toBeGreaterThan(share(UPPER, true) + 0.05);
  });

  it("has someone in every chair on the floor, and coaches on their feet by the benches", () => {
    for (const c of COURTSIDE) expect(floor.filter((f) => Math.hypot(f.x - c.x, f.z - c.z) < 0.2)).toHaveLength(1);
    const coaches = floor.filter((f) => f.side === Side.Coach);
    expect(coaches).toHaveLength(2);
    expect(coaches.map((c) => Math.sign(c.z)).sort()).toEqual([-1, 1]);
    // Off the court, whoever runs past.
    for (const c of coaches) expect(Math.abs(c.x)).toBeGreaterThan(8.2);
  });

  it("puts the first team's bench at +z and the second's at -z", () => {
    const first = floor.filter((f) => f.side === Side.First);
    const second = floor.filter((f) => f.side === Side.Second);
    expect(first).toHaveLength(9);
    expect(second).toHaveLength(9);
    expect(Math.min(...first.map((f) => f.z))).toBeGreaterThan(0);
    expect(Math.max(...second.map((f) => f.z))).toBeLessThan(0);
  });

  it("gives the visitors one corner of their own, and the rest to the home side", () => {
    const away = stands.filter((f) => f.side === Side.Away);
    expect(away.length / stands.length).toBeGreaterThan(0.04);
    expect(away.length / stands.length).toBeLessThan(0.15);
    const x = mean(away.map((f) => f.x));
    const z = mean(away.map((f) => f.z));
    for (const f of away) expect(Math.hypot(f.x - x, f.z - z)).toBeLessThan(15);
    // Nobody else's fans sit among them.
    const near = stands.filter((f) => Math.hypot(f.x - x, f.z - z) < 3);
    expect(near.length).toBeGreaterThan(5);
    for (const f of near) expect(f.side).toBe(Side.Away);
  });

  it("comes in the colours of whoever plays: near half of the home side, and all of the visitors", () => {
    const dressed = (of: Fan[]): number => of.filter((f) => typeof f.shirt === "number").length / of.length;
    const home = everyone.filter((f) => f.side === Side.Home);
    expect(dressed(home)).toBeGreaterThan(0.4);
    expect(dressed(home)).toBeLessThan(0.6);
    expect(dressed(everyone.filter((f) => f.side === Side.Away))).toBe(1);
    expect(dressed(everyone.filter((f) => f.side === Side.Staff || f.side === Side.Coach))).toBe(0);
    const shades = new Set(everyone.map((f) => f.shirt).filter((s) => typeof s === "number"));
    expect([...shades].sort()).toEqual(Object.values(Worn));
    // Nobody is in a colour of their own that says more than the team's does.
    for (const f of home) {
      if (typeof f.shirt === "number") continue;
      const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt((f.shirt as string).slice(at, at + 2), 16)) as [number, number, number];
      expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(100);
    }
  });

  it("never sits the same person near themselves in a row", () => {
    for (const block of blocks) {
      for (let i = 1; i < block.length; i++) {
        for (let k = Math.max(0, i - 4); k < i; k++) {
          const a = block[k]!;
          const b = block[i]!;
          if (Math.hypot(a.x - b.x, a.z - b.z) < 2.2 && a.y === b.y) expect(a.person).not.toBe(b.person);
        }
      }
    }
  });

  it("keeps the two in suits for the coaches, who are not the same person, and for the table", () => {
    for (const f of everyone) {
      expect(f.person).toBeGreaterThanOrEqual(0);
      expect(f.person).toBeLessThan(PEOPLE);
      if (f.side === Side.Coach) expect(f.person).toBeGreaterThanOrEqual(FANS);
      else if (f.side !== Side.Staff) expect(f.person).toBeLessThan(FANS);
    }
    const coaches = everyone.filter((f) => f.side === Side.Coach);
    expect(new Set(coaches.map((c) => c.person)).size).toBe(coaches.length);
  });

  it("is darker the farther from the court it sits", () => {
    const by = (test: (f: Fan) => boolean): number => mean(everyone.filter(test).map((f) => f.light));
    const front = by((f) => f.y > 0 && f.y < 2);
    const back = by((f) => f.y > 5 && f.y < 8);
    const top = by((f) => f.y > 15);
    expect(front).toBeGreaterThan(back * 1.4);
    expect(back).toBeGreaterThan(top);
    for (const f of everyone) {
      expect(f.light).toBeGreaterThan(0.02);
      expect(f.light).toBeLessThanOrEqual(1);
      expect(f.turn).toBeGreaterThanOrEqual(0);
      expect(f.turn).toBeLessThan(1);
    }
  });

  it("is drawn in a few pieces, each in one place, nearest the court first", () => {
    expect(blocks.length).toBeLessThanOrEqual(PIECES.length);
    for (const block of blocks) {
      expect(block.length).toBeGreaterThan(100);
      for (let i = 1; i < block.length; i++) expect(block[i]!.y).toBeGreaterThanOrEqual(block[i - 1]!.y - 1e-9);
    }
  });
});
