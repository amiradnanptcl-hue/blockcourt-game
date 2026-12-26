import { describe, expect, it } from "vitest";
import { TestAccount } from "../../src/platform/account";
import { SEASON_ONE } from "../../src/season/calendar";
import { Desk } from "../../src/season/desk";
import type { Finished } from "../../src/season/points";
import { daysDone } from "../../src/season/season";
import { goalsOf } from "../../src/season/today";
import { trackOf } from "../../src/season/track";

const DAY = 86_400_000;
const NOON = SEASON_ONE + 12 * 3_600_000;
const [first, second] = trackOf(1) as [ReturnType<typeof trackOf>[number], ReturnType<typeof trackOf>[number]];

/** A phone with a clock that can be put forward. */
function phone(kept: Record<string, string> = {}) {
  const texts = new Map(Object.entries(kept));
  const clock = { ms: NOON };
  const store = { read: (key: string) => texts.get(key) ?? "", save: (key: string, text: string) => void texts.set(key, text) };
  const open = () => new Desk(store, () => clock.ms, "planned");
  return { texts, clock, open };
}

const win: Omit<Finished, "counts"> = { level: 1, won: true, size: 5, court: "arena", cup: -1, score: [20, 12] };
/** So often somebody who takes part changes what their thumbs do. */
const PLAYED = 400;

describe("the season on a phone", () => {
  it("is kept from one visit to the next", () => {
    const p = phone();
    const desk = p.open();
    desk.begin();
    desk.finish(win, [3, 2], PLAYED);
    expect(desk.season.points).toBeGreaterThanOrEqual(20);
    expect(p.open().season).toEqual(desk.season);
  });

  it("goes on to the next day by itself, whenever somebody looks", () => {
    const p = phone();
    const desk = p.open();
    desk.begin();
    desk.finish(win, [3, 2], PLAYED);
    p.clock.ms += DAY;
    expect(desk.look().goals).toEqual([0, 0, 0]);
    expect(daysDone(desk.season)).toBe(1);
  });

  it("says what a match has to count: the day's second and third goal, as far as they are still missing", () => {
    const p = phone();
    const desk = p.open();
    const [, a, b] = goalsOf(desk.season.day);
    expect(desk.begin().map((g) => [g.id, g.need])).toEqual([[a.id, a.need], [b.id, b.need]]);
    desk.finish(win, [1, 1], PLAYED);
    expect(desk.begin().map((g) => g.need)).toEqual([a.need - 1, b.need - 1]);
  });

  it("does not credit a new day's goals with what was counted for the old ones", () => {
    const p = phone();
    const desk = p.open();
    desk.begin();
    p.clock.ms += DAY;
    const done = desk.finish(win, [50, 50], PLAYED);
    expect(done?.after.season.goals.slice(1)).toEqual([0, 0]);
    // The match itself is one of the new day's.
    expect(daysDone(desk.season)).toBe(1);
  });

  it("does not credit a new week's cup with a match of the old one", () => {
    const p = phone();
    const desk = p.open();
    desk.begin();
    p.clock.ms += 7 * DAY;
    desk.finish({ ...win, level: 0, cup: 0 }, [0, 0], PLAYED);
    expect(desk.season.cup).toEqual([null, null, null]);
    desk.begin();
    desk.finish({ ...win, level: 0, cup: 0 }, [0, 0], PLAYED);
    expect(desk.season.cup[0]).toEqual([20, 12]);
  });

  it("counts nothing for a phone that was left lying there", () => {
    const p = phone();
    const desk = p.open();
    desk.begin();
    expect(desk.finish(win, [5, 5], 4)).toBeNull();
    expect(desk.season.points).toBe(0);
    expect(daysDone(desk.season)).toBe(0);
  });
});

describe("the corner of the home screen", () => {
  it("does not call to somebody who has never played", () => {
    expect(phone().open().fresh).toBe(false);
  });

  it("calls after the first match, until the page has been looked at", () => {
    const p = phone();
    const desk = p.open();
    desk.begin();
    desk.finish({ ...win, won: false }, [0, 0], PLAYED);
    expect(desk.fresh).toBe(true);
    desk.seen();
    expect(desk.fresh).toBe(false);
    expect(p.open().fresh).toBe(false);
  });

  it("calls again on a new day, and when a look has opened", () => {
    const p = phone();
    const desk = p.open();
    desk.begin();
    desk.finish({ ...win, won: false }, [0, 0], PLAYED);
    desk.seen();
    desk.begin();
    desk.finish(win, [0, 0], PLAYED);
    expect(desk.season.points).toBeGreaterThanOrEqual(first.at);
    expect(desk.fresh).toBe(true);
    desk.seen();
    p.clock.ms += DAY;
    desk.look();
    expect(desk.fresh).toBe(true);
  });
});

