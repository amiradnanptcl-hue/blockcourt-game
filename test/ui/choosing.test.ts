// Choosing the two teams of a match: the person's own and the computer's, one of the two at a time.
import { describe, expect, it } from "vitest";
import { TEAM_IDS } from "../../src/sim/match/teams";
import { Choosing } from "../../src/ui/choosing";

describe("choosing the teams", () => {
  it("begins with the person's own team", () => {
    const c = new Choosing(["cobras", "rhinos"]);
    expect(c.side).toBe(0);
    expect(c.clubs).toEqual(["cobras", "rhinos"]);
  });

  it("gives a team to the side that is being chosen, and leaves the other alone", () => {
    const c = new Choosing(["cobras", "rhinos"]);
    expect(c.pick("frost")).toBe(true);
    expect(c.clubs).toEqual(["frost", "rhinos"]);
    c.turn(1);
    expect(c.pick("ninjas")).toBe(true);
    expect(c.clubs).toEqual(["frost", "ninjas"]);
  });

  it("stays with a side until somebody turns to the other", () => {
    const c = new Choosing(["cobras", "rhinos"]);
    c.pick("frost");
    c.pick("voltage");
    expect(c.side).toBe(0);
    expect(c.clubs).toEqual(["voltage", "rhinos"]);
  });

  it("says when a team is already there, so that nothing is made of it", () => {
    const c = new Choosing(["cobras", "rhinos"]);
    expect(c.pick("cobras")).toBe(false);
    expect(c.clubs).toEqual(["cobras", "rhinos"]);
  });

  it("swaps the two when a side takes the team the other has: nobody plays against themselves", () => {
    const c = new Choosing(["cobras", "rhinos"]);
    expect(c.pick("rhinos")).toBe(true);
    expect(c.clubs).toEqual(["rhinos", "cobras"]);
    c.turn(1);
    c.pick("rhinos");
    expect(c.clubs).toEqual(["cobras", "rhinos"]);
  });

  it("leaves it to chance: two teams that differ from each other and from what was there", () => {
    let n = 1;
    const chance = (): number => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296);
    const c = new Choosing(["cobras", "rhinos"]);
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const [mine, theirs] = c.clubs;
      c.surprise(chance);
      expect(c.clubs[0]).not.toBe(c.clubs[1]);
      expect(c.clubs[0]).not.toBe(mine);
      expect(c.clubs[1]).not.toBe(theirs);
      c.clubs.forEach((club, side) => seen.add(`${side}${club}`));
    }
    expect(seen.size).toBe(2 * TEAM_IDS.length);
  });

  it("survives a chance of nought and of next to one", () => {
    const c = new Choosing(["cobras", "rhinos"]);
    for (const chance of [0, 0.9999999]) {
      c.surprise(() => chance);
      expect(TEAM_IDS).toContain(c.clubs[0]);
      expect(TEAM_IDS).toContain(c.clubs[1]);
      expect(c.clubs[0]).not.toBe(c.clubs[1]);
    }
  });

  it("does not change what it was given", () => {
    const given = ["cobras", "rhinos"] as const;
    const c = new Choosing(given);
    c.pick("frost");
    expect(given).toEqual(["cobras", "rhinos"]);
  });
});
