// What a phone keeps of the championship: the one that is on, and the cups that have been won.
import { describe, expect, it } from "vitest";
import { fiveASide } from "../../src/levels/fiveASide";
import { newCup, play } from "../../src/cup/cup";
import { easing, isOpen, NO_CUPS, readCups, started, stepOf, stopped, took, writeCups } from "../../src/cup/cupStore";
import { matchAt, START } from "../../src/progress/ladder";
import { ALL_OPEN, Open } from "../../src/sim/match/rules";
import { rulesOf } from "../../src/sim/season/played";

const WIN = [12, 9] as const;
const LOSS = [8, 11] as const;
const through = (results: string, state = started(NO_CUPS, 0, "frost", 11)) => {
  let s = state;
  for (const r of results) s = took(s, r === "W" ? WIN : LOSS);
  return s;
};

describe("the cups", () => {
  it("begin with the Bronze one, and each opens the next by being won", () => {
    expect([0, 1, 2].map((r) => isOpen(NO_CUPS, r))).toEqual([true, false, false]);
    const bronze = through("WWWWW");
    expect(bronze.won[0]).toEqual(["frost"]);
    expect([0, 1, 2].map((r) => isOpen(bronze, r))).toEqual([true, true, false]);
    const silver = through("WWWWW", started(bronze, 1, "ninjas", 5));
    expect(silver.won).toEqual([["frost"], ["ninjas"], []]);
    expect(isOpen(silver, 2)).toBe(true);
  });

  it("are kept once for each team, however often it wins one", () => {
    const once = through("WWWWW");
    const twice = through("WWWWW", started(once, 0, "frost", 12));
    expect(twice.won[0]).toEqual(["frost"]);
    expect(through("WWWWW", started(twice, 0, "cobras", 13)).won[0]).toEqual(["frost", "cobras"]);
  });

  it("are not won by coming second, nor by being out", () => {
    expect(through("WWWWL").won[0]).toEqual([]);
    expect(through("LLL").won[0]).toEqual([]);
  });

  it("are left when somebody gives up, and it is counted as one that was not won", () => {
    const left = stopped(through("WL"));
    expect(left.cup).toBeNull();
    expect(left.missed).toBe(1);
    // Not a cup that has only been drawn, or one that is over.
    expect(stopped(started(NO_CUPS, 0, "frost", 3)).missed).toBe(0);
    expect(stopped(through("LLL")).missed).toBe(1);
    expect(stopped(through("WWWWW")).missed).toBe(0);
  });
});

describe("the computer in the championship", () => {
  /** The rules of the next match, for somebody who has finished so many. */
  const rules = (s: ReturnType<typeof through>, played = 0) => rulesOf(matchAt({ ...START, played }, 5, stepOf(s), "arena"));
  const skill = (s: ReturnType<typeof through>) => rules(s).skills[1];

  it("goes up a step of the level with every round: Easy for Bronze, Medium for Silver and Hard for Gold", () => {
    for (const rank of [0, 1, 2]) {
      let s = started({ ...NO_CUPS, won: [["frost"], ["frost"], []] }, rank, "frost", 21);
      for (let round = 0; round < 5; round++) {
        expect(skill(s)).toEqual(fiveASide[rank]!.steps[round]!.skills[1]);
        s = took(s, WIN);
      }
    }
  });

  it("holds back a step after a cup that was not won, two at the most, and not at all once one is", () => {
    const again = (s: ReturnType<typeof through>) => started(s, 1, "frost", 31);
    const open = { ...NO_CUPS, won: [["frost"], [], []] as const };
    const first = through("LLL", started(open, 1, "frost", 30));
    expect(easing(first)).toBe(1);
    expect(skill(again(first))).toEqual(fiveASide[0]!.steps[4]!.skills[1]);
    const second = through("LLL", again(first));
    const third = through("LLL", again(second));
    expect(easing(second)).toBe(2);
    expect(easing(third)).toBe(2);
    expect(skill(again(third))).toEqual(fiveASide[0]!.steps[3]!.skills[1]);
    expect(easing(through("WWWWW", again(third)))).toBe(0);
  });

  it("says which step the next match is really played at", () => {
    expect(stepOf(through("WW"))).toBe(2);
    const open = { ...NO_CUPS, won: [["frost"], [], []] as const };
    expect(stepOf(started(open, 1, "frost", 31))).toBe(5);
    // One Silver Cup lost: the next begins against the last step of Easy.
    expect(stepOf(started(through("LLL", started(open, 1, "frost", 30)), 1, "frost", 31))).toBe(4);
  });

  it("never falls below the first step there is", () => {
    const s = through("LLL", started(through("LLL"), 0, "frost", 3));
    expect(skill(started(s, 0, "frost", 4))).toEqual(fiveASide[0]!.steps[0]!.skills[1]);
  });

  it("leaves the person the moves they have opened by playing", () => {
    const s = started(NO_CUPS, 0, "frost", 1);
    expect(rules(s).open).toEqual([0, ALL_OPEN]);
    expect(rules(s, 2).open).toEqual([Open.StepBack | Open.AlleyOop, ALL_OPEN]);
  });
});

