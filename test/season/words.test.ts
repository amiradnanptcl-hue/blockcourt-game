// What the season's pages say.
import { describe, expect, it } from "vitest";
import { DIVISIONS, MARKS } from "../../src/season/league";
import type { Finished } from "../../src/season/points";
import { begun, finished, type Season } from "../../src/season/season";
import { goalsOf } from "../../src/season/today";
import { KINDS, nextStop, TRACKS } from "../../src/season/track";
import {
  balanceOf,
  barOf,
  boostLine,
  playLine,
  cupLine,
  daysLine,
  gainLine,
  goalsDone,
  homeLine,
  KIND_LABELS,
  leagueLine,
  nextLine,
  resultLine,
  rewardRows,
  seasonTitle,
  stopLine,
  timeLeft,
  weekLine,
  weekMatchLabel,
} from "../../src/season/words";
import { NO_CUPS } from "../../src/cup/cupStore";
import { readProgress } from "../../src/progress/ladder";
import { EVERY_LETTER } from "../../src/ui/labels";
import { asTheRuleSays } from "../ui/rule";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MONDAY = 20808; // 21 December 2026
const s = begun(MONDAY);
const at = (more: Partial<Season>): Season => ({ ...s, ...more });

describe("the head of the season's page", () => {
  it("counts the season and its weeks", () => {
    expect([1, 2, 10].map(seasonTitle)).toEqual(["Season One", "Season Two", "Season Ten"]);
    expect(seasonTitle(23)).toBe("Season 23");
    expect(weekLine(MONDAY)).toBe("Week 1 of 8, 7 days left");
    expect(weekLine(MONDAY + 5)).toBe("Week 1 of 8, 2 days left");
    expect(weekLine(MONDAY + 6)).toBe("Week 1 of 8, last day");
    expect(weekLine(MONDAY + 7)).toBe("Week 2 of 8, 7 days left");
  });

  it("says how long the day goes on", () => {
    expect(timeLeft(MONDAY * DAY)).toBe("24 h left");
    expect(timeLeft(MONDAY * DAY + 18.5 * HOUR)).toBe("5 h left");
    expect(timeLeft(MONDAY * DAY + 23.5 * HOUR)).toBe("30 min left");
    expect(timeLeft((MONDAY + 1) * DAY - 1000)).toBe("1 min left");
  });
});

describe("today", () => {
  it("counts the goals that are done, and the match days", () => {
    const [a, b, c] = goalsOf(MONDAY).map((g) => g.need) as [number, number, number];
    expect(goalsDone(s)).toBe(0);
    expect(goalsDone(at({ goals: [a, b - 1, c] }))).toBe(2);
    expect(daysLine(at({ days: 0b0010011 }))).toBe("3 of 5");
    expect(daysLine(at({ days: 0b1111111 }))).toBe("Done");
  });

  // Half the width of a phone is all that the button has, and a badge stands in it.
  it("says on the home screen how the day's goals stand, in twenty letters", () => {
    const [a, b, c] = goalsOf(MONDAY).map((g) => g.need) as [number, number, number];
    const lines = [at({}), at({ goals: [a, 0, 0] }), at({ goals: [a, b, 0] }), at({ goals: [a, b, c] })].map(homeLine);
    expect(lines).toEqual(["3 new goals today", "1 of 3 goals today", "2 of 3 goals today", "All 3 goals done"]);
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(20);
  });

  it("offers the boost for the first match of the day, and not again", () => {
    expect(boostLine(s, "planned")).toBe("First match today: 1,000 force");
    expect(boostLine(at({ days: 1 }), "planned")).toBe("");
    // Tuesday, with Monday played.
    expect(boostLine(at({ day: MONDAY + 1, days: 1 }), "planned")).not.toBe("");
    expect(boostLine(s, "hidden")).toBe("");
  });

  it("names what a match is to bring only where it also says that nothing is paid yet", () => {
    for (const told of [true, false]) {
      const line = playLine(s, "planned", told);
      expect(/force|ATOS/.test(line)).toBe(told);
      // There is a line either way, so that the button does not change its shape from one part to the next.
      expect(line).not.toBe("");
      expect(playLine(at({ days: 1 }), "planned", told)).toBe("");
      expect(playLine(s, "hidden", told)).toBe("");
    }
  });

  it("says how the Weekly Cup stands", () => {
    expect(cupLine(s)).toBe("Three matches, the same for everybody");
    expect(cupLine(at({ cup: [[9, 5], null, null] }))).toBe("1 of 3 won");
    expect(cupLine(at({ cup: [[9, 5], [7, 9], null] }))).toBe("1 of 3 won");
    expect(cupLine(at({ cup: [[9, 5], [10, 9], [8, 4]] }))).toBe("It is yours. Win by more");
    expect([0, 1, 2].map(weekMatchLabel)).toEqual(["Play Easy", "Play Medium", "Play Hard"]);
    expect(resultLine(null)).toBe("Not played");
    expect(resultLine([12, 9])).toBe("12:9");
  });
});

