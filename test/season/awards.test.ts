// What is told of after a match, and on a Monday: one piece of news to a page.
import { describe, expect, it } from "vitest";
import { type Award, awardsOf, movedAward } from "../../src/season/awards";
import type { Finished } from "../../src/season/points";
import { asOf, begun, finished, type Season } from "../../src/season/season";
import { goalsOf } from "../../src/season/today";
import { trackOf } from "../../src/season/track";
import { asTheRuleSays } from "../ui/rule";

const MONDAY = 20808;
const s = begun(MONDAY);
const win: Finished = { level: 0, won: true, size: 5, court: "arena", cup: -1, score: [12, 8], counts: [0, 0] };
const at = (more: Partial<Season>): Season => ({ ...s, ...more });
const full = (day: number) => goalsOf(day).map((g) => g.need) as unknown as [number, number, number];
const told = (from: Season, m: Finished = win, rewards: "planned" | "hidden" = "planned"): readonly Award[] => awardsOf(from, finished(from, m), rewards);
/** Another match ends it: a match day more, and whatever the day's goals still miss. */
const [first, second, third] = full(MONDAY);
const last = at({ goals: [first, second, third - 1] });
const does: Finished = { ...win, counts: [0, 1] };

describe("the news of a match", () => {
  it("is none as a rule", () => {
    expect(told(at({ points: 21 }))).toEqual([]);
  });

  it("is the look that has opened, and it can be put on", () => {
    const [look, ...more] = told(at({ points: 15 }));
    expect(more).toEqual([]);
    expect(look).toMatchObject({ label: "New Look", name: "Cherry", art: { kind: "look", stop: trackOf(1)[0] } });
    expect(look!.line).toBe("Shoes for your whole team");
  });

  it("is the last of two that have opened together, and names the other", () => {
    const m: Finished = { ...win, level: 2 };
    const award = told(at({ points: 19, goals: [first, second, third - 1], days: 0b0011110 }), { ...m, counts: [0, 1] }).find((a) => a.art.kind === "look");
    expect(award!.name).toBe("Mint");
    expect(award!.line).toContain("Salute");
  });

  it("is the third of the day's goals, with what the app is to give for them and that it does not yet", () => {
    const award = told(last, does).find((a) => a.label === "Today's Goals")!;
    expect(award.name).toBe("All Three");
    expect(award.art).toEqual({ kind: "atos" });
    expect(award.line).toBe("200 verifying ATOS for this, once rewards open in the Atoshi app. Nothing is paid yet");
    expect(told(last, does, "hidden").find((a) => a.label === "Today's Goals")!.line).not.toMatch(/ATOS|Atoshi/);
  });

  it("is the fifth match day", () => {
    const award = told(at({ points: 21, days: 0b1111000 })).find((a) => a.label === "Match Days")!;
    expect(award.name).toBe("Five Days");
    expect(award.line).toContain("1,000 verifying ATOS");
    expect(told(at({ points: 21, days: 0b1110000 }))).toEqual([]);
  });

  it("is the Weekly Cup, once it is won", () => {
    const m: Finished = { ...win, cup: 2, score: [9, 8] };
    const award = told(at({ points: 21, cup: [[9, 1], [9, 2], null] }), m)[0]!;
    expect(award).toMatchObject({ label: "Weekly Cup", name: "It Is Yours", art: { kind: "cup" } });
  });

  it("begins with what is rarest", () => {
    const all = told(at({ points: 19, goals: [first, second, third - 1], days: 0b1111000, cup: [[9, 1], [9, 2], null] }), { ...does, cup: 2, score: [9, 8] });
    expect(all.map((a) => a.label)).toEqual(["Weekly Cup", "Match Days", "Today's Goals", "New Look"]);
  });
});

describe("the news of a Monday", () => {
  const week = (more: Partial<Season>) => movedAward(asOf(at({ points: 60, ...more }), MONDAY + 7), "planned");
  /** The last week of the season is over. */
  const end = (more: Partial<Season>) => movedAward(asOf({ ...begun(MONDAY + 49), points: 700, ...more }, MONDAY + 56), "planned")!;

  it("is a division up, or down, or none if nothing has changed", () => {
    expect(week({ best: [30, 30] })).toMatchObject({ label: "The League", name: "Silver", art: { kind: "badge", division: 1 }, line: "One division up. Your best matches brought 60 points" });
    expect(week({ division: 2, best: [10] })).toMatchObject({ name: "Silver", line: "One division down. Ten good matches take you back up" });
    expect(week({ best: [10] })).toBeNull();
  });

  it("is the season's end, once in eight weeks", () => {
    const award = end({ best: [30, 30] });
    expect(award.label).toBe("Season One Is Over");
    expect(award.name).toBe("Silver");
    expect(award.line).toContain("You keep every look");
    expect(award.line).toContain("100 verifying ATOS");
  });

  it("is said by the rule of the buttons", () => {
    for (const award of [week({ best: [30, 30] }), end({ best: [30, 30] }), ...told(last, does)]) {
      expect(award!.label).toBe(asTheRuleSays(award!.label));
      expect(award!.name).toBe(asTheRuleSays(award!.name));
    }
  });
});