describe("what is kept", () => {
  it("comes back as it was, at every point of a championship", () => {
    let s = started(NO_CUPS, 0, "frost", 77);
    expect(readCups(writeCups(s))).toEqual(s);
    for (const r of "WLWWL") {
      s = took(s, r === "W" ? WIN : LOSS);
      expect(readCups(writeCups(s))).toEqual(s);
    }
    expect(readCups(writeCups(NO_CUPS))).toEqual(NO_CUPS);
  });

  it("is nothing at all when it cannot be read", () => {
    for (const text of ["", "null", "7", "[]", "{", '"cup"']) expect(readCups(text)).toEqual(NO_CUPS);
  });

  it("loses a championship that does not add up, and keeps the cups", () => {
    const good = started({ ...NO_CUPS, won: [["frost"], [], []] }, 0, "frost", 77);
    const broken = (change: (cup: Record<string, unknown>) => void): string => {
      const raw = JSON.parse(writeCups(took(good, WIN))) as { cup: Record<string, unknown> };
      change(raw.cup);
      return JSON.stringify(raw);
    };
    const cases = [
      broken((c) => (c["team"] = "nobody")),
      broken((c) => (c["rank"] = 3)),
      broken((c) => (c["seed"] = -1)),
      broken((c) => (c["groups"] = [["frost"], ["cobras"]])),
      broken((c) => (c["groups"] = [["frost", "frost", "cobras", "ninjas"], ["dragons", "riptide", "voltage", "rhinos"]])),
      broken((c) => (c["scores"] = [[1, 2]])),
      broken((c) => (c["scores"] = [[1, 2], [3, 3], [1, 2], [4, 2]])),
      broken((c) => (c["scores"] = [[1, 2], [3, -3], [1, 2], [4, 2]])),
      broken((c) => (c["scores"] = "none")),
      broken((c) => delete c["groups"]),
    ];
    for (const text of cases) {
      expect(readCups(text).cup).toBeNull();
      expect(readCups(text).won[0]).toEqual(["frost"]);
    }
  });

  it("does not take a cup for won that nobody can have won, or a team that is not one", () => {
    const s = readCups(JSON.stringify({ cup: null, won: [["frost", "frost", "nobody", 7], "x"], missed: -4 }));
    expect(s.won).toEqual([["frost"], [], []]);
    expect(s.missed).toBe(0);
  });

  it("is a plain draw that a later version can still read", () => {
    const cup = play(newCup(2, "rhinos", 9), WIN);
    expect(Object.keys(cup).sort()).toEqual(["groups", "rank", "scores", "seed", "team"]);
  });
});
