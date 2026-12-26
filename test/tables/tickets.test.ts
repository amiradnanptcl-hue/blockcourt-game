// The starts of matches that the server hands out ahead of time. Nobody else can write one, and one is good for nobody else.
import { beforeAll, describe, expect, it } from "vitest";
import { GOOD_FOR, goodTicket, idOf, makeTicket, readTicket, ringOf } from "../../server/season/tickets";

const NOW = 1_798_300_000_000;
const HOUR = 3_600_000;

let ring: CryptoKey;
let me: string;
beforeAll(async () => {
  ring = await ringOf(new Uint8Array(32).fill(7));
  me = await idOf("abcdefghijklmnopqrstu_");
});

describe("a phone's key", () => {
  it("is known to the server by its fingerprint only", async () => {
    expect(me).toMatch(/^[0-9a-f]{32}$/);
    expect(await idOf("abcdefghijklmnopqrstu_")).toBe(me);
    expect(await idOf("abcdefghijklmnopqrstu-")).not.toBe(me);
  });
});

describe("a ticket", () => {
  it("says where a match begins, which of theirs it is, and when it was handed out", async () => {
    const { text, seed } = await makeTicket(ring, me, 4, NOW - HOUR);
    expect(readTicket(text)).toEqual({ n: 4, seed, at: NOW - HOUR });
    expect(await goodTicket(ring, me, text, NOW)).toEqual({ n: 4, seed, at: NOW - HOUR });
    expect(seed).toBeGreaterThan(0);
  });

  it("is never the same twice, so that nobody can know one beforehand", async () => {
    const seeds = await Promise.all(Array.from({ length: 50 }, () => makeTicket(ring, me, 1, NOW)));
    expect(new Set(seeds.map((t) => t.seed)).size).toBe(50);
  });

  it("is no good if it is not theirs, not ours, changed, too old, or not from a time that has been", async () => {
    const other = await ringOf(new Uint8Array(32).fill(8));
    const { text } = await makeTicket(ring, me, 4, NOW - HOUR);
    const [n, seed, at, mark] = text.split(".") as [string, string, string, string];
    const wrong: [string, string, number][] = [
      [await idOf("somebodyelseskey_______".slice(0, 22)), text, NOW],
      [me, (await makeTicket(other, me, 4, NOW - HOUR)).text, NOW],
      [me, `5.${seed}.${at}.${mark}`, NOW],
      [me, `${n}.${Number(seed) + 1}.${at}.${mark}`, NOW],
      [me, `${n}.${seed}.${Number(at) - HOUR}.${mark}`, NOW],
      [me, `${n}.${seed}.${at}.${mark.slice(1)}A`, NOW],
      [me, `${n}.${seed}.${at}`, NOW],
      [me, `${n}.${seed}.${at}.${mark}.`, NOW],
      [me, ` ${text}`, NOW],
      [me, "", NOW],
      [me, text, NOW - HOUR + GOOD_FOR + 1000],
      [me, text, NOW - 2 * HOUR],
    ];
    for (const [id, one, now] of wrong) expect(await goodTicket(ring, id, one, now), one).toBeNull();
  });

  it("does not name a start that there is not, whoever wrote it", () => {
    const mark = "0".repeat(32);
    expect(readTicket(`1.4294967295.${NOW}.${mark}`)?.seed).toBe(4_294_967_295);
    for (const one of [`1.4294967296.${NOW}.${mark}`, `1.0.${NOW}.${mark}`, `0.5.${NOW}.${mark}`, `1.5e3.${NOW}.${mark}`, `-1.5.${NOW}.${mark}`]) expect(readTicket(one), one).toBeNull();
  });
});
