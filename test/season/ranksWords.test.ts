// What the tables say.
import { describe, expect, it } from "vitest";
import { ANIMALS, ADJECTIVES } from "../../server/season/names";
import { boardLine, chaseLine, countryName, FORGOTTEN, KEPT, NOT_DELETED, NOT_NAMED, type RankNews, rankNews, spotOf, stateLine, whereLine, worthOf } from "../../src/season/ranksWords";
import type { State } from "../../src/season/ranks";
import { BOARDS, type Known, type Place, type Standing } from "../../src/sim/season/talk";
import { EVERY_LETTER } from "../../src/ui/labels";

const MONDAY = 20808; // 21 December 2026
const place = (more: Partial<Place> = {}): Place => ({ points: 102, place: 124, of: 3580, next: 108, ...more });

describe("a country's own name", () => {
  it("is as short as people say it", () => {
    expect(countryName("PH")).toBe("Philippines");
    expect(countryName("US")).toBe("US");
    expect(countryName("CN")).toBe("China");
    expect(countryName("CD")).toMatch(/Congo/);
  });

  it("is nothing where there is none, whatever stands there instead of one", () => {
    for (const none of ["", "XX", "T1", "ZZ", "ph", "Philippines", "<b>"]) expect(countryName(none), none).toBe("");
  });
});

describe("a place on a table", () => {
  it("is a number, with a comma where thousands end", () => {
    expect([1, 12, 12_345].map(spotOf)).toEqual(["#1", "#12", "#12,345"]);
    expect(worthOf("week", 1200)).toBe("1,200");
    expect(worthOf("cup", 23)).toBe("+23");
    expect(worthOf("cup", 0)).toBe("0");
  });

  it("says how far it is to whoever is next", () => {
    expect(chaseLine("week", place())).toBe("6 more to move up");
    expect(chaseLine("week", place({ next: null, place: 1 }))).toBe("Nobody is ahead of you");
    expect(chaseLine("season", place({ next: null, place: 1, of: 1 }))).toBe("The first one on it");
    expect(chaseLine("week", null)).toBe("One match puts you on it");
    expect(chaseLine("cup", null)).toBe("One cup match puts you on it");
  });
});

describe("a table", () => {
  it("says what is counted on it, and for how long", () => {
    expect(boardLine("week", MONDAY)).toBe("Your ten best matches, 7 days left");
    expect(boardLine("cup", MONDAY + 6)).toBe("What you win the three cup matches by, last day");
    expect(boardLine("season", MONDAY)).toBe("All your weeks together, until 14 February");
    expect(boardLine("season", MONDAY + 7 * 8)).toBe("All your weeks together, until 11 April");
  });
});

describe("the way to the tables", () => {
  const at = (world: number, home: number | null) => ({ world: place({ place: world }), home: home === null ? null : place({ place: home }) });

  it("says where somebody stands, or what there is to see", () => {
    expect(whereLine(at(1240, 3), "PH")).toBe("World #1,240, Philippines #3");
    expect(whereLine(at(12, 3), "")).toBe("World #12");
    expect(whereLine(at(12, null), "PH")).toBe("World #12");
    expect(whereLine(null, "PH")).toBe("World and Philippines");
    expect(whereLine(null, "")).toBe("Your place in the world");
  });
});

describe("after a match", () => {
  const nobody: Standing = { week: null, season: null, cup: null };
  const known = (standing: Partial<Standing>, was?: Partial<Standing>, country = "PH"): Known => ({
    t: "ok", name: "Swift Otter 27", country, tickets: [], standing: { ...nobody, ...standing }, ...(was && { was: { ...nobody, ...was } }),
  });

  it("says where it has brought somebody, in the world and at home", () => {
    const news = rankNews(known({ week: { world: place({ place: 12 }), home: place({ place: 3 }) } }, { week: { world: place({ place: 17 }), home: place({ place: 4 }) } }), "week");
    expect(news).toEqual<RankNews>({ board: "week", world: "#12", home: "#3", country: "Philippines", up: 5, first: false });
  });

  it("says no more than it knows", () => {
    expect(rankNews(known({ week: { world: place({ place: 12 }), home: null } }, {}, ""), "week")).toEqual({ board: "week", world: "#12", home: "", country: "", up: 0, first: true });
    // Somebody who was at the top already, or has fallen because others have played, has not gone up.
    expect(rankNews(known({ week: { world: place({ place: 12 }), home: null } }, { week: { world: place({ place: 11 }), home: null } }), "week")?.up).toBe(0);
    // A server that says nothing of before: then nobody knows that it is the first time.
    expect(rankNews(known({ week: { world: place({ place: 12 }), home: null } }), "week")?.first).toBe(false);
    expect(rankNews(known({}), "week")).toBeNull();
    expect(rankNews(null, "week")).toBeNull();
  });
});

describe("whatever is wrong", () => {
  it("is said in a sentence, with what becomes of the matches", () => {
    for (const state of ["away", "closed", "old", "wait"] satisfies State[]) expect(stateLine(state)).toMatch(/^[A-Z].*[^.]$/);
    expect(stateLine("closed")).toMatch(/tomorrow/);
    expect(["", "ok"].map((s) => stateLine(s as State))).toEqual(["", ""]);
  });
});

it("nothing here is said with a letter that the game does not have, nor with a long dash", () => {
  const all = [...KEPT, FORGOTTEN, NOT_DELETED, NOT_NAMED, ...BOARDS.flatMap((b) => [boardLine(b, MONDAY), chaseLine(b, null), chaseLine(b, place())]), ...(["away", "closed", "old", "wait"] as const).map(stateLine)];
  for (const words of all) for (const letter of words) expect(EVERY_LETTER.includes(letter), `${letter} in ${words}`).toBe(true);
  // The longest name there can be still has room in a line.
  const longest = (words: readonly string[]): number => Math.max(...words.map((w) => w.length));
  expect(longest(ADJECTIVES) + longest(ANIMALS)).toBeLessThanOrEqual(16);
});
