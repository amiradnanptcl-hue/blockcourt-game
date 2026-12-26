// The loading screen: a ball, until the arena and the players are there, and never for longer than it has to be.
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOST_MS, QUIET_MS, Splash } from "../../src/ui/splash";

/** Just enough of an element to stand in for the one in index.html. */
function stand(): { el: HTMLElement; full: () => number; asking: () => boolean; leaving: () => boolean; past: () => boolean; gone: () => boolean } {
  let full = 0;
  const classes = new Set<string>();
  let gone = false;
  const el = {
    style: { setProperty: (_: string, value: string) => (full = Number(value)) },
    classList: { add: (name: string) => classes.add(name) },
    remove: () => (gone = true),
  };
  return {
    el: el as unknown as HTMLElement,
    full: () => full,
    asking: () => classes.has("is-ready"),
    leaving: () => classes.has("is-leaving"),
    past: () => classes.has("is-past"),
    gone: () => gone,
  };
}

/** One with nothing to wait for but the game: the browser lets it be heard, or somebody has touched the page. */
function free(...of: ConstructorParameters<typeof Splash>): Splash {
  const splash = new Splash(...of);
  splash.enter();
  return splash;
}

describe("the loading screen", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("fills with what has come, and leaves once every part is there", () => {
    const s = stand();
    const splash = free(s.el, 2, 1000);
    const empty = s.full();
    expect(empty).toBeGreaterThan(0);
    splash.more(250);
    const quarter = s.full();
    splash.more(250);
    const half = s.full();
    expect(quarter - empty).toBeCloseTo(half - quarter, 6);
    expect(half).toBeGreaterThan(0.45);
    expect(half).toBeLessThan(0.7);
    splash.arrived();
    // A part being there is no more than the bytes it came in.
    expect(s.full()).toBe(half);
    splash.more(500);
    expect(s.full()).toBeGreaterThan(0.9);
    expect(s.full()).toBeLessThan(1);
    vi.advanceTimersByTime(1000);
    expect(s.leaving()).toBe(false);
    splash.arrived();
    expect(s.full()).toBe(1);
    vi.advanceTimersByTime(400);
    expect(s.leaving()).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(s.gone()).toBe(true);
  });

  it("says when its ball covers everything: whatever is to be there afterwards begins then, once", () => {
    const s = stand();
    const splash = free(s.el, 1, 1000);
    let told = 0;
    splash.whenCovered(() => told++);
    splash.arrived();
    vi.advanceTimersByTime(300);
    expect(s.leaving()).toBe(true);
    expect(told).toBe(0);
    vi.advanceTimersByTime(300);
    expect(s.past()).toBe(true);
    expect(told).toBe(1);
    vi.advanceTimersByTime(60_000);
    expect(told).toBe(1);
  });

  it("says so at once where there is nothing to cover, or when it has gone by already", () => {
    let told = 0;
    free(null, 1, 1000).whenCovered(() => told++);
    expect(told).toBe(1);
    const s = stand();
    const splash = free(s.el, 0, 0);
    vi.advanceTimersByTime(5000);
    splash.whenCovered(() => told++);
    expect(told).toBe(2);
  });

  it("is full when every part is in, whatever was counted on the way", () => {
    const s = stand();
    const splash = free(s.el, 1, 1000);
    splash.more(5000);
    expect(s.full()).toBeLessThan(1);
    splash.arrived();
    expect(s.full()).toBe(1);
  });

  it("does not keep anyone waiting for something that never comes", () => {
    const s = stand();
    free(s.el, 2, 1000);
    vi.advanceTimersByTime(QUIET_MS - 100);
    expect(s.leaving()).toBe(false);
    vi.advanceTimersByTime(1500);
    expect(s.gone()).toBe(true);
  });

  it("waits on a slow connection for as long as more is coming", () => {
    const s = stand();
    const splash = free(s.el, 2, 1000);
    for (let t = 0; t < QUIET_MS * 3; t += QUIET_MS / 2) {
      vi.advanceTimersByTime(QUIET_MS / 2);
      expect(s.leaving()).toBe(false);
      splash.more(10);
    }
    splash.arrived();
    vi.advanceTimersByTime(QUIET_MS - 100);
    expect(s.leaving()).toBe(false);
    vi.advanceTimersByTime(400);
    expect(s.leaving()).toBe(true);
  });

  it("does not wait for ever for a trickle", () => {
    const s = stand();
    const splash = free(s.el, 2, 1000);
    for (let t = 1000; t < MOST_MS; t += 1000) {
      vi.advanceTimersByTime(1000);
      expect(s.leaving()).toBe(false);
      splash.more(1);
    }
    vi.advanceTimersByTime(1300);
    expect(s.leaving()).toBe(true);
  });

  it("can be told to leave at once, and only leaves once", () => {
    const s = stand();
    const splash = free(s.el, 3, 1000);
    splash.leave();
    expect(s.leaving()).toBe(true);
    splash.more(10);
    splash.arrived();
    splash.leave();
    vi.advanceTimersByTime(20_000);
    expect(s.gone()).toBe(true);
  });

  it("holds back what is behind it until the ball has filled the picture", () => {
    const s = stand();
    free(s.el, 1, 1000).leave();
    expect(s.leaving()).toBe(true);
    expect(s.past()).toBe(false);
    vi.advanceTimersByTime(200);
    expect(s.past()).toBe(false);
    vi.advanceTimersByTime(150);
    expect(s.past()).toBe(true);
    expect(s.gone()).toBe(false);
    vi.advanceTimersByTime(400);
    expect(s.gone()).toBe(true);
  });

  // Once every file is here the place still has to be got ready, and nobody is shown a picture that stands still meanwhile.
  describe("with something left to do once there is nothing more to wait for", () => {
    /** The work, and a way to end it. */
    function work() {
      let begun = 0;
      let end: { done: () => void; fail: (why: Error) => void } | null = null;
      const last = () => {
        begun++;
        return new Promise<void>((done, fail) => (end = { done, fail }));
      };
      return { last, begun: () => begun, done: () => end?.done(), fail: () => end?.fail(new Error("no")) };
    }

    it("stays until that is done, however long it takes, and is full only then", async () => {
      const s = stand();
      const job = work();
      const splash = free(s.el, 2, 1000, job.last);
      splash.more(1000);
      splash.arrived();
      expect(job.begun()).toBe(0);
      splash.arrived();
      expect(job.begun()).toBe(1);
      await vi.advanceTimersByTimeAsync(QUIET_MS + 1000);
      expect(s.leaving()).toBe(false);
      expect(s.full()).toBeLessThan(1);
      job.done();
      await vi.advanceTimersByTimeAsync(1);
      expect(s.full()).toBe(1);
      expect(s.leaving()).toBe(false);
      await vi.advanceTimersByTimeAsync(400);
      expect(s.leaving()).toBe(true);
      await vi.advanceTimersByTimeAsync(MOST_MS);
      expect(job.begun()).toBe(1);
    });

    it.each([
      ["has stopped coming", 0, QUIET_MS],
      ["only trickles", 1000, MOST_MS],
    ])("has it done without a file that %s", async (_, every, most) => {
      const s = stand();
      const job = work();
      const splash = free(s.el, 2, 1_000_000, job.last);
      const trickle = every > 0 ? setInterval(() => splash.more(1), every) : undefined;
      await vi.advanceTimersByTimeAsync(most - 100);
      expect(job.begun()).toBe(0);
      await vi.advanceTimersByTimeAsync(200);
      expect(job.begun()).toBe(1);
      // What comes after all does not begin it again.
      splash.arrived();
      splash.arrived();
      job.done();
      await vi.advanceTimersByTimeAsync(400);
      expect(s.leaving()).toBe(true);
      expect(job.begun()).toBe(1);
      clearInterval(trickle);
    });

    it("opens the game even if it goes wrong", async () => {
      const s = stand();
      const job = work();
      free(s.el, 1, 1000, job.last).arrived();
      job.fail();
      await vi.advanceTimersByTimeAsync(400);
      expect(s.leaving()).toBe(true);
    });

    it("asks for the touch only once it is done", async () => {
      const s = stand();
      const job = work();
      const splash = new Splash(s.el, 1, 1000, job.last);
      splash.arrived();
      await vi.advanceTimersByTimeAsync(2000);
      expect(s.asking()).toBe(false);
      job.done();
      await vi.advanceTimersByTimeAsync(400);
      expect(s.asking()).toBe(true);
    });
  });

  it("asks for a touch once the game is here, where nothing may be heard before one", () => {
    const s = stand();
    const splash = new Splash(s.el, 1, 1000);
    vi.advanceTimersByTime(1000);
    expect(s.asking()).toBe(false);
    splash.arrived();
    vi.advanceTimersByTime(400);
    expect(s.asking()).toBe(true);
    // However long that takes. Nobody comes into a game that is silent.
    vi.advanceTimersByTime(MOST_MS * 3);
    expect(s.leaving()).toBe(false);
    splash.enter();
    expect(s.leaving()).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(s.gone()).toBe(true);
  });

  it("asks nothing of somebody who has touched the page already", () => {
    const s = stand();
    const splash = new Splash(s.el, 1, 1000);
    vi.advanceTimersByTime(700);
    splash.enter();
    // It is still on its way.
    expect(s.leaving()).toBe(false);
    splash.arrived();
    vi.advanceTimersByTime(400);
    expect(s.leaving()).toBe(true);
    expect(s.asking()).toBe(false);
  });

  it("asks for it as well where something never came", () => {
    const s = stand();
    const splash = new Splash(s.el, 2, 1000);
    vi.advanceTimersByTime(QUIET_MS + 1500);
    expect([s.asking(), s.leaving()]).toEqual([true, false]);
    // What comes after all changes nothing about that.
    splash.arrived();
    vi.advanceTimersByTime(QUIET_MS);
    expect(s.leaving()).toBe(false);
    splash.enter();
    expect(s.leaving()).toBe(true);
  });

  it("goes as soon as its bar is full when there is nothing to wait for", () => {
    const s = stand();
    free(s.el, 0, 0);
    vi.advanceTimersByTime(300);
    expect(s.leaving()).toBe(true);
  });

  it("does nothing on a page that has none", () => {
    const splash = free(null, 1, 1000);
    splash.more(10);
    splash.arrived();
    splash.leave();
    vi.advanceTimersByTime(20_000);
  });

  // It is on the glass while the game's own styles arrive. A name the two of them share took the ball away once.
  it("shares no name with anything in the game, which would dress it as something else", () => {
    const page = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
    const from = page.indexOf('<div id="splash">');
    const screen = page.slice(from, page.indexOf("<script", from));
    const names = [...screen.matchAll(/class="([^"]+)"/g)].flatMap(([, all = ""]) => all.split(" "));
    expect(names).toEqual(expect.arrayContaining(["near", "hop", "go", "late"]));
    const src = new URL("../../src/", import.meta.url);
    const sheets = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".css"));
    expect(sheets.length).toBeGreaterThan(5);
    const taken = sheets.flatMap((sheet) => {
      const css = readFileSync(new URL(sheet.replaceAll("\\", "/"), src), "utf8");
      return names.filter((name) => new RegExp(`\\.${name}(?![\\w-])`).test(css)).map((name) => `.${name} in ${sheet}`);
    });
    expect(taken).toEqual([]);
  });

  // The page and all its style sheets share one list of them, and the last of two with one name takes the other's place.
  it("shares no animation's name with the game either, and nor do two of the game's own", () => {
    const src = new URL("../../src/", import.meta.url);
    const sheets = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".css"));
    const all = [new URL("../../index.html", import.meta.url), ...sheets.map((sheet) => new URL(sheet.replaceAll("\\", "/"), src))].flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/@keyframes ([\w-]+)/g)].map(([, name]) => name!),
    );
    expect(all).toContain("hop");
    expect(all.filter((name, i) => all.indexOf(name) !== i)).toEqual([]);
  });
});
