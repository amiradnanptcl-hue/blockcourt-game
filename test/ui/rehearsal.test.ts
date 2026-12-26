// The copy of the signs that is painted once behind the loading screen. What matters is that every showing gets a
// picture of its own, that nothing of it is left on the page, and that the game never waits for it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { paintOnce } from "../../src/ui/rehearsal";

/** Just enough of a page: what is on it, and pictures that are drawn when the test says so. */
class Part {
  className = "ui";
  inert = false;
  readonly said = new Map<string, string>();
  gone = false;
  pages = [{ gone: false, remove() { this.gone = true; } }];
  setAttribute(name: string, value: string): void {
    this.said.set(name, value);
  }
  querySelectorAll(): unknown[] {
    return this.pages;
  }
  remove(): void {
    this.gone = true;
  }
}
class Root extends Part {
  copy: Part | null = null;
  cloneNode(): Part {
    return (this.copy = new Part());
  }
}
/** What is on the page itself, over everything. */
let up: Part | null = null;
const body = { append: (copy: Part) => void (up = copy) };

let next: (() => void)[] = [];
const draw = async (): Promise<void> => {
  for (const act of next.splice(0)) act();
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

beforeEach(() => {
  next = [];
  up = null;
  vi.useFakeTimers();
  vi.stubGlobal("document", { hidden: false, body });
  vi.stubGlobal("requestAnimationFrame", (act: () => void) => next.push(act));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("what stands over the play", () => {
  it("is shown one thing in each picture, on a copy nobody can reach, and is then taken away", async () => {
    const root = new Root();
    const shown: string[] = [];
    let done = false;
    const all = paintOnce(root as unknown as HTMLElement, ["a", "b", "c"].map((name) => () => void shown.push(name))).then(() => (done = true));
    const copy = up as Part | null;
    expect(copy, "it is on the page").toBe(root.copy);
    expect(copy?.className).toContain("is-painted");
    expect(copy?.inert && copy.said.get("aria-hidden") === "true", "and cannot be touched or heard").toBe(true);
    expect(copy?.pages[0]?.gone, "without the pages").toBe(true);
    expect(root.pages[0]?.gone, "which stay where they belong").toBe(false);
    for (const so of ["a", "a,b", "a,b,c"]) {
      await draw();
      expect(shown.join()).toBe(so);
      expect(copy?.gone, "still there").toBe(false);
    }
    await draw();
    await all;
    expect(done && copy?.gone, "gone when the last one has been painted").toBe(true);
  });

  it("is not waited for where no pictures are drawn", async () => {
    const root = new Root();
    let done = false;
    void paintOnce(root as unknown as HTMLElement, Array.from({ length: 12 }, () => () => {})).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(1000);
    expect(done, "a second at the most").toBe(true);
    expect((up as Part | null)?.gone).toBe(true);
  });

  it("is left out on a page nobody is looking at", async () => {
    vi.stubGlobal("document", { hidden: true, body });
    const root = new Root();
    await paintOnce(root as unknown as HTMLElement, [() => {}]);
    expect(root.copy).toBeNull();
  });
});
