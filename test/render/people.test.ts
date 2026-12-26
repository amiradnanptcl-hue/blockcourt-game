// The ten men of the game, and which of them play for whom: who has which number, head, build and shoes.
import { describe, expect, it } from "vitest";
import { type Clubs, kitsFor } from "../../src/levels/matchUp";
import { DEFAULT_CLUBS, TEAMS } from "../../src/levels/teams";
import { type Cover, HEADS, headsOf, lineupsOf, type Person, PLACES, squads } from "../../src/render/people";
import { TEAM_IDS } from "../../src/sim/match/teams";

const pairs: Clubs[] = TEAM_IDS.flatMap((a) => TEAM_IDS.map((b): Clubs => [a, b]));
const everyMatch = pairs.map((clubs) => [clubs.join(" against "), clubs, squads(clubs, 5)] as const);
const heads = (team: readonly Person[]): number[] => team.map((p) => p.head);

describe("the players as people", () => {
  it("are five to a team, each with a number of their own", () => {
    for (const [name, , sides] of everyMatch) {
      expect(sides).toHaveLength(2);
      for (const team of sides) {
        expect(team).toHaveLength(5);
        const numbers = team.map((p) => p.number);
        expect(new Set(numbers).size, name).toBe(5);
        for (const n of numbers) expect(Number.isInteger(n) && n >= 0 && n <= 99).toBe(true);
      }
    }
  });

  it("are ten different men whoever meets whom: nobody plays against himself", () => {
    expect(HEADS).toBe(10);
    for (const [name, , sides] of everyMatch) {
      const all = sides.flatMap(heads).sort((a, b) => a - b);
      expect(all, name).toEqual(Array.from({ length: HEADS }, (_, n) => n));
    }
  });

  it("each keep to the one place they are built for", () => {
    for (const [name, , sides] of everyMatch) for (const team of sides) team.forEach((p, place) => expect(PLACES[place], name).toContain(p.head));
  });

  it("wear the number their team gives them", () => {
    for (const { numbers } of Object.values(TEAMS)) {
      expect(numbers).toHaveLength(HEADS);
      expect(new Set(numbers).size).toBe(HEADS);
    }
    for (const [, clubs, sides] of everyMatch) sides.forEach((team, n) => team.forEach((p) => expect(p.number).toBe(TEAMS[clubs[n as 0 | 1]].numbers[p.head])));
  });

  it("have a captain, who is another man for every team and always plays", () => {
    expect(new Set(Object.values(TEAMS).map((t) => t.captain)).size).toBe(8);
    for (const { captain, five } of Object.values(TEAMS)) expect(five).toContain(captain);
    for (const [name, clubs, sides] of everyMatch) {
      expect(heads(sides[0] as Person[]), name).toContain(TEAMS[clubs[0]].captain);
      if (clubs[0] !== clubs[1]) expect(heads(sides[1] as Person[]), name).toContain(TEAMS[clubs[1]].captain);
    }
  });

  it("play one against one as the two captains", () => {
    for (const clubs of pairs) {
      const [[a], [b]] = squads(clubs, 1) as [[Person], [Person]];
      expect(a.head).toBe(TEAMS[clubs[0]].captain);
      if (clubs[0] === clubs[1]) expect(b.head).not.toBe(a.head);
      else expect(b.head).toBe(TEAMS[clubs[1]].captain);
    }
  });

  it("give the first side the men it asks for, but for the other's captain", () => {
    const [first] = squads(["dragons", "riptide"], 5);
    const { five } = TEAMS.dragons;
    expect(heads(first as Person[])).toEqual(five.map((head) => (head === TEAMS.riptide.captain ? 8 : head)));
  });

  it("are the same on both phones of an online match, whoever is on which side", () => {
    expect(squads(["frost", "ninjas"], 5)).toEqual(squads(["frost", "ninjas"], 5));
  });

  it("line up with the club they play for and the kit it wears tonight, which depends on whose phone it is", () => {
    for (const me of [0, 1]) {
      const [a, b] = lineupsOf(["cobras", "rhinos"], 5, me);
      const kits = kitsFor(["cobras", "rhinos"], me);
      expect([a.club, b.club]).toEqual(["cobras", "rhinos"]);
      expect([a.kit, b.kit]).toEqual(kits);
      // The men are the same whoever looks.
      expect([a.men, b.men]).toEqual(squads(["cobras", "rhinos"], 5));
    }
  });

  it("line up in whatever the person has put on, and the other side stays as it is", () => {
    const special = { ...TEAMS.cobras.kits[0], cloth: "#101010" };
    const plain = lineupsOf(["cobras", "rhinos"], 5, 1);
    for (const me of [0, 1] as const) {
      const sides = lineupsOf(["cobras", "rhinos"], 5, me, { kit: special, shoes: "#c8ff1a", joy: "" });
      expect(sides[me].kit).toBe(special);
      expect(sides[me].men.every((man) => man.shoes === "#c8ff1a")).toBe(true);
      expect(sides[1 - me]!.men).toEqual(plain[1 - me]!.men);
      expect(sides[me].men.map((man) => man.number)).toEqual(plain[me].men.map((man) => man.number));
    }
  });

  it("line up in what each of two people online has put on", () => {
    const special = { ...TEAMS.cobras.kits[0], cloth: "#fbf3df" };
    for (const me of [0, 1] as const) {
      const sides = lineupsOf(["cobras", "rhinos"], 5, me, { kit: null, shoes: "#c8ff1a", joy: "" }, { kit: special, shoes: "#e0123c", joy: "" });
      expect(sides[1 - me]!.kit).toBe(special);
      expect(sides[1 - me]!.men.every((man) => man.shoes === "#e0123c")).toBe(true);
      expect(sides[me].kit).toBe(TEAMS[sides[me].club].kits[0]);
      expect(sides[me].men.every((man) => man.shoes === "#c8ff1a")).toBe(true);
    }
  });

  it("need only the heads of those who play", () => {
    expect(headsOf(DEFAULT_CLUBS, 1)).toEqual([TEAMS.dragons.captain, TEAMS.riptide.captain]);
    expect(headsOf(DEFAULT_CLUBS, 5)).toHaveLength(10);
  });

  it("wear a sleeve or a wristband here and there, not everybody", () => {
    const everyone = squads(DEFAULT_CLUBS, 5).flat();
    const sleeved = everyone.filter((p) => p.arms.l || p.arms.r).length;
    expect(sleeved).toBeGreaterThanOrEqual(2);
    expect(sleeved).toBeLessThanOrEqual(6);
  });

  it("wear sleeves on arms and tights on legs, right way up", () => {
    const within = (cover: Cover | null, low: number, high: number): void => {
      if (!cover) return;
      expect(cover.from).toBeGreaterThanOrEqual(low);
      expect(cover.to).toBeLessThanOrEqual(high);
      expect(cover.to - cover.from).toBeGreaterThan(0.04);
    };
    for (const p of everyMatch.flatMap(([, , sides]) => sides.flat())) {
      // An arm is measured from shoulder, 0, to wrist, 1. A leg in metres up from the floor.
      for (const side of ["l", "r"] as const) {
        within(p.arms[side], 0.1, 0.97);
        within(p.legs[side], 0.2, 0.8);
      }
    }
  });

  it("are built like their jobs: the point player the leanest, the centre the heaviest", () => {
    for (const [name, , sides] of everyMatch) {
      for (const team of sides) {
        const bulk = team.map((p) => p.bulk);
        expect(Math.min(...bulk), name).toBe(bulk[0]);
        expect(Math.max(...bulk), name).toBe(bulk[4]);
        // More than a centimetre and a half all round would be a costume.
        for (const b of bulk) expect(Math.abs(b)).toBeLessThan(0.015);
      }
    }
  });
});