describe("the looks", () => {
  const rich = (points: number) => phone({ "blockcourt.season": JSON.stringify({ day: Math.floor(NOON / DAY), points }) });

  it("are put on when they are open, and stay on", () => {
    const p = rich(first.at);
    const desk = p.open();
    expect(desk.press(first)).toBe(true);
    expect(desk.wear.shoes).toBe(first.id);
    expect(p.open().wear.shoes).toBe(first.id);
    expect(desk.press(first)).toBe(true);
    expect(desk.wear.shoes).toBe("");
  });

  it("cannot be put on before", () => {
    const desk = rich(first.at).open();
    expect(desk.press(second)).toBe(false);
    expect(desk.wear.joy).toBe("");
  });

  it("are taken off a phone whose text says more than was played for", () => {
    const p = rich(0);
    p.texts.set("blockcourt.looks", JSON.stringify({ shoes: first.id, kit: "champion", joy: "crown" }));
    expect(p.open().wear).toEqual({ kit: "", shoes: "", joy: "" });
  });
});

describe("a Monday", () => {
  it("is told once", () => {
    const p = phone();
    const desk = p.open();
    for (let i = 0; i < 6; i++) {
      desk.begin();
      desk.finish(win, [0, 0], PLAYED);
    }
    expect(desk.monday()).toBeNull();
    p.clock.ms += 7 * DAY;
    expect(desk.monday()?.name).toBe("Silver");
    expect(desk.monday()).toBeNull();
    expect(p.open().monday()).toBeNull();
    expect(desk.season.division).toBe(1);
  });
});

describe("the guide", () => {
  it("opens by itself the first time, and never again", () => {
    const p = phone();
    const desk = p.open();
    expect(desk.guideDue).toBe(true);
    desk.guided();
    expect(desk.guideDue).toBe(false);
    expect(p.open().guideDue).toBe(false);
  });
});

describe("a season in the test", () => {
  const inTest = (p: ReturnType<typeof phone>) => {
    const store = { read: (key: string) => p.texts.get(key) ?? "", save: (key: string, text: string) => void p.texts.set(key, text) };
    const now = () => p.clock.ms;
    const account = new TestAccount(store, now);
    return { account, desk: new Desk(store, now, "test", account) };
  };
  /** A phone on which only so much of the day's third goal is still missing, and so many days of the week are played. */
  const nearly = (missing: number, days: number) => {
    const p = phone();
    const { season } = p.open();
    const [a, b, c] = goalsOf(season.day).map((g) => g.need) as [number, number, number];
    p.texts.set("blockcourt.season", JSON.stringify({ ...season, points: 21, goals: [a, b, c - missing], days }));
    return p;
  };

  it("pays for the day's goals with the match that ends them, once, and says so", () => {
    const { account, desk } = inTest(nearly(1, 0));
    desk.begin();
    expect(account.atos).toBe(0);
    const [news] = desk.finish(win, [0, 1], PLAYED)!.news;
    expect(account.atos).toBe(200);
    expect(news).toMatchObject({ label: "Today's Goals", name: "+200 ATOS", line: "All three are done. Your test balance is now 200 verifying ATOS" });
    for (let k = 0; k < 3; k++) {
      desk.begin();
      desk.finish(win, [9, 9], PLAYED);
    }
    expect(account.atos).toBe(200);
  });

  it("pays for the fifth match day as well, and tells the balance after each of the two", () => {
    // The season begins on a Monday, and this Monday is the fifth day of the week that is played.
    const { account, desk } = inTest(nearly(1, 0b1111000));
    desk.begin();
    const { news } = desk.finish(win, [0, 1], PLAYED)!;
    expect(account.atos).toBe(1200);
    expect(news.slice(0, 2).map((a) => [a.name, a.line])).toEqual([
      ["+1,000 ATOS", "Five match days this week. Your test balance is now 1,000 verifying ATOS"],
      ["+200 ATOS", "All three are done. Your test balance is now 1,200 verifying ATOS"],
    ]);
  });

  it("starts the boost with the first match of a day, and only with that", () => {
    const p = phone();
    const { account, desk } = inTest(p);
    desk.begin();
    expect(account.boostUntil).toBe(0);
    expect(desk.finish(win, [0, 0], PLAYED)!.boosted).toBe(true);
    const until = account.boostUntil;
    expect(until).toBe(p.clock.ms + DAY);
    p.clock.ms += 3_600_000;
    desk.begin();
    expect(desk.finish(win, [0, 0], PLAYED)!.boosted).toBe(false);
    expect(account.boostUntil).toBe(until);
  });

  it("pays for what was reached before the test began, as soon as somebody looks", () => {
    const { account, desk } = inTest(nearly(0, 0b0011111));
    desk.look();
    expect(account.atos).toBe(1200);
    desk.look();
    expect(account.atos).toBe(1200);
  });

  it("pays nothing for a phone that was left lying there, and nothing while it is only planned", () => {
    const p = phone();
    const { account, desk } = inTest(p);
    desk.begin();
    expect(desk.finish(win, [50, 50], 0)).toBeNull();
    expect([account.atos, account.boostUntil]).toEqual([0, 0]);
    const planned = phone();
    const plain = planned.open();
    plain.begin();
    expect(plain.finish(win, [50, 50], PLAYED)!.boosted).toBe(false);
    expect(planned.texts.has("blockcourt.account")).toBe(false);
  });
});
