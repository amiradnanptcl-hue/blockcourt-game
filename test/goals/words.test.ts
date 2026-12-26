// What is said of stars: what they are for, and never two pieces of news at once.
import { describe, expect, it } from "vitest";
import { LOOKS } from "../../src/goals/looks";
import { ballLine, countLine, HOW, starCount, starLine } from "../../src/goals/words";
import { starred, START } from "../../src/progress/ladder";

const [, second, third] = LOOKS;

describe("the line under the stars of a match", () => {
  it("says how many more open the next ball", () => {
    expect(starLine(0, 1)).toBe(`${second!.stars - 1} more stars open the ${second!.name} ball`);
    expect(starLine(0, second!.stars - 1)).toBe(`1 more star opens the ${second!.name} ball`);
  });

  it("says so when one has opened, and not what comes after it", () => {
    expect(starLine(second!.stars - 1, second!.stars)).toBe(`The ${second!.name} ball is yours`);
    expect(starLine(second!.stars, second!.stars)).toBe(`${third!.stars - second!.stars} more stars open the ${third!.name} ball`);
  });

  it("has something to say when there is nothing left to open", () => {
    const all = LOOKS.at(-1)!.stars;
    expect(starLine(all, all + 3)).toBe("Every ball is yours");
  });

  it("fits under them on a narrow phone", () => {
    for (let n = 0; n <= 120; n++) expect(starLine(n, n + 1).length).toBeLessThanOrEqual(38);
  });
});

describe("what is said of a ball that is looked at", () => {
  it("is how many more stars it takes, or that it is the one that is played with", () => {
    expect(ballLine(second!, 0)).toBe(`${second!.stars} more stars open it`);
    expect(ballLine(second!, second!.stars - 1)).toBe("1 more star opens it");
    expect(ballLine(second!, second!.stars)).toBe("You play with this one");
    expect(ballLine(LOOKS[0]!, 0)).toBe("You play with this one");
  });
});

describe("the count of somebody's stars on the home screen", () => {
  it("is how many of those the next ball takes, and no more than their number once all are open", () => {
    expect(starCount(0)).toBe(`0 of ${second!.stars}`);
    expect(starCount(second!.stars)).toBe(`${second!.stars} of ${third!.stars}`);
    const all = LOOKS.at(-1)!.stars;
    expect(starCount(all - 1)).toBe(`${all - 1} of ${all}`);
    expect(starCount(all + 7)).toBe(`${all + 7}`);
  });
});

describe("where the stars come from", () => {
  it("is said wherever a ball is picked: a win and the two goals", () => {
    expect(HOW).toMatch(/three stars/);
    expect(HOW).toMatch(/win/);
    expect(HOW).toMatch(/two goals/);
    expect(HOW).not.toMatch(/\.$/);
  });
});

describe("how far a goal has come", () => {
  it("is said once it has begun, and no longer when it is done", () => {
    expect(countLine({ goal: { id: "dunk", need: 2, bit: 0 }, have: 0, done: false })).toBe("");
    expect(countLine({ goal: { id: "dunk", need: 2, bit: 0 }, have: 1, done: false })).toBe("1 of 2");
    expect(countLine({ goal: { id: "dunk", need: 1, bit: 0 }, have: 0, done: false })).toBe("");
    expect(countLine({ goal: { id: "dunk", need: 2, bit: 0 }, have: 2, done: true })).toBe("");
  });
});

describe("the stars somebody has", () => {
  it("only ever grow", () => {
    expect(starred(START, 2).stars).toBe(2);
    expect(starred(starred(START, 2), 0).stars).toBe(2);
    expect(starred(START, 2).played).toBe(START.played);
  });
});
