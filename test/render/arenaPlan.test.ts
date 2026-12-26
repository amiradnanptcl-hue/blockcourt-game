// The arena's measurements: where the stands stand, where people sit in them, and what the
// camera has to stay above. Plain numbers, so they are checked without drawing anything.
import { describe, expect, it } from "vitest";
import { BOARDS, COURTSIDE, FLOOR_X, FLOOR_Z, HEAD_ROOM, LOWER, outset, planSeats, rowAt, standTop, UPPER } from "../../src/render/arenaPlan";
import { HALF_LENGTH, HALF_WIDTH } from "../../src/sim/match/court";

const lower = planSeats(LOWER);
const upper = planSeats(UPPER);

describe("the arena's stands", () => {
  it("leave the court, its apron and the courtside clear", () => {
    expect(FLOOR_X).toBeGreaterThan(HALF_WIDTH + 1.5);
    expect(FLOOR_Z).toBeGreaterThan(HALF_LENGTH + 1.5);
    for (const seat of lower) expect(outset(seat.x, seat.z)).toBeGreaterThan(0);
    for (const row of COURTSIDE) expect(outset(row.x, row.z), "courtside chairs stand on the floor, before the stands").toBeLessThan(-0.3);
  });

  it("rise from the front row to the back, the upper deck above the lower", () => {
    for (const deck of [LOWER, UPPER]) {
      for (let r = 1; r < deck.rows; r++) {
        expect(rowAt(deck, r).y).toBeGreaterThan(rowAt(deck, r - 1).y + 0.25);
        expect(rowAt(deck, r).out).toBeGreaterThan(rowAt(deck, r - 1).out + 0.6);
      }
    }
    expect(rowAt(UPPER, 0).y).toBeGreaterThan(rowAt(LOWER, LOWER.rows - 1).y + 2.2);
  });

  it("let everyone see the near side line over the head in front", () => {
    for (const deck of [LOWER, UPPER]) {
      // From the middle of the long side, straight down to the floor just past the boards.
      const eye = (r: number): { d: number; y: number } => ({ d: rowAt(deck, r).out, y: rowAt(deck, r).y + 1.15 });
      const line = { d: -4.4, y: 0 };
      for (let r = 1; r < deck.rows; r++) {
        const me = eye(r);
        const front = eye(r - 1);
        const over = line.y + ((me.y - line.y) * (front.d - line.d)) / (me.d - line.d);
        expect(over - front.y, `row ${r}`).toBeGreaterThan(0.03);
      }
    }
  });

  it("seat thousands, each on a step, each turned to the court", () => {
    expect(lower.length + upper.length).toBeGreaterThan(6000);
    expect(lower.length + upper.length).toBeLessThan(11000);
    for (const [deck, seats] of [[LOWER, lower], [UPPER, upper]] as const) {
      for (const seat of seats) {
        const row = rowAt(deck, seat.row);
        expect(seat.y).toBeCloseTo(row.y, 5);
        const out = outset(seat.x, seat.z);
        expect(out).toBeGreaterThan(row.out - 0.01);
        expect(out).toBeLessThan(row.out + deck.tread + 0.01);
        // A step forward is a step nearer the court.
        expect(outset(seat.x + Math.sin(seat.facing) * 0.5, seat.z + Math.cos(seat.facing) * 0.5)).toBeCloseTo(out - 0.5, 2);
      }
    }
  });

  it("never seat two people in one place, and leave the aisles open", () => {
    for (const [deck, seats] of [[LOWER, lower], [UPPER, upper]] as const) {
      const rows = new Map<number, typeof seats[number][]>();
      for (const seat of seats) rows.set(seat.row, [...(rows.get(seat.row) ?? []), seat]);
      expect(rows.size).toBe(deck.rows);
      for (const row of rows.values()) {
        let gaps = 0;
        for (let i = 1; i < row.length; i++) {
          const a = row[i - 1]!;
          const b = row[i]!;
          const apart = Math.hypot(a.x - b.x, a.z - b.z);
          expect(apart).toBeGreaterThan(0.46);
          if (apart > 1) gaps++;
        }
        expect(gaps, "aisles down each stand").toBeGreaterThan(16);
      }
    }
  });

  it("say how high the stand is under any place, heads and all", () => {
    expect(standTop(0, 0)).toBe(0);
    expect(standTop(HALF_WIDTH, HALF_LENGTH)).toBe(0);
    for (const seat of [...lower, ...upper]) expect(standTop(seat.x, seat.z)).toBeGreaterThanOrEqual(seat.y + HEAD_ROOM - 1e-6);
  });

  it("put the screens between the floor and the courtside, clear of the basket's base", () => {
    for (const board of BOARDS) {
      for (const [x, z] of [board.from, board.to]) {
        const beyond = Math.max(Math.abs(x) - FLOOR_X, Math.abs(z) - FLOOR_Z);
        expect(beyond).toBeGreaterThan(-0.01);
        expect(beyond).toBeLessThan(1.2);
        if (Math.abs(z) > HALF_LENGTH) expect(Math.abs(x)).toBeGreaterThan(1.1);
      }
    }
  });
});
