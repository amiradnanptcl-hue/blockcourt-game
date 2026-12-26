// What the championship says: short sentences that anybody understands, one thing at a time.
import { describe, expect, it } from "vitest";
import { newCup, nextMatch, play, programme } from "../../src/cup/cup";
import { type Cups, NO_CUPS, started, took } from "../../src/cup/cupStore";
import { afterLine, CUP_LABELS, endLine, endTitle, groupsFirst, homeLine, matchName, pickLine, PLACE_LABELS, playLabel, ROUND_LABELS, rowLabel, seat } from "../../src/cup/words";
import { asTheRuleSays } from "../ui/rule";

const WIN = [12, 9] as const;
const LOSS = [8, 11] as const;
const through = (results: string, from: Cups = started(NO_CUPS, 0, "cobras", 7)): Cups => {
  let s = from;
  for (const r of results) s = took(s, r === "W" ? WIN : LOSS);
  return s;
};
/** What is said after the last of these matches. */
const after = (results: string): string => {
  const before = through(results.slice(0, -1)).cup!;
  return afterLine(play(before, results.at(-1) === "W" ? WIN : LOSS));
};

describe("the names of things", () => {
  it("follow the rule of the buttons", () => {
    for (const label of [...CUP_LABELS, ...ROUND_LABELS, ...PLACE_LABELS]) expect(label).toBe(asTheRuleSays(label));
  });

  it("say which match it is", () => {
    const all = programme(newCup(0, "frost", 1));
    expect([0, 4, 8, 12, 14, 15].map((i) => matchName(all[i]!))).toEqual(["Day 1", "Day 2", "Day 3", "Semi-Final", "Third Place", "Final"]);
  });
});

describe("the button that begins the next match", () => {
  it("says which one it is, by the rule of the buttons", () => {
    const all = programme(newCup(0, "frost", 1));
    const said = [0, 4, 12, 14, 15].map((i) => playLabel(all[i]!));
    expect(said).toEqual(["Play Day 1", "Play Day 2", "Play the Semi-Final", "Play for Third Place", "Play the Final"]);
    for (const label of said) expect(label).toBe(asTheRuleSays(label));
  });
});

describe("a place in the knock-out that nobody has yet", () => {
  it("says who will have it", () => {
    const all = programme(newCup(0, "frost", 1));
    const seats = all.slice(12).map((f) => [seat(f, 0), seat(f, 1)]);
    expect(seats).toEqual([
      ["1st in Group A", "2nd in Group B"],
      ["1st in Group B", "2nd in Group A"],
      ["Semi-Final Loser", "Semi-Final Loser"],
      ["Semi-Final Winner", "Semi-Final Winner"],
    ]);
    for (const label of seats.flat()) expect(label).toBe(asTheRuleSays(label));
  });
});

describe("a row of a table, read out", () => {
  it("says all of it in words", () => {
    const row = { team: "frost", played: 3, won: 2, lost: 1, scored: 30, against: 24, points: 5 } as const;
    expect(rowLabel(row, 0)).toBe("1st, Frost: 2 won, 1 lost, 6 up, 5 points");
    expect(rowLabel({ ...row, scored: 20 }, 2)).toBe("3rd, Frost: 2 won, 1 lost, 4 down, 5 points");
    expect(rowLabel({ ...row, scored: 24, points: 1 }, 3)).toBe("4th, Frost: 2 won, 1 lost, level, 1 point");
  });
});

describe("the home screen", () => {
  it("says what is next in the championship that is on", () => {
    expect(homeLine(through(""))).toBe("Next: Day 1");
    expect(homeLine(through("W"))).toBe("Next: Day 2");
    expect(homeLine(through("WWW"))).toBe("Next: Semi-Final");
    expect(homeLine(through("WWWW"))).toBe("Next: Final");
    expect(homeLine(through("WWWL"))).toBe("Next: Third Place");
  });

  it("says what there is to win when none is on", () => {
    expect(homeLine(NO_CUPS)).toBe("Eight teams, one cup");
    expect(homeLine(through("LLL"))).toBe("Eight teams, one cup");
    expect(homeLine(through("WWWWW"))).toBe("1 of 24 cups won");
    expect(homeLine({ ...NO_CUPS, won: [["frost", "cobras"], ["frost"], []] })).toBe("3 of 24 cups won");
  });

  // Half the width of a phone is all that the button has, and a cup stands in it.
  it("never takes more than twenty letters for it", () => {
    for (const way of ["", "W", "WW", "WWW", "WWWW", "WWWL", "WWWWW", "LLL"]) expect(homeLine(through(way)).length).toBeLessThanOrEqual(20);
  });
});

