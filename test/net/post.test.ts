// How a phone gets a word to the season's server: by whichever way in lets it through, and never for longer than it is worth.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { poster } from "../../src/net/post";

const WAYS = ["https://season.example:8443", "https://season.example"];

/** What becomes of a word that goes by each way: an answer, a status, "cut off" or "silence". */
let ways: Record<string, string | number>;
let asked: { url: string; init: RequestInit }[];
let kept: string;
const memory = { read: () => kept, save: (_: string, text: string) => void (kept = text) };

beforeEach(() => {
  vi.useFakeTimers();
  ways = { [WAYS[0]!]: "by the first", [WAYS[1]!]: "by the second" };
  asked = [];
  kept = "";
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    asked.push({ url, init });
    const what = ways[Object.keys(ways).filter((way) => url.startsWith(way)).sort((a, b) => b.length - a.length)[0]!];
    if (what === "cut off") return Promise.reject(new TypeError("Failed to fetch"));
    if (what === "silence") return new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))));
    return Promise.resolve(typeof what === "number" ? new Response("no", { status: what }) : new Response(what));
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a word to the server", () => {
  it("goes by the first way in, as a plain text that a browser asks no leave for", async () => {
    expect(await poster(WAYS, memory)("a word")).toBe("by the first");
    expect(asked).toHaveLength(1);
    const [{ url, init }] = asked as [{ url: string; init: RequestInit }];
    expect(url).toBe("https://season.example:8443");
    expect(init).toMatchObject({ method: "POST", body: "a word", credentials: "omit", referrerPolicy: "no-referrer", headers: { "content-type": "text/plain;charset=UTF-8" } });
  });

  it("goes by the other where a network cuts off the first, and by that one at once from then on", async () => {
    ways[WAYS[0]!] = "cut off";
    const line = poster(WAYS, memory);
    expect(await line("a word")).toBe("by the second");
    await line("another");
    expect(asked.map((a) => a.url)).toEqual([WAYS[0], WAYS[1], WAYS[1]]);
    // The next page knows it too.
    await poster(WAYS, memory)("a third");
    expect(asked.at(-1)?.url).toBe(WAYS[1]);
  });

  it("does not wait for ever for a way that says nothing", async () => {
    ways[WAYS[0]!] = "silence";
    const said = poster(WAYS, memory)("a word");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await said).toBe("by the second");
  });

  it("comes back with nothing when nobody can be reached, or somebody else answers", async () => {
    ways = { [WAYS[0]!]: "cut off", [WAYS[1]!]: "cut off" };
    expect(await poster(WAYS, memory)("a word")).toBeNull();
    ways = { [WAYS[0]!]: 403, [WAYS[1]!]: 502 };
    expect(await poster(WAYS, memory)("a word")).toBeNull();
    expect(asked).toHaveLength(4);
  });

  it("takes no notice of what is kept there if that is no way in", async () => {
    for (const odd of ["7", "-1", "x", "0.5"]) {
      kept = odd;
      expect(await poster(WAYS, memory)("a word")).toBe("by the first");
    }
  });
});
