// What a phone keeps of a season, and what it makes of a text that is broken or made up.
import { describe, expect, it } from "vitest";
import { begun, finished, type Season } from "../../src/season/season";
import { readSeason, writeSeason } from "../../src/season/seasonStore";

const DAY = 20812;
const played: Season = finished({ ...begun(DAY), division: 2, cups: 3, past: [{ number: 1, points: 700, division: 2 }], moved: { from: 1, to: 2, points: 120, season: 0 } }, { level: 1, won: true, size: 5, court: "beach", cup: 1, score: [14, 9], counts: [3, 4] }).season;

describe("the season kept as text", () => {
  it("comes back as it was", () => {
    expect(readSeason(writeSeason(played), DAY)).toEqual(played);
    expect(writeSeason(played).length).toBeLessThan(400);
  });

  it("begins one for somebody who has none, and for a text that is no season", () => {
    for (const text of ["", "null", "[]", "{", "7", '"x"', "{}"]) expect(readSeason(text, DAY)).toEqual(begun(DAY));
  });

  it("is brought to the day it is read on", () => {
    expect(readSeason(writeSeason(played), DAY + 1)).toMatchObject({ day: DAY + 1, goals: [0, 0, 0], points: played.points });
  });

  it("takes nothing that does not add up", () => {
    const with_ = (more: object): Season => readSeason(JSON.stringify({ ...played, ...more }), DAY);
    expect(with_({ points: -5 }).points).toBe(0);
    expect(with_({ points: 1.5 }).points).toBe(0);
    expect(with_({ division: 9 }).division).toBe(0);
    expect(with_({ goals: [1, 2] }).goals).toEqual([0, 0, 0]);
    expect(with_({ days: 1000 }).days).toBe(0);
    expect(with_({ best: ["x"] }).best).toEqual([]);
    expect(with_({ best: Array.from({ length: 50 }, () => 30) }).best).toEqual([]);
    expect(with_({ cup: [[1, 1], null, null] }).cup).toEqual([null, null, null]);
    expect(with_({ past: [{ number: "a" }] }).past).toEqual([]);
    expect(with_({ moved: { from: 0 } }).moved).toBeNull();
    expect(with_({ day: "tomorrow" })).toEqual(begun(DAY));
  });
});
