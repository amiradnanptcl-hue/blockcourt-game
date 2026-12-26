// The phone's side of the tables: what it keeps, what it sends and when, and what it does while nobody answers.
import { beforeEach, describe, expect, it } from "vitest";
import { Office } from "../../server/season/office";
import { MemoryShelf } from "../../server/season/shelf";
import { Tables } from "../../server/season/tables";
import { MOST_UNSENT, Ranks, TICKET_HOURS } from "../../src/season/ranks";
import { encodeRecord } from "../../src/sim/match/command";
import { ALL_OPEN } from "../../src/sim/match/rules";
import { dayOf, SEASON_ONE } from "../../src/sim/season/calendar";
import type { Played } from "../../src/sim/season/played";
import type { Answer, Ask, Ticket } from "../../src/sim/season/talk";
import { hear } from "../tables/whole";
import { thumbsIn } from "./thumbs";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOON = SEASON_ONE + 2 * DAY + 12 * HOUR;
const ALONE: Played = { size: 1, step: 5, open: ALL_OPEN, court: "street" };

/** What a phone keeps from one time to the next. */
let kept: Map<string, string>;
let now: number;
let office: Office;
/** What was asked for, and what is wrong with the line at the moment. */
let asked: Ask[];
let says: "" | "nothing" | Answer["t"];
let ranks: Ranks;
/** How often the pages have been told that something has changed. */
let told: number;

const line = async (text: string): Promise<string | null> => {
  asked.push(JSON.parse(text) as Ask);
  if (says === "nothing") return null;
  return JSON.stringify(says === "" ? await hear(office, text, "PH", now) : { t: says });
};
/** What it was about, in a word each. */
const about = (): string[] => asked.map((a) => (a.match ? "match" : (a.want ?? "hello")));
const phone = (newcomer = true): Ranks => new Ranks({ read: (k) => kept.get(k) ?? "", save: (k, v) => void kept.set(k, v) }, () => now, line, newcomer, () => told++);
beforeEach(() => {
  kept = new Map();
  now = NOON;
  office = new Office(new Tables(new MemoryShelf()));
  asked = [];
  says = "";
  told = 0;
  ranks = phone();
});

/** A match is played with this ticket, and is over ten minutes later. */
const played = (ticket: Ticket): Parameters<Ranks["send"]> => {
  now += 10 * 60_000;
  return [ticket, ALONE, encodeRecord(thumbsIn(ALONE, ticket.seed).record)];
};
const whole = async (): Promise<void> => {
  const ticket = ranks.ticket();
  if (!ticket) throw new Error("No ticket");
  await ranks.send(...played(ticket));
};

describe("a phone and the tables", () => {
  it("says hello when the game opens, and has the starts of the next matches from then on", async () => {
    expect(ranks.ticket()).toBeNull();
    await ranks.greet();
    expect(about()).toEqual(["hello"]);
    expect(ranks.name).toMatch(/ \d\d$/);
    expect(told).toBeGreaterThan(0);
    const three = [ranks.ticket(), ranks.ticket(), ranks.ticket()];
    expect(new Set(three.map((t) => t?.seed)).size).toBe(3);
    expect(ranks.ticket()).toBeNull();
  });

  it("makes up its key once, and nobody could guess it", async () => {
    await ranks.greet();
    ranks = phone();
    now += DAY;
    await ranks.greet();
    expect(asked[0]!.key).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(asked[1]!.key).toBe(asked[0]!.key);
    kept.clear();
    await phone().greet();
    expect(asked[2]!.key).not.toBe(asked[0]!.key);
  });

  it("does not say hello again when there is no need to: every court is a page of its own", async () => {
    await ranks.greet();
    ranks = phone();
    now += HOUR;
    await ranks.greet();
    expect(asked.length).toBe(1);
    // What it was told is still there.
    expect(ranks.ticket()).not.toBeNull();
    expect(ranks.name).toMatch(/ \d\d$/);
    // Two are left, then one: that is when it asks for more.
    ranks.ticket();
    await ranks.greet();
    expect(asked.length).toBe(2);
  });

  it("has two windows of the game on one phone, and never the same start for both", async () => {
    const other = phone();
    await ranks.greet();
    const [a, b] = [ranks.ticket(), other.ticket()];
    expect(a?.seed).toBeDefined();
    expect(b?.seed).toBeDefined();
    expect(b?.seed).not.toBe(a?.seed);
  });

  it("does not play a second time with a start that came again before the match with it was over", async () => {
    await ranks.greet();
    const [a, b] = [ranks.ticket()!, ranks.ticket()!];
    // The first is sent while the second is being played: the answer brings the second once more.
    await ranks.send(...played(a));
    expect(ranks.ticket()?.text.split(".")[0]).toBe("3");
    expect(b.text.split(".")[0]).toBe("2");
  });

  it("does not run out of starts when somebody leaves their matches halfway", async () => {
    await ranks.greet();
    for (let i = 0; i < 12; i++) {
      expect(ranks.ticket(), `match ${i + 1}`).not.toBeNull();
      // The page is closed, and opened again.
      ranks = phone();
      await ranks.greet();
    }
    // The next that they play to its end counts.
    await whole();
    expect(ranks.standing.week?.world.place).toBe(1);
  });

  it("goes on with somebody whom the server has forgotten: they have been away for long", async () => {
    await ranks.greet();
    for (let i = 0; i < 4; i++) await whole();
    now += 70 * DAY;
    // Others have been there meanwhile, and it has got round to everybody.
    office = new Office(new Tables(new MemoryShelf()));
    ranks = phone();
    await ranks.greet();
    await whole();
    expect(ranks.standing.week?.world.place).toBe(1);
  });

  it("does not play with a start that is too old", async () => {
    await ranks.greet();
    now += TICKET_HOURS * HOUR + 1000;
    expect(ranks.ticket()).toBeNull();
  });
});

