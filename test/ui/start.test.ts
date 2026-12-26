// The game's own code does not come: a phone's line drops, or a new version goes up between the page and its code.
// The page itself has to deal with that, so this runs the script that is in index.html.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const page = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const script = /<script id="start">([\s\S]*?)<\/script>/.exec(page)?.[1] ?? "throw new Error('index.html has no script called start')";

/** As much of a browser as the script asks for. `came` is how the page was come to, and `line` whether it can be had again. */
function open(came: "navigate" | "reload" | undefined, line: () => boolean) {
  const listeners = new Map<string, (e: unknown) => void>();
  const button = { onclick: null as (() => void) | null };
  const late = { hidden: true, querySelector: () => button };
  let full = "";
  let gone = false;
  const splash = { querySelector: () => late, style: { getPropertyValue: () => full } };
  const reload = vi.fn();
  const asked = vi.fn(() => (line() ? Promise.resolve({ ok: true }) : Promise.reject(new TypeError("Failed to fetch"))));
  vi.stubGlobal("document", { getElementById: () => (gone ? null : splash) });
  vi.stubGlobal("location", { href: "https://game.test/?join=ABCD", reload });
  vi.stubGlobal("performance", { getEntriesByType: () => (came ? [{ type: came }] : []) });
  vi.stubGlobal("fetch", asked);
  vi.stubGlobal("addEventListener", (type: string, f: (e: unknown) => void) => void listeners.set(type, f));
  new Function(script)();
  return {
    reload,
    asked,
    told: () => !late.hidden,
    press: () => button.onclick?.(),
    /** The bar has begun to fill: the code is here. */
    begins: () => (full = "0.2"),
    leaves: () => (gone = true),
    /** A script of the page could not be had, or a part that is only asked for by the code. */
    scriptLost: () => listeners.get("error")?.({ target: { tagName: "SCRIPT" } }),
    pictureLost: () => listeners.get("error")?.({ target: { tagName: "IMG" } }),
    partLost: () => listeners.get("blockcourt:lost")?.({}),
  };
}

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("a page whose code does not come", () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("is loaded again by itself", async () => {
    for (const how of ["scriptLost", "partLost"] as const) {
      const p = open("navigate", () => true);
      p[how]();
      await pass(10);
      expect(p.reload).toHaveBeenCalledTimes(1);
      expect(p.told()).toBe(false);
    }
  });

  it("does not go round for ever: the second time it says so, and waits for the button", async () => {
    for (const came of ["reload", undefined] as const) {
      const p = open(came, () => true);
      p.partLost();
      await pass(60_000);
      expect(p.reload).not.toHaveBeenCalled();
      expect(p.told()).toBe(true);
      p.press();
      await pass(10);
      expect(p.reload).toHaveBeenCalledTimes(1);
    }
  });

  it("is never loaded again without a line: it says so, and goes on trying", async () => {
    let line = false;
    const p = open("navigate", () => line);
    p.scriptLost();
    p.partLost();
    await pass(20_000);
    expect(p.told()).toBe(true);
    expect(p.reload).not.toHaveBeenCalled();
    // Every few seconds, and pressing the button does not add to that.
    const before = p.asked.mock.calls.length;
    expect(before).toBeGreaterThan(4);
    p.press();
    p.press();
    await pass(20_000);
    expect(p.asked.mock.calls.length - before).toBeLessThan(12);
    line = true;
    await pass(5000);
    expect(p.reload).toHaveBeenCalledTimes(1);
  });

  it("says so when it is only slow, and does not begin again unless it is asked to", async () => {
    const p = open("navigate", () => true);
    await pass(15_000);
    expect(p.told()).toBe(false);
    await pass(10_000);
    expect(p.told()).toBe(true);
    await pass(60_000);
    expect(p.reload).not.toHaveBeenCalled();
    p.press();
    await pass(10);
    expect(p.reload).toHaveBeenCalledTimes(1);
  });

  it("says nothing of the sort once the game is here", async () => {
    const filling = open("navigate", () => true);
    filling.begins();
    filling.pictureLost();
    await pass(60_000);
    expect(filling.told()).toBe(false);
    expect(filling.asked).not.toHaveBeenCalled();
    const playing = open("navigate", () => true);
    playing.leaves();
    await pass(60_000);
    expect(playing.asked).not.toHaveBeenCalled();
  });
});
