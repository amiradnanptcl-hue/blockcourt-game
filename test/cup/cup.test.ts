// A championship from the draw to the cup: who plays whom and when, who goes through, and where the person ends.
import { describe, expect, it } from "vitest";
import { type Cup, champion, clubsOf, courtOf, type Fixture, groupTable, LAST_ROUND, newCup, nextMatch, out, placeOf, play, programme, ROUNDS, roundOf, Stage } from "../../src/cup/cup";
import { TEAM_IDS, type TeamId } from "../../src/sim/match/teams";

const WIN = [12, 9] as const;
const LOSS = [8, 11] as const;
/** Plays the person's matches: "W" for a win, "L" for a loss. */
function plays(cup: Cup, results: string): Cup {
  let c = cup;
  for (const r of results) c = play(c, r === "W" ? WIN : LOSS);
  return c;
}
const start = (seed = 7, team: TeamId = "cobras"): Cup => newCup(0, team, seed);
const sides = (f: Fixture): (TeamId | null)[] => [f.home, f.away];

describe("the draw", () => {
  it("puts all eight teams in two groups of four", () => {
    const { groups } = start();
    expect(groups[0]).toHaveLength(4);
    expect(groups[1]).toHaveLength(4);
    expect([...groups[0], ...groups[1]].sort()).toEqual([...TEAM_IDS].sort());
  });

  it("is another one every time, and the same for the same seed", () => {
    expect(start(3).groups).toEqual(start(3).groups);
    const draws = new Set(Array.from({ length: 40 }, (_, i) => start(i + 1).groups.flat().join()));
    expect(draws.size).toBeGreaterThan(35);
  });

  it("favours nobody: over many draws a team is in with each of the others about as often", () => {
    const met = new Map<TeamId, number>();
    const n = 2100;
    for (let i = 1; i <= n; i++) {
      const { groups } = start(i * 7919);
      const own = groups.find((g) => g.includes("cobras"))!;
      for (const t of own) met.set(t, (met.get(t) ?? 0) + 1);
    }
    for (const t of TEAM_IDS) if (t !== "cobras") expect(Math.abs(met.get(t)! / n - 3 / 7)).toBeLessThan(0.05);
  });
});

describe("the programme", () => {
  it("has sixteen matches in five rounds: three days in the groups, the semi-finals, and the last day", () => {
    const all = programme(start());
    expect(all).toHaveLength(16);
    expect(Array.from({ length: ROUNDS }, (_, r) => all.filter((f) => f.round === r).length)).toEqual([4, 4, 4, 2, 2]);
    expect(all.filter((f) => f.stage === Stage.Group)).toHaveLength(12);
    expect(all.at(-1)!.stage).toBe(Stage.Final);
    expect(all.at(-2)!.stage).toBe(Stage.Third);
  });

  it("has everybody play everybody in their group once, and once a day", () => {
    const cup = start();
    const all = programme(cup).filter((f) => f.stage === Stage.Group);
    for (const [g, group] of cup.groups.entries()) {
      const pairs = all.filter((f) => f.group === g).map((f) => sides(f).sort().join());
      expect(new Set(pairs).size).toBe(6);
      for (const f of all.filter((x) => x.group === g)) for (const t of sides(f)) expect(group).toContain(t);
    }
    for (const round of [0, 1, 2]) {
      const today = all.filter((f) => f.round === round).flatMap(sides);
      expect(new Set(today).size).toBe(8);
    }
  });

  it("does not know who is in the semi-finals and the final before it is played", () => {
    const later = programme(plays(start(), "WW")).filter((f) => f.stage !== Stage.Group);
    for (const f of later) expect(sides(f)).toEqual([null, null]);
  });

  it("sends the first of each group against the second of the other, the winners to the final and the losers to the match for third place", () => {
    const three = plays(start(), "WWW");
    const [a, b] = [groupTable(three, 0), groupTable(three, 1)];
    const semis = programme(three).filter((f) => f.stage === Stage.Semi);
    expect(sides(semis[0]!)).toEqual([a[0]!.team, b[1]!.team]);
    expect(sides(semis[1]!)).toEqual([b[0]!.team, a[1]!.team]);
    const four = play(three, WIN);
    const played = programme(four).filter((f) => f.stage === Stage.Semi);
    const won = played.map((f) => (f.score![0] > f.score![1] ? f.home : f.away));
    const lost = played.map((f) => (f.score![0] > f.score![1] ? f.away : f.home));
    const [third, final] = programme(four).slice(-2) as [Fixture, Fixture];
    expect(sides(final)).toEqual(won);
    expect(sides(third)).toEqual(lost);
  });

  it("travels: the street, the beach, and the arena from the third day on", () => {
    expect(Array.from({ length: ROUNDS }, (_, r) => courtOf(r))).toEqual(["street", "beach", "arena", "arena", "arena"]);
  });
});