describe("the league's line", () => {
  it("says how far it is to the next division, or to stay", () => {
    expect(leagueLine(s)).toBe("50 more to go up to Silver");
    expect(leagueLine(at({ best: [20, 10] }))).toBe("20 more to go up to Silver");
    expect(leagueLine(at({ best: [30, 20] }))).toBe("Enough for Silver on Monday");
    expect(leagueLine(at({ division: 2, best: [20] }))).toBe("30 more to stay in Gold");
    expect(leagueLine(at({ division: 4, best: [30] }))).toBe("90 more to stay in Legend");
    expect(leagueLine(at({ division: 4, best: [30, 30, 30, 30] }))).toBe("Enough to stay in Legend");
  });

  it("has something to say in every division for any week", () => {
    for (let division = 0; division < DIVISIONS.length; division++) {
      for (let sum = 0; sum <= 300; sum += 5) {
        const best = Array.from({ length: 10 }, () => 0);
        for (let i = 0; i < 10; i++) best[i] = Math.min(30, Math.max(0, sum - 30 * i));
        const line = leagueLine(at({ division, best }));
        expect(line).toContain(DIVISIONS[sum < (MARKS[division]?.down ?? 0) ? division : Math.min(division + 1, 4)]);
        expect(line).not.toMatch(/Infinity|undefined|NaN|\b0 more|-/);
      }
    }
  });
});

describe("a look of the track", () => {
  const track = TRACKS[0]!;
  const one = (kind: string) => track.find((stop) => stop.kind === kind)!;

  it("says how far off it is, or that it is on", () => {
    const shoes = one("shoes");
    expect(stopLine(shoes, shoes.at - 12, false)).toBe("12 more points open them");
    expect(stopLine(shoes, shoes.at - 1, false)).toBe("1 more point opens them");
    expect(stopLine(shoes, shoes.at, true)).toBe("Your team has them on");
    expect(stopLine(one("kit"), 9999, true)).toBe("Your team has it on");
    expect(stopLine(one("kit"), 9999, false)).toBe("Tap it to put it on");
    expect(stopLine(one("joy"), 9999, true)).toBe("Whoever scores for you does it");
    expect(stopLine(one("ball"), 9999, true)).toBe("You play with this one");
    expect(stopLine(one("ball"), 0, false)).toMatch(/^\d+ more points open it$/);
  });

  it("is of a kind that has a name", () => {
    for (const kind of KINDS) expect(KIND_LABELS[kind]).toBe(asTheRuleSays(KIND_LABELS[kind]));
  });

  it("is what the chip looks forward to", () => {
    expect(nextLine(at({ points: 12 }))).toBe("8 to Cherry");
    expect(nextLine(at({ points: 20 }))).toBe("30 to Salute");
    expect(nextStop(1, 99_999)).toBeNull();
    expect(nextLine(at({ points: 99_999 }))).toBe("Every look is open");
  });
});

describe("what is to be had in the Atoshi app", () => {
  const rows = rewardRows(s, readProgress(""), NO_CUPS);

  it("names the amounts that were decided", () => {
    const amounts = rows.map((r) => r.amount);
    expect(amounts).toContain("200");
    expect(amounts).toContain("1,000");
    expect(rows.find((r) => r.what === "Today's Goals")).toMatchObject({ kind: "atos", amount: "200" });
    expect(rows.find((r) => r.what === "Five Match Days")).toMatchObject({ kind: "atos", amount: "1,000" });
    expect(rows.find((r) => r.what === "First Match Today")).toMatchObject({ kind: "force", amount: "1,000" });
    expect(rows.find((r) => r.what === "The League")).toMatchObject({ kind: "atos", amount: "Up to 2,000" });
  });

  it("has nothing in it for an online win, and nothing that is bought", () => {
    for (const { what, how } of rows) expect(`${what} ${how}`).not.toMatch(/online|buy|bought|pay|stake|bet/i);
  });

  it("says how much force for good somebody has reached", () => {
    expect(rows.find((r) => r.what === "Steps and Cups")?.how).toBe("0 of 500 reached, for good");
  });

  it("is said by the rule of the buttons, and in letters that the game has", () => {
    for (const { what, how, amount } of rows) {
      expect(what).toBe(asTheRuleSays(what));
      for (const letter of `${what}${how}${amount}`) expect(EVERY_LETTER.includes(letter), `${letter} in ${what}`).toBe(true);
    }
  });
});

