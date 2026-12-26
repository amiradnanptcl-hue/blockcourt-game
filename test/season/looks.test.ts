// What the track opens, as it is worn: the balls, the shoes, the kits and what whoever scores does.
import { describe, expect, it } from "vitest";
import { LOOKS } from "../../src/goals/looks";
import { LEAST_APART, unlike } from "../../src/levels/matchUp";
import { TEAMS } from "../../src/levels/teams";
import { manner } from "../../src/render/reactions";
import { ballOf, dressFor, NOTHING, putOn, readWear, SEASON_BALLS, wearing, writeWear } from "../../src/season/looks";
import { type LookKind, TRACKS } from "../../src/season/track";
import { TEAM_IDS } from "../../src/sim/match/teams";

const all = TRACKS.flat();
const ids = (kind: LookKind): string[] => all.filter((s) => s.kind === kind).map((s) => s.id);
const stop = (id: string) => all.find((s) => s.id === id)!;
const every = all.map((s) => s.id);

describe("the looks of a season", () => {
  it("are all there: whatever the track opens can be worn", () => {
    expect(SEASON_BALLS.map((b) => b.id)).toEqual(ids("ball"));
    for (const id of ids("ball")) expect(ballOf(id)?.name).toBe(stop(id).name);
    for (const id of ids("shoes")) expect(dressFor("dragons", { ...NOTHING, shoes: id }).shoes, id).toMatch(/^#[0-9a-f]{6}$/);
    for (const id of ids("kit")) expect(dressFor("dragons", { ...NOTHING, kit: id }).kit, id).not.toBeNull();
    for (const id of ids("joy")) expect(manner(id).glad, id).toBe(true);
  });

  it("have no name or id of a ball that stars open", () => {
    for (const { id, name } of LOOKS) expect(all.some((s) => s.id === id || s.name === name), name).toBe(false);
  });

  it("have a trail with each ball, in colours of its own", () => {
    const trails = [...LOOKS, ...SEASON_BALLS].flatMap((l) => (l.trail ? [JSON.stringify(l.trail)] : []));
    expect(new Set(trails).size).toBe(trails.length);
    for (const ball of SEASON_BALLS) expect(ball.trail, ball.name).toBeDefined();
  });

  it("have shoes that can be told from each other and from the floor", () => {
    const shades = ids("shoes").map((id) => dressFor("dragons", { ...NOTHING, shoes: id }).shoes as string);
    shades.forEach((a, i) => shades.slice(i + 1).forEach((b) => expect(unlike(a, b), `${a} and ${b}`).toBeGreaterThan(0.09)));
  });

  it("have a number that can be read on every kit, for every team, and one team is still told from another in the black one", () => {
    for (const id of ids("kit")) {
      for (const team of TEAM_IDS) {
        const { kit } = dressFor(team, { ...NOTHING, kit: id });
        expect(unlike(kit!.cloth, kit![kit!.number]), `${id} of ${team}`).toBeGreaterThan(LEAST_APART);
      }
    }
    const trims = TEAM_IDS.map((team) => dressFor(team, { ...NOTHING, kit: "blackout" }).kit!.trim);
    expect(new Set(trims).size).toBe(TEAM_IDS.length);
  });

  it("are the team's own as long as nothing is put on", () => {
    expect(dressFor("cobras", NOTHING)).toEqual({ kit: null, shoes: null, joy: "" });
    expect(TEAMS.cobras.kits[0]).toBeDefined();
  });
});

describe("what somebody has put on", () => {
  it("is put on with one press and taken off with the next, one of each kind at a time", () => {
    const cherry = putOn(NOTHING, stop("cherry"));
    expect(cherry.shoes).toBe("cherry");
    expect(wearing(cherry, stop("cherry"))).toBe(true);
    const both = putOn(cherry, stop("blackout"));
    expect(both).toEqual({ kit: "blackout", shoes: "cherry", joy: "" });
    expect(putOn(both, stop("ice")).shoes).toBe("ice");
    expect(putOn(both, stop("cherry"))).toEqual({ ...both, shoes: "" });
  });

  it("is kept as a short text, and only what is open comes back", () => {
    const wear = { kit: "blackout", shoes: "cherry", joy: "salute" };
    expect(readWear(writeWear(wear), every)).toEqual(wear);
    expect(readWear(writeWear(wear), ["cherry"])).toEqual({ ...NOTHING, shoes: "cherry" });
    for (const text of ["", "null", "{", "[]", '{"kit":7}', '{"kit":"cherry","shoes":"blackout"}', '{"joy":"flex"}', '{"kit":"__proto__"}']) expect(readWear(text, every), text).toEqual(NOTHING);
  });
});
