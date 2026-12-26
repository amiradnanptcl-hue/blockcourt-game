// Reading the floor: who is open, and who is worth a pass.
import { describe, expect, it } from "vitest";
import { HOOP_Z } from "../../src/sim/match/court";
import { openness, pickReceiver, placed } from "../../src/sim/match/read";
import { Court } from "./harness";
import { FIVE_STILL } from "./rules";

/** Five a side with everybody out of the way: the other team's players far from everyone. */
function empty(): Court {
  const c = Court.live(FIVE_STILL);
  for (let k = 0; k < 5; k++) {
    c.place(k, -6 + 3 * k, 6);
    c.place(5 + k, -6 + 3 * k, 11);
  }
  return c;
}

describe("being open", () => {
  it("depends on how far off the nearest defender is", () => {
    const c = empty();
    c.place(1, 0, -4);
    const open = openness(c.s, 1);
    expect(open).toBe(1);
    c.place(6, 0, -5.6);
    const guarded = openness(c.s, 1);
    expect(guarded).toBeLessThan(open);
    c.place(6, 0, -4.8);
    expect(openness(c.s, 1)).toBeLessThan(guarded);
  });

  it("is having got past the defender, however close behind", () => {
    const c = empty();
    c.place(1, 0, -7);
    // The same metre away: between player and basket, and trailing.
    c.place(6, 0, -8);
    const front = openness(c.s, 1);
    c.place(6, 0, -6);
    expect(openness(c.s, 1)).toBeGreaterThan(front + 0.4);
  });

  it("sends the pass to the one running clear at the basket", () => {
    const c = empty();
    c.place(0, 5, -7);
    c.give(0);
    // One wide open further out, and one at the ring with its defender behind it.
    c.place(2, 1, -3.5);
    c.place(1, 1, -(HOOP_Z - 1.8));
    c.place(6, 0.6, -(HOOP_Z - 2.9));
    expect(pickReceiver(c.s, 0, 0, 0)).toBe(1);
  });
});

describe("a pass is judged by its length as well", () => {
  it("of two who are just as free and just as near the basket, the nearer gets it", () => {
    const c = empty();
    c.place(0, -6, -3);
    c.give(0);
    c.place(1, 4, -6);
    c.place(2, -4, -6);
    expect(placed(c.s, 0, 2)).toBeGreaterThan(placed(c.s, 0, 1));
    expect(pickReceiver(c.s, 0, 0, 0)).toBe(2);
  });

  it("is not thrown the length of the floor to somebody who is guarded", () => {
    const c = empty();
    c.place(0, 0, 3.5);
    c.give(0);
    // Somebody under the ring with a defender two metres off, and somebody free on the way there.
    c.place(4, 2.5, -(HOOP_Z - 1.5));
    c.place(9, 1, -(HOOP_Z - 1.8));
    c.place(1, -5, -3);
    expect(pickReceiver(c.s, 0, 0, 0)).toBe(1);
  });

  it("but still finds somebody all alone under the ring", () => {
    const c = empty();
    c.place(0, 0, 1);
    c.give(0);
    c.place(4, 2, -(HOOP_Z - 1.5));
    // Nearer, with a defender on them.
    c.place(1, -5, -3);
    c.place(6, -4, -4.2);
    expect(pickReceiver(c.s, 0, 0, 0)).toBe(4);
  });
});