describe("the person's way through it", () => {
  it("is one match a round, always with their team in it", () => {
    let cup = start();
    for (let round = 0; round < ROUNDS; round++) {
      expect(roundOf(cup)).toBe(round);
      const mine = nextMatch(cup)!;
      expect(mine.round).toBe(round);
      expect(sides(mine)).toContain("cobras");
      cup = play(cup, WIN);
    }
    expect(nextMatch(cup)).toBeNull();
    expect(roundOf(cup)).toBe(LAST_ROUND + 1);
  });

  it("puts their own team first on the court, whichever side they are named on", () => {
    for (let seed = 1; seed <= 12; seed++) {
      let cup = start(seed);
      for (let round = 0; round < ROUNDS; round++) {
        const f = nextMatch(cup)!;
        const clubs = clubsOf(cup)!;
        expect(clubs[0]).toBe("cobras");
        expect([...clubs].sort()).toEqual([f.home, f.away].sort());
        cup = play(cup, WIN);
      }
      expect(clubsOf(cup)).toBeNull();
    }
  });

  it("writes their score the right way round, whichever side they are named on", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const cup = start(seed);
      const id = nextMatch(cup)!.id;
      const f = programme(play(cup, [15, 6]))[id]!;
      expect(f.home === "cobras" ? f.score : [...f.score!].reverse()).toEqual([15, 6]);
    }
  });

  it("has the rest of the day played beside theirs, and nobody ever draws", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const all = programme(plays(start(seed), "WWWWW"));
      for (const f of all) {
        expect(f.score).not.toBeNull();
        expect(f.score![0]).not.toBe(f.score![1]);
      }
    }
    const day = programme(plays(start(), "W"));
    expect(day.filter((f) => f.score !== null)).toHaveLength(4);
  });

  it("ends with the cup for whoever wins all of them", () => {
    const cup = plays(start(), "WWWWW");
    expect(champion(cup)).toBe("cobras");
    expect(placeOf(cup, "cobras")).toBe(1);
    expect(out(cup)).toBe(false);
  });

  it("leads to second place when the final is lost, and to the match for third when the semi-final is", () => {
    const second = plays(start(), "WWWWL");
    expect(placeOf(second, "cobras")).toBe(2);
    expect(champion(second)).not.toBe("cobras");
    const semi = plays(start(), "WWWL");
    expect(champion(semi)).toBeNull();
    expect(nextMatch(semi)!.stage).toBe(Stage.Third);
    expect(placeOf(play(semi, WIN), "cobras")).toBe(3);
    expect(placeOf(play(semi, LOSS), "cobras")).toBe(4);
  });

  it("is over after the group for whoever is third or fourth in it, and the others play on to the end", () => {
    const cup = plays(start(), "LLL");
    expect(nextMatch(cup)).toBeNull();
    expect(out(cup)).toBe(true);
    expect(placeOf(cup, "cobras")).toBe(0);
    expect(champion(cup)).not.toBeNull();
    expect(programme(cup).every((f) => f.score !== null)).toBe(true);
  });

  it("goes on from there if two were won, or one with luck, and never says so before the group is done", () => {
    let through = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const two = plays(start(seed), "LL");
      expect(out(two)).toBe(false);
      if (!out(play(two, [14, 6]))) through++;
      expect(out(plays(start(seed), "WWW"))).toBe(false);
      expect(nextMatch(plays(start(seed), "WWW"))!.stage).toBe(Stage.Semi);
    }
    // One win in three gets through now and then, if it was a big one: when three teams are level behind the first.
    expect(through).toBeGreaterThan(2);
    expect(through).toBeLessThan(40);
  });

  it("comes out the same from the same seed and the same scores, whatever was looked at in between", () => {
    const a = plays(start(5), "WLWW");
    let b = start(5);
    for (const r of "WLWW") {
      programme(b);
      groupTable(b, 0);
      nextMatch(b);
      b = play(b, r === "W" ? WIN : LOSS);
    }
    expect(b).toEqual(a);
  });

  it("does not go on once it is over", () => {
    const done = plays(start(), "WWWWW");
    expect(play(done, WIN)).toBe(done);
  });
});

describe("the other teams", () => {
  it("are equally strong: each of them wins the cup about as often when the person is out of it", () => {
    const won = new Map<TeamId, number>();
    const n = 1400;
    for (let i = 1; i <= n; i++) {
      const c = champion(plays(start(i * 104729), "LLL"))!;
      won.set(c, (won.get(c) ?? 0) + 1);
    }
    for (const t of TEAM_IDS) if (t !== "cobras") expect(Math.abs(won.get(t)! / n - 1 / 7)).toBeLessThan(0.04);
  });

  it("play matches that score as the person's do on each of the three cups", () => {
    for (const rank of [0, 1, 2]) {
      const all: number[] = [];
      for (let i = 1; i <= 60; i++) {
        const cup = play(newCup(rank, "cobras", i * 31), WIN);
        for (const f of programme(cup)) if (f.score && !sides(f).includes("cobras")) all.push(f.score[0] + f.score[1]);
      }
      const mean = all.reduce((a, b) => a + b, 0) / all.length;
      expect(mean).toBeGreaterThan(12);
      expect(mean).toBeLessThan(50);
      expect(new Set(all).size).toBeGreaterThan(12);
    }
  });
});
