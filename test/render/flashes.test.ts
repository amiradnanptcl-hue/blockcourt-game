// The cameras in the stands: who holds one, and where.
import { describe, expect, it } from "vitest";
import { planCrowd, Side } from "../../src/render/crowdSeats";
import { camerasIn } from "../../src/render/flashes";

const crowd = planCrowd();

describe("the cameras in the stands", () => {
  it("are held by fans, and never by a bench, a coach or the table", () => {
    for (const fan of camerasIn(crowd, 160)) expect([Side.Home, Side.Away]).toContain(fan.side);
  });

  it("are spread over every part of the hall, each in a seat of its own", () => {
    const held = camerasIn(crowd, 160);
    expect(held.length).toBe(160);
    expect(new Set(held).size).toBe(160);
    for (const [i, block] of crowd.entries()) {
      const share = held.filter((fan) => block.includes(fan)).length / 160;
      const seats = block.filter((fan) => fan.side === Side.Home || fan.side === Side.Away).length;
      const all = crowd.flat().filter((fan) => fan.side === Side.Home || fan.side === Side.Away).length;
      expect(share, `block ${i}`).toBeCloseTo(seats / all, 1);
    }
  });
});
