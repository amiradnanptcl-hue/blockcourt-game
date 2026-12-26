// The account of the test: what the game gives is kept on the phone, each thing once, and is worth nothing anywhere else.
import { afterEach, describe, expect, it, vi } from "vitest";
import { TestAccount } from "../../src/platform/account";
import { MockPlatform } from "../../src/platform/atoshi";
import type { Due } from "../../src/season/due";

const HOUR = 3_600_000;
const goals = (day: number): Due => ({ id: `goals:${day}`, atos: 200, boost: 0 });
const boost = (day: number): Due => ({ id: `boost:${day}`, atos: 0, boost: 1000 });
const league = (number: number): Due => ({ id: `league:${number}`, atos: 800, boost: 0 });

function phone(kept: Record<string, string> = {}) {
  const texts = new Map(Object.entries(kept));
  const clock = { ms: 1_000 * HOUR };
  const memory = { read: (key: string) => texts.get(key) ?? "", save: (key: string, text: string) => void texts.set(key, text) };
  return { texts, clock, memory, open: () => new TestAccount(memory, () => clock.ms) };
}

describe("the test account", () => {
  it("is empty at first, and writes nothing down for that", () => {
    const p = phone();
    const account = p.open();
    expect([account.atos, account.boostUntil]).toEqual([0, 0]);
    account.give([]);
    expect(p.texts.size).toBe(0);
  });

  it("gives what is due once, however often it is asked, and says what is new", () => {
    const account = phone().open();
    expect(account.give([goals(7)])).toEqual([goals(7)]);
    expect(account.give([goals(7)])).toEqual([]);
    expect(account.give([goals(7), goals(8)])).toEqual([goals(8)]);
    expect(account.atos).toBe(400);
  });

  it("is there again the next time", () => {
    const p = phone();
    p.open().give([goals(7), boost(7)]);
    const again = p.open();
    expect(again.atos).toBe(200);
    expect(again.boostUntil).toBe(p.clock.ms + 24 * HOUR);
    expect(again.give([goals(7), boost(7)])).toEqual([]);
    expect(again.atos).toBe(200);
  });

  it("lets the boost run for 24 hours from the match that has brought it", () => {
    const p = phone();
    const account = p.open();
    account.give([boost(7)]);
    const until = p.clock.ms + 24 * HOUR;
    p.clock.ms += 5 * HOUR;
    account.give([boost(7)]);
    expect(account.boostUntil).toBe(until);
    account.give([boost(8)]);
    expect(account.boostUntil).toBe(p.clock.ms + 24 * HOUR);
  });

  it("never gives for a season again that has long been over, and stays short", () => {
    const p = phone();
    const account = p.open();
    account.give([league(1)]);
    for (let day = 0; day < 400; day++) account.give([goals(day), boost(day), league(1)]);
    expect(account.atos).toBe(800 + 400 * 200);
    expect([...p.texts.values()].join("").length).toBeLessThan(1200);
  });

  it("begins anew with a text that does not add up", () => {
    const p = phone();
    p.open().give([goals(7)]);
    const [key] = [...p.texts.keys()];
    for (const text of ["", "x", "null", "[]", "{}", '{"atos":-5,"until":0,"given":[]}', '{"atos":1.5,"until":0,"given":[]}', '{"atos":1e99,"until":0,"given":[]}', '{"atos":200,"until":0,"given":[7]}', '{"atos":200,"until":"9","given":[]}', '{"atos":200,"until":0}']) {
      const account = phone({ [key!]: text }).open();
      expect([account.atos, account.boostUntil], text).toEqual([0, 0]);
      expect(account.give([goals(7)]), text).toHaveLength(1);
      expect(account.atos, text).toBe(200);
    }
  });
});

describe("the platform", () => {
  afterEach(() => void vi.unstubAllEnvs());
  const opened = (said?: string) => {
    if (said !== undefined) vi.stubEnv("VITE_REWARDS", said);
    const { memory } = phone();
    const platform = new MockPlatform();
    return { rewards: platform.rewards, account: platform.account(memory, () => 0) };
  };

  it("has an account in the test, and none while the amounts are only planned or not spoken of", () => {
    expect(opened("test").rewards).toBe("test");
    expect(opened("test").account).toBeInstanceOf(TestAccount);
    for (const said of ["planned", "hidden"]) expect(opened(said)).toEqual({ rewards: said, account: null });
    // A word it does not know pays nothing.
    expect(opened("live")).toEqual({ rewards: "planned", account: null });
  });
});
