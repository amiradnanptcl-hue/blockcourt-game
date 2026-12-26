// The eight teams: what they are called, what they wear, and who plays for them. A team changes how
// a match looks and nothing about how it is played, so all of this is about looks. Above all, two
// teams must never be mistaken for each other, by anybody.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bannersFor, type Clubs, glowsFor, kitsFor, LEAST_APART, unlike } from "../../src/levels/matchUp";
import { DEFAULT_CLUBS, type Glow, type Kit, TEAMS } from "../../src/levels/teams";
import { dressFor, NOTHING } from "../../src/season/looks";
import { isTeam, TEAM_IDS } from "../../src/sim/match/teams";

/** How bright a colour is and how two of them stand out from each other, as the web's rules for reading count it. */
const bright = (c: string): number => {
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(c.slice(at, at + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => (Math.max(bright(a), bright(b)) + 0.05) / (Math.min(bright(a), bright(b)) + 0.05);

const pairs: Clubs[] = TEAM_IDS.flatMap((a) => TEAM_IDS.map((b): Clubs => [a, b]));

describe("the eight teams", () => {
  it("each have one word for a name, that fits a chest and a scoreboard", () => {
    expect(TEAM_IDS).toHaveLength(8);
    expect(new Set(TEAM_IDS).size).toBe(8);
    for (const id of TEAM_IDS) {
      expect(TEAMS[id].name.toLowerCase()).toBe(id);
      expect(TEAMS[id].name).toMatch(/^[A-Z][a-z]{4,8}$/);
    }
  });

  it("are equally strong, for nothing that plays a match knows which of them is playing", () => {
    const sim = new URL("../../src/sim/", import.meta.url);
    const files = readdirSync(sim, { recursive: true, encoding: "utf8" }).map((file) => file.replaceAll("\\", "/")).filter((file) => file.endsWith(".ts"));
    expect(files).toContain("match/match.ts");
    // The messages between two phones pass their names on, a week's draw says who the rivals are, and that is all.
    expect(files.filter((file) => /from "[^"]*teams"/.test(readFileSync(new URL(file, sim), "utf8")))).toEqual(["match/wire.ts", "season/weekly.ts"]);
  });

  it("are the only names a server takes for a team", () => {
    for (const id of TEAM_IDS) expect(isTeam(id)).toBe(true);
    for (const other of ["", "Dragons", "tigers", "toString", "__proto__", 3, null, undefined, ["frost"]]) expect(isTeam(other)).toBe(false);
  });

  it("write every colour out in full", () => {
    for (const { kits, glow } of Object.values(TEAMS)) {
      expect(kits).toHaveLength(2);
      for (const { cloth, trim, ink, weave } of kits) for (const c of [cloth, trim, ink, weave]) expect(c).toMatch(/^#[0-9a-f]{6}$/);
      for (const one of glow) for (const c of [one.light, one.rim, one.top, one.foot, one.edge]) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("have numbers and a name that stand out from the shirt they are on, and from their own outline", () => {
    for (const { kits } of Object.values(TEAMS)) {
      for (const kit of kits) {
        expect(Math.max(unlike(kit.cloth, kit.trim), unlike(kit.cloth, kit.ink))).toBeGreaterThan(0.3);
        for (const other of [kit.trim, kit.ink]) expect(unlike(kit.cloth, other)).toBeGreaterThan(0.19);
        expect(unlike(kit.trim, kit.ink)).toBeGreaterThan(0.09);
      }
    }
  });

  it("are followed in five shades of their own: three that are nearly one, a pale and a dark", () => {
    for (const { name, fans } of Object.values(TEAMS)) {
      expect(fans).toHaveLength(5);
      for (const c of fans) expect(c).toMatch(/^#[0-9a-f]{6}$/);
      const [main, deep, light, pale, dark] = fans;
      for (const c of [deep, light]) {
        expect(unlike(main, c), name).toBeGreaterThan(0.01);
        expect(unlike(main, c), name).toBeLessThan(0.16);
      }
      expect(unlike(pale, dark), name).toBeGreaterThan(0.4);
      // Anybody can see who they are for from the other end of the hall, dark as it is up there.
      expect(unlike(main, "#17191e"), name).toBeGreaterThan(0.25);
    }
  });

  it("have a slab in lights that gets darker from its top line to the edge under it, with dark letters that can be read on all of its face", () => {
    for (const { name, glow } of Object.values(TEAMS)) {
      for (const { light, rim, top, foot, edge } of glow) {
        const steps = [rim, top, foot, edge].map(bright);
        for (let i = 1; i < steps.length; i++) expect(steps[i]!, `${name}: ${steps}`).toBeLessThanOrEqual(steps[i - 1]!);
        for (const face of [top, foot]) expect(contrast(face, "#12063a"), `${name}: letters on ${face}`).toBeGreaterThan(3.6);
        // White words with a shadow stand on the edge colour in the lists.
        expect(contrast("#ffffff", edge), `${name}: ${edge}`).toBeGreaterThan(3.4);
        // The colour by itself, in words on the dark.
        expect(contrast(light, "#120c28"), `${name}: ${light}`).toBeGreaterThan(5.5);
      }
    }
  });

  it("have a pattern in the cloth that is only just there", () => {
    for (const { kits } of Object.values(TEAMS)) {
      for (const { cloth, weave } of kits) {
        expect(unlike(cloth, weave)).toBeGreaterThan(0.03);
        expect(unlike(cloth, weave)).toBeLessThan(0.13);
      }
    }
  });
});

describe("two teams on one court", () => {
  it("dress the person's own team in its first kit, whoever it meets and whichever side it is on", () => {
    for (const clubs of pairs) for (const me of [0, 1]) expect(kitsFor(clubs, me)[me]).toBe(TEAMS[clubs[me] as (typeof TEAM_IDS)[number]].kits[0]);
  });

  it("are never dressed alike, for colour-blind eyes either", () => {
    for (const clubs of pairs) {
      for (const me of [0, 1]) {
        const [a, b] = kitsFor(clubs, me);
        expect(unlike(a.cloth, b.cloth), clubs.join(" against ")).toBeGreaterThanOrEqual(LEAST_APART);
      }
    }
  });

  it("dress the person's own team in the kit they have put on, and the other side keeps clear of that one", () => {
    const black = { ...TEAMS.dragons.kits[0], cloth: "#14131c" };
    expect(kitsFor(["dragons", "voltage"], 0, black)).toEqual([black, TEAMS.voltage.kits[0]]);
    for (const other of TEAM_IDS) {
      const [mine, theirs] = kitsFor(["dragons", other], 0, black);
      expect(unlike(mine.cloth, theirs.cloth), other).toBeGreaterThanOrEqual(LEAST_APART);
    }
    // The visitors in their second kit are lit to go with it.
    const pale = { ...black, cloth: "#fbf4e2" };
    expect(kitsFor(["dragons", "frost"], 0, pale)[1]).toBe(TEAMS.frost.kits[1]);
    expect(glowsFor(["dragons", "frost"], 0, pale)[1]).toBe(TEAMS.frost.glow[1]);
    expect(bannersFor(["dragons", "frost"], 0, pale)[1].glow).toBe(TEAMS.frost.glow[1]);
  });

  it("are of one mind on the court and on the scoreboard, whatever kit of the season's is on", () => {
    for (const id of ["blackout", "showtime", "champion"]) {
      for (const clubs of pairs) {
        for (const me of [0, 1] as const) {
          const [own, other] = [clubs[me], clubs[1 - me] as Clubs[number]];
          const said = `${id}: ${own} against ${other}`;
          const kit = dressFor(own, { ...NOTHING, kit: id }).kit as Kit;
          const theirs = kitsFor(clubs, me, kit)[1 - me] as Kit;
          const usual = kitsFor(clubs, me)[1 - me] as Kit;
          const glows = glowsFor(clubs, me, kit);
          const [mine, yours] = [glows[me], glows[1 - me] as Glow];
          expect(unlike(kit.cloth, theirs.cloth), said).toBeGreaterThanOrEqual(LEAST_APART);
          for (const tone of ["light", "top", "foot"] as const) expect(unlike(mine[tone], yours[tone]), said).toBeGreaterThan(0.055);
          // The scoreboard shows the person's team in its own colour, so the others keep clear of that one too, wherever they can.
          if (unlike(kit.cloth, usual.cloth) >= LEAST_APART) expect(theirs, said).toBe(usual);
          // With one team on both sides there are two colours, and each side has the one that goes with its shirts.
          if (own === other) expect(yours, said).toBe(TEAMS[other].glow[TEAMS[other].kits.indexOf(theirs)]);
        }
      }
    }
  });

  it("show the kit of the season's that the other side has put on, wherever nobody could mix the two up", () => {
    const kitOf = (team: Clubs[number], id: string): Kit | null => dressFor(team, { ...NOTHING, kit: id }).kit;
    let [shown, all] = [0, 0];
    for (const mine of ["", "blackout", "showtime", "champion"]) {
      for (const theirs of ["blackout", "showtime", "champion"]) {
        for (const clubs of pairs) {
          for (const me of [0, 1] as const) {
            const [own, other] = [clubs[me], clubs[1 - me] as Clubs[number]];
            const said = `${own} in ${mine || "their own"} against ${other} in ${theirs}`;
            const [on, put] = [kitOf(own, mine), kitOf(other, theirs) as Kit];
            const kits = kitsFor(clubs, me, on, put);
            const [a, b] = [kits[me], kits[1 - me] as Kit];
            expect(a, said).toBe(on ?? TEAMS[own].kits[0]);
            expect(unlike(a.cloth, b.cloth), said).toBeGreaterThanOrEqual(LEAST_APART);
            if (mine === "") all++;
            if (b === put) {
              if (mine === "") shown++;
              // The scoreboard shows the person's team in its own colour, and nobody else is to run about in that.
              expect(unlike(TEAMS[own].kits[0].cloth, b.cloth), said).toBeGreaterThanOrEqual(LEAST_APART);
            } else expect(b, said).toBe(kitsFor(clubs, me, on)[1 - me]);
            const glows = glowsFor(clubs, me, on, put);
            for (const tone of ["light", "top", "foot"] as const) expect(unlike(glows[0][tone], glows[1][tone]), said).toBeGreaterThan(0.055);
            expect(bannersFor(clubs, me, on, put).map((banner) => banner.glow), said).toEqual([glows[me], glows[1 - me]]);
          }
        }
      }
    }
    // Whoever plays in their team's own shirts sees them in it more often than not, or it would not be worth putting on.
    expect(shown / all).toBeGreaterThan(0.6);
    // Two in the same black: the other side is in what it would wear anyway.
    const black = kitOf("riptide", "blackout");
    expect(kitsFor(["dragons", "riptide"], 0, null, black)[1]).toBe(black);
    expect(kitsFor(["dragons", "riptide"], 0, kitOf("dragons", "blackout"), black)[1]).toBe(TEAMS.riptide.kits[1]);
    // One team on both sides, one of them in black: whoever is in the team's own shirts has its own light.
    expect(glowsFor(["dragons", "dragons"], 0, null, kitOf("dragons", "blackout"))).toEqual([TEAMS.dragons.glow[0], TEAMS.dragons.glow[1]]);
  });

  it("let the other side keep its own first kit when nobody could mix the two up", () => {
    expect(kitsFor(["dragons", "riptide"], 0)[1]).toBe(TEAMS.riptide.kits[0]);
    expect(kitsFor(["dragons", "riptide"], 1)[0]).toBe(TEAMS.dragons.kits[0]);
    // Red and green are the pair most often mixed up.
    expect(kitsFor(["cobras", "rhinos"], 0)[1]).toBe(TEAMS.rhinos.kits[1]);
    // The same team on both sides, as two people online may choose it.
    expect(kitsFor(["frost", "frost"], 1)[0]).toBe(TEAMS.frost.kits[1]);
  });

  it("are lit on the scoreboard in two colours that can be told apart and read on the dark", () => {
    for (const clubs of pairs) {
      for (const me of [0, 1]) {
        const [a, b] = glowsFor(clubs, me);
        for (const tone of ["light", "top", "foot"] as const) expect(unlike(a[tone], b[tone]), `${clubs.join(" against ")}: ${tone}`).toBeGreaterThan(0.055);
        for (const c of [a.light, b.light]) expect(unlike(c, "#120c28")).toBeGreaterThan(0.4);
      }
    }
  });

  it("are lit to go with the shirts they have on, wherever that can be told apart", () => {
    // Two red and green sides: the visitors are in silver, on the floor and in lights.
    expect(glowsFor(["cobras", "rhinos"], 0)).toEqual([TEAMS.cobras.glow[0], TEAMS.rhinos.glow[1]]);
    expect(glowsFor(["dragons", "riptide"], 0)).toEqual([TEAMS.dragons.glow[0], TEAMS.riptide.glow[0]]);
    // The visitors' yellow shirts are nothing like green ones, but their yellow light is too near a lime one.
    expect(kitsFor(["cobras", "voltage"], 0)[1]).toBe(TEAMS.voltage.kits[0]);
    expect(glowsFor(["cobras", "voltage"], 0)[1]).toBe(TEAMS.voltage.glow[1]);
  });

  it("hang out a name, a light and what their followers wear, the person's own first", () => {
    const [mine, theirs] = bannersFor(["cobras", "ninjas"], 1);
    expect([mine.club, theirs.club]).toEqual(["ninjas", "cobras"]);
    expect([mine.name, theirs.name]).toEqual(["Ninjas", "Cobras"]);
    expect([theirs.glow, mine.glow]).toEqual(glowsFor(["cobras", "ninjas"], 1));
    expect([mine.fans, theirs.fans]).toEqual([TEAMS.ninjas.fans, TEAMS.cobras.fans]);
  });

  it("are told apart in the stands even when both are the same team", () => {
    const [mine, theirs] = bannersFor(["frost", "frost"], 0);
    expect(mine.fans).toEqual(TEAMS.frost.fans);
    expect([...theirs.fans].sort()).toEqual([...TEAMS.frost.fans].sort());
    expect(unlike(mine.fans[0], theirs.fans[0])).toBeGreaterThan(0.2);
  });

  it("start out as two that could not be less alike", () => {
    expect(DEFAULT_CLUBS[0]).not.toBe(DEFAULT_CLUBS[1]);
    for (const id of DEFAULT_CLUBS) expect(isTeam(id)).toBe(true);
  });
});