describe("a match", () => {
  it("is sent when it is over, and the answer says where that has brought somebody", async () => {
    await ranks.greet();
    const answer = await ranks.send(...played(ranks.ticket()!));
    expect(about().at(-1)).toBe("match");
    expect(answer?.standing.week?.world.place).toBe(1);
    expect(answer?.was?.week).toBeNull();
    expect(ranks.standing?.week?.world.place).toBe(1);
    // The next page knows it as well, without asking.
    expect(phone().standing).toEqual(ranks.standing);
  });

  it("waits on the phone while nobody answers, and is sent with the next", async () => {
    await ranks.greet();
    says = "nothing";
    await whole();
    await whole();
    expect(ranks.standing?.week).toBeNull();
    says = "";
    ranks = phone();
    await ranks.greet();
    expect(about().slice(-2)).toEqual(["match", "match"]);
    expect(ranks.standing?.week?.world.points).toBeGreaterThanOrEqual(10);
    const sent = asked.length;
    await ranks.greet();
    expect(asked.length).toBe(sent);
  });

  it("is not followed by anything else while nobody answers: whoever waits for one thing need not wait for two", async () => {
    await ranks.greet();
    says = "nothing";
    await whole();
    asked = [];
    await ranks.look();
    expect(about()).toEqual(["match"]);
  });

  it("is not kept for ever, nor more than a few", async () => {
    await ranks.greet();
    says = "nothing";
    for (let i = 0; i < MOST_UNSENT + 2; i++) await ranks.send({ text: `${i + 1}.5.1798300000000.${"0".repeat(32)}`, seed: 5 }, ALONE, new Uint8Array([7, 2, 0, 0]));
    asked = [];
    says = "no";
    await phone().greet();
    expect(asked.flatMap((a) => a.match?.ticket.split(".")[0] ?? [])).toEqual(["3", "4", "5"]);
    // Refused once is refused for good.
    asked = [];
    await phone().greet();
    expect(about()).not.toContain("match");
  });

  it("is never sent twice at the same time", async () => {
    await ranks.greet();
    const [a, b] = [ranks.ticket()!, ranks.ticket()!];
    const both = [ranks.send(...played(a)), ranks.send(...played(b))];
    await Promise.all(both);
    expect(asked.flatMap((one) => one.match?.ticket ?? [])).toEqual([a.text, b.text]);
  });
});

describe("who comes back", () => {
  it("is told once a day, with the day that the game was first open here", async () => {
    await ranks.greet();
    expect(asked[0]!.visit).toEqual([dayOf(NOON), 0]);
    await whole();
    expect(asked.at(-1)?.visit).toBeUndefined();
    now += 3 * DAY;
    ranks = phone();
    await ranks.greet();
    expect(asked.at(-1)?.visit).toEqual([dayOf(NOON), 3]);
  });

  it("is told again if nobody heard it", async () => {
    says = "nothing";
    await ranks.greet();
    says = "";
    await ranks.greet();
    expect(asked.at(-1)?.visit).toEqual([dayOf(NOON), 0]);
  });

  it("says nothing of a phone that had the game before anybody counted", async () => {
    ranks = phone(false);
    await ranks.greet();
    ranks = phone();
    now += DAY;
    await ranks.greet();
    expect(asked.map((a) => a.visit)).toEqual([undefined, undefined]);
  });
});