describe("the test balance", () => {
  const NOW = 1_000 * DAY;

  it("is the ATOS that have come in, and the force for good", () => {
    expect(balanceOf({ atos: 0, boostUntil: 0 }, 0, NOW)).toEqual({ atos: "0", force: "0", how: "Force for your mining" });
    expect(balanceOf({ atos: 21_400, boostUntil: NOW - 1 }, 35, NOW)).toEqual({ atos: "21,400", force: "35", how: "Force for your mining" });
  });

  it("has the day's boost in it for as long as that lasts, and says how long", () => {
    const at = (left: number) => balanceOf({ atos: 200, boostUntil: NOW + left }, 35, NOW);
    expect(at(DAY)).toMatchObject({ force: "1,035", how: "Force, boosted for 24 h" });
    expect(at(21.2 * HOUR).how).toBe("Force, boosted for 21 h");
    expect(at(HOUR).how).toBe("Force, boosted for 1 h");
    expect(at(HOUR / 2).how).toBe("Force, boosted for 30 min");
    expect(at(1).how).toBe("Force, boosted for 1 min");
  });

  it("is told row by row: what has come in is marked, and says when there is more", () => {
    const [a, b, c] = goalsOf(MONDAY).map((g) => g.need) as [number, number, number];
    const rows = (season: Season, test = true) => rewardRows(season, readProgress(""), NO_CUPS, test);
    expect(rows(s).filter((r) => r.done)).toEqual([]);
    const done = rows(at({ days: 0b0011111, goals: [a, b, c] })).filter((r) => r.done);
    expect(done.map((r) => r.what)).toEqual(["First Match Today", "Today's Goals", "Five Match Days"]);
    for (const { what, how } of done) {
      expect(how).toMatch(/tomorrow|Monday/);
      expect(how.length, what).toBeLessThanOrEqual(40);
      for (const letter of how) expect(EVERY_LETTER.includes(letter), `${letter} in ${what}`).toBe(true);
    }
    // Nothing has come in while it is only planned.
    expect(rows(at({ days: 0b0011111, goals: [a, b, c] }), false).filter((r) => r.done)).toEqual([]);
  });
});

describe("what a match has brought, on the page after it", () => {
  const match = (more: Partial<Finished> = {}): Finished => ({ level: 1, won: true, size: 5, court: "arena", cup: -1, score: [20, 12], counts: [0, 0], ...more });

  it("says how far it is to the next look", () => {
    const after = finished(begun(MONDAY), match({ level: -1 }));
    expect(gainLine(after)).toBe(nextLine(after.season));
  });

  it("speaks of the day's goals when one of them has been done", () => {
    const s = begun(MONDAY);
    const [, second] = goalsOf(MONDAY);
    const after = finished(s, match({ won: false, counts: [second.need, 0] }));
    expect(gainLine(after)).toBe(`${goalsDone(after.season)} of 3 goals today`);
  });

  it("says that the boost has begun, in the test, if it was the first match of the day", () => {
    const after = finished(begun(MONDAY), match());
    expect(gainLine(after, true)).toBe("1,000 force for 24 hours");
    expect(gainLine(after, false)).not.toMatch(/force/);
  });

  it("shows how far the bar to the next look has gone, and from where", () => {
    // From 10 of 20 to 30 of 50: past the first look, so the bar begins anew at it.
    expect(barOf(1, 10, 30)).toEqual([0, 1 / 3]);
    expect(barOf(1, 20, 35)).toEqual([0, 0.5]);
    expect(barOf(1, 30, 35)).toEqual([1 / 3, 0.5]);
    expect(barOf(1, 9000, 9020)).toEqual([1, 1]);
  });
});
