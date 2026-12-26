// What the season's server hears: from phones, and from whoever else is out there.
import { describe, expect, it } from "vitest";
import { type Ask, bytesOf, EDITION, type Known, lettersOf, MOST_LETTERS, readAnswer, readAsk } from "../../src/sim/season/talk";

const KEY = "abcdefghijklmnopqrstu_";
const PLAYED = { size: 5, step: 3, open: 0, court: "arena" };
const TICKET = "4.123456.1798300000000.abcdefghijklmnopqrstuv";
const ask = (more: object = {}): string => JSON.stringify({ edition: EDITION, key: KEY, ...more });

describe("what a phone asks", () => {
  it("is read as it was written", () => {
    const all = { edition: EDITION, key: KEY, used: 17, visit: [20813, 2], want: "lists", match: { ticket: TICKET, played: PLAYED, record: "BwIA" } };
    expect(readAsk(JSON.stringify(all))).toEqual(all);
    expect(readAsk(ask())).toEqual({ edition: EDITION, key: KEY });
    const week = { ticket: TICKET, played: { week: 2973, cup: 2 }, record: "BwIA" };
    expect(readAsk(ask({ match: week }))?.match).toEqual(week);
  });

  it("is nothing else: whatever is not asked for does not come through", () => {
    expect(Object.keys(readAsk(ask({ admin: true, visit: [1, 0] })) as Ask)).toEqual(["edition", "key", "visit"]);
  });

  it("is refused as soon as one thing about it is wrong", () => {
    const wrong = [
      "", "{", "null", "7", "[]", "{}", ask({ key: "short" }), ask({ key: `${KEY}a` }), ask({ key: 7 }), ask({ key: "<script>alert(1)</scr" }),
      ask({ edition: "1" }), ask({ edition: -1 }), ask({ used: -1 }), ask({ used: 1.5 }), ask({ used: "3" }), ask({ used: 1e9 }), ask({ visit: [1] }), ask({ visit: [1, -1] }), ask({ visit: ["1", 0] }), ask({ visit: { 0: 1, 1: 0 } }),
      ask({ want: "everything" }), ask({ want: ["lists"] }), ask({ match: null }), ask({ match: [] }), ask({ match: { ticket: TICKET, played: PLAYED } }),
      ask({ match: { ticket: TICKET, played: { ...PLAYED, step: 99 }, record: "BwIA" } }), ask({ match: { ticket: TICKET, played: PLAYED, record: "not letters!" } }),
      ask({ match: { ticket: "a b", played: PLAYED, record: "BwIA" } }), ask({ match: { ticket: TICKET, played: PLAYED, record: "" } }),
      ask({ match: { ticket: TICKET, played: PLAYED, record: "A".repeat(MOST_LETTERS) } }),
    ];
    for (const one of wrong) expect(readAsk(one), one.slice(0, 120)).toBeNull();
  });
});

describe("what the server answers", () => {
  const PLACE = { points: 55, place: 3, of: 40, next: 60 };
  const KNOWN: Known = {
    t: "ok", name: "Agile Caracal 12", country: "PH",
    standing: { week: { world: PLACE, home: { ...PLACE, place: 1, next: null } }, season: { world: PLACE, home: null }, cup: null },
    tickets: [{ text: TICKET, seed: 123_456 }],
    lists: { week: { world: [{ place: 1, name: "Royal Tiger 69", points: 90, me: false }], home: [] }, season: { world: [], home: [] }, cup: { world: [], home: [] } },
    was: { week: null, season: null, cup: null },
  };
  const read = (more: object): Known => readAnswer(JSON.stringify({ ...KNOWN, ...more })) as Known;

  it("is read as it was written", () => {
    expect(readAnswer(JSON.stringify(KNOWN))).toEqual(KNOWN);
    for (const t of ["no", "old", "closed", "wait", "gone"]) expect(readAnswer(JSON.stringify({ t, more: 1 }))).toEqual({ t });
    expect(read({ country: "" }).country).toBe("");
  });

  it("is no answer if it comes from somebody else, or makes no sense", () => {
    for (const text of ["", "<html>Please sign in to this Wi-Fi</html>", "null", "[]", "7", "{}", '{"t":"yes"}', '{"t":"ok"}']) expect(readAnswer(text), text).toBeNull();
    expect(read({ name: "<b>Tiger</b> 5" })).toBeNull();
    expect(read({ country: "Philippines" })).toBeNull();
  });

  it("puts nothing on a page that is not a name or a number, and leaves out what it cannot read", () => {
    const line = KNOWN.lists!.week.world[0]!;
    const odd = [{ ...line, name: "<img src=x onerror=alert(1)> 1" }, { ...line, points: "90" }, { ...line, place: 1.5 }, { ...line, me: "yes" }, null, line];
    expect(read({ lists: { week: { world: odd, home: "none" }, season: 7 } }).lists).toEqual({ week: { world: [line], home: [] }, season: { world: [], home: [] }, cup: { world: [], home: [] } });
    expect(read({ standing: { week: { world: { ...PLACE, place: -1 }, home: PLACE }, season: { world: PLACE, home: { ...PLACE, of: null } } } }).standing).toEqual({ week: null, season: { world: PLACE, home: null }, cup: null });
    expect(read({ standing: null }).standing).toEqual({ week: null, season: null, cup: null });
    expect(read({ tickets: [{ text: "a b", seed: 1 }, { text: TICKET, seed: 0 }, { text: TICKET }, null, KNOWN.tickets[0]] }).tickets).toEqual(KNOWN.tickets);
    expect(read({ tickets: "none" }).tickets).toEqual([]);
  });
});

describe("a record in letters", () => {
  it("comes back as it was", () => {
    const bytes = Uint8Array.from({ length: 70_000 }, (_, i) => (i * 7) & 255);
    expect(bytesOf(lettersOf(bytes))).toEqual(bytes);
  });
});
