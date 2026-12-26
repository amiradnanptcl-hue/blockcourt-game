// The season's server as a phone meets it: one text in, one text out.
import { beforeEach, describe, expect, it } from "vitest";
import { Office } from "../../server/season/office";
import { MemoryShelf } from "../../server/season/shelf";
import { type Share, Tables } from "../../server/season/tables";
import { encodeRecord } from "../../src/sim/match/command";
import { ALL_OPEN } from "../../src/sim/match/rules";
import { dayOf, SEASON_ONE } from "../../src/sim/season/calendar";
import type { Played } from "../../src/sim/season/played";
import { type Answer, type Ask, EDITION, type Known, lettersOf, type SentMatch, type Ticket } from "../../src/sim/season/talk";
import { thumbsIn } from "../season/thumbs";
import { hear } from "./whole";

const NOW = SEASON_ONE + 2 * 86_400_000 + 5_000_000;
const LATER = NOW + 10 * 60_000;
const ALONE: Played = { size: 1, step: 5, open: ALL_OPEN, court: "street" };
const KEY = "abcdefghijklmnopqrstu_";

let shelf: MemoryShelf;
let office: Office;
const open = (share?: Partial<Share>): Office => (office = new Office(new Tables(shelf, share)));
beforeEach(() => {
  shelf = new MemoryShelf();
  open();
});

const say = (more: Partial<Ask> = {}, now = NOW, country = "PH"): Promise<Answer> => hear(office, JSON.stringify({ edition: EDITION, key: KEY, ...more }), country, now);
const known = async (a: Promise<Answer>): Promise<Known> => {
  const answer = await a;
  if (answer.t !== "ok") throw new Error(`It said ${answer.t}`);
  return answer;
};
const playedWith = (ticket: Ticket, played: Played = ALONE): SentMatch => ({ ticket: ticket.text, played, record: lettersOf(encodeRecord(thumbsIn(played, ticket.seed).record)) });

describe("a phone that says hello", () => {
  it("is told what it is called, where it plays, and the starts of three matches", async () => {
    const a = await known(say());
    expect(a.name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+ \d\d$/);
    expect(a.country).toBe("PH");
    expect(a.standing).toEqual({ week: null, season: null, cup: null });
    expect(a.tickets.length).toBe(3);
    expect(new Set(a.tickets.map((t) => t.seed)).size).toBe(3);
    expect(a.lists).toBeUndefined();
  });

  it("gets the lists when it wants them", async () => {
    expect((await known(say({ want: "lists" }))).lists?.season).toEqual({ world: [], home: [] });
  });

  it("tells nobody else's fingerprint, and not its own either", async () => {
    await say({ match: playedWith((await known(say())).tickets[0]!) }, LATER);
    const text = JSON.stringify(await say({ want: "lists" }, LATER));
    const [, id] = [...shelf.kept.keys()].find((k) => k.startsWith("p:"))!.split(":");
    expect(text).not.toContain(id);
    expect(text).not.toContain(KEY);
    expect(JSON.stringify([...shelf.kept])).not.toContain(KEY);
  });
});