describe("when the server says no more than a word", () => {
  it("a day that is full is over for this phone as well, and what it has played waits for the next", async () => {
    await ranks.greet();
    says = "closed";
    await whole();
    expect(ranks.state).toBe("closed");
    asked = [];
    await phone().greet();
    expect(asked).toEqual([]);
    says = "";
    now += DAY - HOUR;
    ranks = phone();
    await ranks.greet();
    expect(about()[0]).toBe("match");
    expect(ranks.state).toBe("ok");
  });

  it("a page that is older than the server says so, and asks no more", async () => {
    await ranks.greet();
    says = "old";
    await whole();
    expect(ranks.state).toBe("old");
    asked = [];
    await ranks.greet();
    expect(asked).toEqual([]);
    // Another page may be the new one. It does not send what was played by the old rules.
    says = "";
    ranks = phone();
    now += DAY;
    await ranks.greet();
    expect(about()).toEqual(["hello"]);
  });

  it("told to wait, it does: for a minute", async () => {
    says = "wait";
    await ranks.greet();
    await ranks.greet();
    expect(asked.length).toBe(1);
    now += 61_000;
    says = "";
    await ranks.greet();
    expect(asked.length).toBe(2);
    expect(ranks.state).toBe("ok");
  });

  it("says that it cannot be reached when nobody answers, or something that is no answer", async () => {
    says = "nothing";
    await ranks.greet();
    expect(ranks.state).toBe("away");
    const odd = new Ranks({ read: () => "", save: () => {} }, () => now, () => Promise.resolve("<html>Please sign in to this Wi-Fi</html>"), true, () => {});
    await odd.greet();
    expect(odd.state).toBe("away");
  });
});

describe("the page of the tables", () => {
  it("asks for the lists, and not again within a minute", async () => {
    await ranks.look();
    expect(ranks.lists?.week.world).toEqual([]);
    await ranks.look();
    expect(asked.length).toBe(1);
    now += 61_000;
    await ranks.look();
    expect(asked.length).toBe(2);
    // A match changes them.
    await whole();
    await ranks.look();
    expect(asked.at(-1)?.want).toBe("lists");
    expect(ranks.lists?.week.world.length).toBe(1);
  });

  it("gives somebody another name, though they have not played yet", async () => {
    await ranks.greet();
    const { name } = ranks;
    await ranks.rename();
    expect(ranks.name).not.toBe(name);
    expect(phone().name).toBe(ranks.name);
  });

  it("gives somebody another name", async () => {
    await ranks.greet();
    await whole();
    const { name } = ranks;
    await ranks.rename();
    expect(ranks.name).not.toBe(name);
    expect(ranks.lists?.week.world[0]?.name).toBe(ranks.name);
  });
});

describe("somebody who wants to be forgotten", () => {
  it("is, and the phone keeps to itself from then on, until they join again", async () => {
    await ranks.greet();
    await whole();
    const [first] = asked as [Ask];
    expect(await ranks.forget()).toBe(true);
    expect(about().at(-1)).toBe("forget");
    expect(ranks.on).toBe(false);
    expect([...kept.values()].join()).not.toContain(first.key);
    asked = [];
    ranks = phone();
    await ranks.greet();
    await ranks.look();
    expect(ranks.ticket()).toBeNull();
    expect(asked).toEqual([]);
    await ranks.join();
    expect(ranks.on).toBe(true);
    expect(asked[0]!.key).not.toBe(first.key);
    expect(ranks.standing?.week).toBeNull();
    // They have been counted as a newcomer before. That is not done again.
    expect(asked[0]!.visit).toBeUndefined();
  });

  it("is told so if nobody could be reached, and nothing has been deleted then", async () => {
    await ranks.greet();
    says = "nothing";
    expect(await ranks.forget()).toBe(false);
    expect(ranks.on).toBe(true);
  });
});

it("a phone that is told of no server has nothing to do with all this", async () => {
  const alone = new Ranks({ read: () => "", save: () => {} }, () => now, null, true, () => {});
  await alone.greet();
  await alone.look();
  expect(alone.on).toBe(false);
  expect(alone.there).toBe(false);
  expect(alone.ticket()).toBeNull();
});

it("whatever somebody has written into what the phone keeps, the game goes on", async () => {
  for (const text of ["", "{", "[]", "null", '{"key":7,"tickets":"x"}', '{"key":"abcdefghijklmnopqrstu_","tickets":[{"text":5}],"standing":9}']) {
    kept.set("blockcourt.ranks", text);
    kept.set("blockcourt.unsent", text);
    ranks = phone();
    expect(() => [ranks.name, ranks.standing, ranks.ticket(), ranks.on]).not.toThrow();
    await ranks.greet();
    expect(ranks.state, text).toBe("ok");
  }
});
