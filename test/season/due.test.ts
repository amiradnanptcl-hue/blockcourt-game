// What a season has earned somebody from the Atoshi app. Each thing has a name, so that it is never given twice.
import { describe, expect, it } from "vitest";
import { dueOf } from "../../src/season/due";
import { begun, type Season } from "../../src/season/season";
import { goalsOf } from "../../src/season/today";

const MONDAY = 20808;
const s = begun(MONDAY);
const at = (more: Partial<Season>): Season => ({ ...s, ...more });
const full = (day: number) => goalsOf(day).map((g) => g.need) as unknown as [number, number, number];

describe("what is due", () => {
  it("is nothing before the first match", () => {
    expect(dueOf(s)).toEqual([]);
  });

  it("is the boost for the first match of a day, by that day's name", () => {
    expect(dueOf(at({ days: 1 }))).toEqual([{ id: `boost:${MONDAY}`, atos: 0, boost: 1000 }]);
    // Tuesday, with only Monday played.
    expect(dueOf(at({ day: MONDAY + 1, days: 1 }))).toEqual([]);
    expect(dueOf(at({ day: MONDAY + 1, days: 0b11 }))[0]?.id).toBe(`boost:${MONDAY + 1}`);
  });

  it("is 200 ATOS for the day's three goals, and nothing for two of them", () => {
    const [a, b, c] = full(MONDAY);
    expect(dueOf(at({ goals: [a, b, c - 1] }))).toEqual([]);
    expect(dueOf(at({ goals: [a, b, c] }))).toEqual([{ id: `goals:${MONDAY}`, atos: 200, boost: 0 }]);
  });

  it("is 1,000 ATOS for five match days of a week, by that week's name", () => {
    expect(dueOf(at({ day: MONDAY + 6, days: 0b0001111 }))).toEqual([]);
    const five = dueOf(at({ day: MONDAY + 6, days: 0b0011111 }));
    expect(five).toEqual([{ id: `days:${s.week}`, atos: 1000, boost: 0 }]);
    // Six and seven bring no more: it is the same thing.
    expect(dueOf(at({ day: MONDAY + 6, days: 0b0111111 }))).toEqual(five);
  });

  it("is what the division was worth in which a season was ended, and nothing for Bronze", () => {
    const past = [0, 1, 4].map((division, k) => ({ number: k + 1, points: 300, division }));
    expect(dueOf(at({ number: 4, past }))).toEqual([
      { id: "league:2", atos: 100, boost: 0 },
      { id: "league:3", atos: 2000, boost: 0 },
    ]);
  });

  it("never has one name twice, whatever has been reached", () => {
    const past = [1, 2, 3].map((number) => ({ number, points: 900, division: 4 }));
    const all = dueOf(at({ number: 4, days: 127, goals: full(MONDAY), past })).map((d) => d.id);
    expect(all).toHaveLength(6);
    expect(new Set(all).size).toBe(all.length);
  });
});