describe("the choice of a cup", () => {
  it("says how hard it is and what it opens", () => {
    expect(pickLine(NO_CUPS, 0)).toBe("Five matches on Easy. Win it to open the Silver Cup");
    expect(pickLine({ ...NO_CUPS, won: [["frost"], [], []] }, 0)).toBe("Five matches on Easy, each harder than the last");
    expect(pickLine({ ...NO_CUPS, won: [["frost"], [], []] }, 1)).toBe("Five matches on Medium. Win it to open the Gold Cup");
    expect(pickLine({ ...NO_CUPS, won: [["frost"], ["frost"], []] }, 2)).toBe("Five matches on Hard, each harder than the last");
  });

  it("says what opens the one that is closed", () => {
    expect(pickLine(NO_CUPS, 1)).toBe("Win the Bronze Cup to open this one");
    expect(pickLine(NO_CUPS, 2)).toBe("Win the Silver Cup to open this one");
  });

  it("says when the computer is going to hold back", () => {
    expect(pickLine({ ...NO_CUPS, won: [["frost"], [], []], missed: 1 }, 1)).toBe("Five matches on Medium. The computer holds back a little this time");
    // On the first there is nothing easier to hold back to, but for its later rounds: it says so all the same.
    expect(pickLine({ ...NO_CUPS, missed: 2 }, 0)).toBe("Five matches on Easy. The computer holds back a little this time");
  });
});

describe("after a match", () => {
  it("says what it was worth", () => {
    expect(after("W")).toBe("Two points for the Cobras");
    expect(after("L")).toBe("One point for the Cobras");
    expect(after("WW")).toBe("Two points for the Cobras");
    expect(after("WWW")).toBe("The Cobras are through to the semi-finals");
    expect(after("LLL")).toBe("The Cobras are out of the Bronze Cup");
    expect(after("WWWW")).toBe("The Cobras are in the final");
    expect(after("WWWL")).toBe("The Cobras play for third place");
    expect(after("WWWWW")).toBe("The Cobras win the Bronze Cup");
    expect(after("WWWWL")).toBe("Second place for the Cobras");
    expect(after("WWWLW")).toBe("Third place for the Cobras");
    expect(after("WWWLL")).toBe("Fourth place for the Cobras");
  });
});

describe("what the page opens on", () => {
  const opens = (results: string, looked = results.length): boolean => groupsFirst(through(results).cup!, looked < results.length ? through(results.slice(0, looked)).cup! : null);

  it("is the tables for as long as the groups go on, and then who meets whom", () => {
    expect(["", "W", "WL"].map((r) => opens(r))).toEqual([true, true, true]);
    expect(["WWW", "WWWW", "WWWWL"].map((r) => opens(r))).toEqual([false, false, false]);
  });

  it("is the tables once more after the last match in the group, whether it goes on from there or not", () => {
    expect(opens("WWW", 2)).toBe(true);
    expect(opens("LLL", 2)).toBe(true);
    expect(opens("WWWW", 3)).toBe(false);
    expect(opens("WWWWW", 4)).toBe(false);
  });
});

describe("at the end of it", () => {
  it("says how it went", () => {
    expect(endTitle(through("WWWWW").cup!)).toBe("Champions");
    expect(endTitle(through("WWWWL").cup!)).toBe("Second Place");
    expect(endTitle(through("WWWLW").cup!)).toBe("Third Place");
    expect(endTitle(through("WWWLL").cup!)).toBe("Fourth Place");
    expect(endTitle(through("LLL").cup!)).toBe("Out in the Groups");
  });

  it("says what it has opened, or how many cups that makes, or who won it instead", () => {
    const first = through("WWWWW");
    expect(endLine(first)).toBe("The Silver Cup is open");
    expect(endLine(through("WWWWW", started(first, 0, "frost", 3)))).toBe("2 of 24 cups are yours");
    expect(endLine(through("WWWWW", started({ ...NO_CUPS, won: [["frost"], ["frost"], []] }, 2, "frost", 3)))).toBe("Nobody plays better. 3 of 24 cups are yours");
    expect(endLine(through("LLL"))).toMatch(/^The \w+ won it\. The computer holds back a little next time$/);
    expect(endLine(through("LLL"))).not.toContain("Cobras");
  });

  it("knows which match is next all the way there", () => {
    expect(nextMatch(through("WWWW").cup!)).not.toBeNull();
  });
});