describe("a match", () => {
  it("counts once it has been played again, and brings three new starts", async () => {
    const hello = await known(say());
    const a = await known(say({ match: playedWith(hello.tickets[0]!) }, LATER));
    expect([5, 20]).toContain(a.standing.week?.world.points);
    expect(a.was).toEqual({ week: null, season: null, cup: null });
    expect(a.tickets.map((t) => t.text.split(".")[0])).toEqual(["2", "3", "4"]);
    // The answer was lost, and the phone sends it again.
    const again = await known(say({ match: playedWith(hello.tickets[0]!) }, LATER));
    expect(again.standing).toEqual(a.standing);
    expect(again.was).toBeUndefined();
  });

  it("counts for nothing if it has only been claimed", async () => {
    const [ticket, next] = (await known(say())).tickets as [Ticket, Ticket];
    const real = playedWith(ticket);
    // From another start those thumbs come to another match, whatever that is worth.
    expect(await say({ match: { ...real, ticket: next.text } }, LATER)).not.toMatchObject({ t: "no" });
    expect(await say({ match: { ...real, ticket: `9${ticket.text}` } }, LATER)).toEqual({ t: "no" });
    // A start that somebody has made up, or whose mark they have.
    expect(await say({ match: playedWith({ text: `1.77.${NOW}.${"0".repeat(32)}`, seed: 77 }) }, LATER)).toEqual({ t: "no" });
    expect(await say({ match: { ...real, ticket: ticket.text.replace(`.${ticket.seed}.`, ".77.") } }, LATER)).toEqual({ t: "no" });
    expect(await say({ match: { ...real, record: "BwIAAA==" } }, LATER)).toEqual({ t: "no" });
    expect(await say({ match: real, key: "somebody_else_entirely" }, LATER)).toEqual({ t: "no" });
  });

  it("comes with the starts that follow the last that the phone has begun, whether it ever sent that one or not", async () => {
    expect((await known(say({ used: 7 }))).tickets.map((t) => t.text.split(".")[0])).toEqual(["8", "9", "10"]);
    const [eighth] = (await known(say({ used: 7 }))).tickets;
    const a = await known(say({ used: 8, match: playedWith(eighth!) }, LATER));
    expect(a.standing.week?.world.place).toBe(1);
    // A phone that has lost count is put right.
    expect((await known(say({ used: 2 }, LATER))).tickets[0]?.text.split(".")[0]).toBe("9");
  });

  it("played by other rules than the server's is not looked at: the page has to be loaded anew", async () => {
    expect(await say({ edition: EDITION + 1 })).toEqual({ t: "old" });
    expect(await say({ edition: EDITION - 1, match: playedWith((await known(say())).tickets[0]!) }, LATER)).toEqual({ t: "old" });
  });
});

describe("somebody", () => {
  it("can have another name, before their first match and after it, and be forgotten", async () => {
    const { name, tickets } = await known(say());
    const second = (await known(say({ want: "name" }))).name;
    expect(second).not.toBe(name);
    expect((await known(say({ match: playedWith(tickets[0]!) }, LATER))).name).toBe(second);
    expect((await known(say({ want: "name" }, LATER))).name).not.toBe(second);
    expect(await say({ want: "forget" }, LATER)).toEqual({ t: "gone" });
    expect([...shelf.kept.keys()].filter((k) => k.startsWith("p:"))).toEqual([]);
    // Whatever edition their page is, and however busy the day was.
    expect(await say({ want: "forget", edition: 0 }, LATER)).toEqual({ t: "gone" });
  });

  it("is counted as a visitor along with whatever they ask", async () => {
    const day = dayOf(NOW);
    await say({ visit: [day - 1, 1] });
    expect(new Tables(shelf).report(NOW)).toMatchObject({ visits: [{ first: day - 1, counts: [0, 1] }] });
  });
});

describe("a day that is full", () => {
  it("is said to be, whatever somebody asks, and the next one is open", async () => {
    const { tickets } = await known(say());
    open({ requests: 1 });
    for (const more of [{}, { want: "lists" }, { want: "name" }, { match: playedWith(tickets[0]!) }] as Partial<Ask>[]) expect(await say(more, LATER)).toEqual({ t: "closed" });
    expect(await say({ want: "forget" }, LATER)).toEqual({ t: "gone" });
    expect((await say({}, NOW + 86_400_000)).t).toBe("ok");
  });
});

describe("nonsense", () => {
  it("is answered with a no", async () => {
    for (const text of ["", "{}", "[]", "hello", '{"key":1}', "\u0000", "9".repeat(200_000)]) expect(await hear(office, text, "PH", NOW)).toEqual({ t: "no" });
    expect(shelf.puts).toBe(0);
  });

  it("does not come out as a country", async () => {
    for (const country of ["ph", "PHL", "<b>", "T1", "XX", "", "P"]) expect((await known(say({}, NOW, country))).country).toBe("");
  });
});
