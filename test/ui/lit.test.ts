// How words and animations are changed while a match is played. Both can make the browser lay the whole
// page out in the middle of a picture, which a slow phone feels.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lit, put, restart, stop, Widths } from "../../src/ui/lit";

interface Words {
  nodeType: number;
  data: string;
}

/** Just enough of an element: words, classes, and a count of how often the page was asked to lay itself out. */
class Element {
  words: Words | null = null;
  readonly on = new Set<string>();
  readonly dataset: Record<string, string> = {};
  firstElementChild: Element | null = null;
  built = 0;
  asked = 0;
  wide = 0;
  readonly classList = {
    add: (name: string) => void this.on.add(name),
    remove: (name: string) => void this.on.delete(name),
    contains: (name: string) => this.on.has(name),
  };
  get firstChild(): unknown {
    return this.words ?? this.firstElementChild;
  }
  get lastChild(): unknown {
    return this.firstElementChild ?? this.words;
  }
  get textContent(): string {
    return this.words?.data ?? "";
  }
  set textContent(text: string) {
    this.built++;
    this.words = text === "" ? null : { nodeType: 3, data: text };
    this.firstElementChild = null;
  }
  get offsetWidth(): number {
    return void this.asked++, this.wide;
  }
}
const page = (el: Element): HTMLElement => el as unknown as HTMLElement;

describe("words that change during a match", () => {
  it("are changed where they stand, and not built again", () => {
    const el = new Element();
    put(page(el), "1:30");
    expect(el.textContent).toBe("1:30");
    expect(el.built).toBe(1);
    const { words } = el;
    put(page(el), "1:29");
    expect(el.textContent).toBe("1:29");
    expect(el.words).toBe(words);
    expect(el.built).toBe(1);
  });

  it("leave nothing behind when there are none", () => {
    const el = new Element();
    put(page(el), "Fouls 1");
    put(page(el), "");
    // Not even an empty text: whether an element is empty decides whether it is shown (`:empty` in the styles).
    expect(el.firstChild).toBeNull();
    put(page(el), "Fouls 2");
    expect(el.textContent).toBe("Fouls 2");
  });

  it("take the place of whatever else was there", () => {
    const el = new Element();
    el.firstElementChild = new Element();
    put(page(el), "Fouls 2");
    expect(el.textContent).toBe("Fouls 2");
    expect(el.firstElementChild).toBeNull();
    // Words with something after them are not all there is.
    const mixed = new Element();
    mixed.words = { nodeType: 3, data: "a" };
    mixed.firstElementChild = new Element();
    put(page(mixed), "b");
    expect(mixed.textContent).toBe("b");
    expect(mixed.firstElementChild).toBeNull();
  });

  it("are lit twice: the word, and the edge under it", () => {
    const el = new Element();
    el.firstElementChild = new Element();
    const word = el.firstElementChild;
    lit(page(el), "Shoot");
    lit(page(el), "Pass");
    expect(el.dataset["text"]).toBe("Pass");
    expect(word.textContent).toBe("Pass");
    expect(word.built).toBe(1);
  });
});

describe("how wide a word is", () => {
  it("is asked of the page once for each word", () => {
    const el = new Element();
    const widths = new Widths();
    // A page that is not there yet has no widths to give, and that is not kept.
    expect(widths.of(page(el), "Good")).toBe(0);
    el.wide = 90;
    expect(widths.of(page(el), "Good")).toBe(90);
    el.wide = 160;
    expect(widths.of(page(el), "Perfect")).toBe(160);
    const { asked } = el;
    expect(widths.of(page(el), "Good")).toBe(90);
    expect(widths.of(page(el), "Perfect")).toBe(160);
    expect(el.asked).toBe(asked);
  });
});

describe("an animation that begins again", () => {
  /** What was on each time the browser was asked to look at the page. */
  let looks: string[][] = [];
  const all: Element[] = [];
  const made = (): Element => {
    const el = new Element();
    all.push(el);
    return el;
  };
  /** Whatever waits for the end of this piece of work. */
  const after = (): Promise<void> => new Promise((done) => queueMicrotask(done));
  beforeEach(() => {
    looks = [];
    all.length = 0;
    vi.stubGlobal("getComputedStyle", () => ({
      get animationName() {
        return void looks.push(all.flatMap((el) => [...el.on])), "none";
      },
    }));
  });
  afterEach(() => void vi.unstubAllGlobals());

  it("begins once the browser has seen it without, and the page is not laid out for it", async () => {
    const plate = made();
    const call = made();
    plate.on.add("is-hit");
    call.on.add("is-on");
    restart(page(plate), "is-hit");
    restart(page(call), "is-on");
    await after();
    expect(plate.on.has("is-hit")).toBe(true);
    expect(call.on.has("is-on")).toBe(true);
    // One look is enough for all that begin in a picture, and it has to find none of them on.
    expect(looks).toEqual([[]]);
    expect(plate.asked + call.asked).toBe(0);
  });

  it("does not come after it has been stopped", async () => {
    const call = made();
    restart(page(call), "is-on");
    stop(page(call), "is-on");
    await after();
    expect(call.on.has("is-on")).toBe(false);
    restart(page(call), "is-on");
    await after();
    expect(call.on.has("is-on")).toBe(true);
    stop(page(call), "is-on");
    await after();
    expect(call.on.has("is-on")).toBe(false);
  });

  it("asked for twice in one picture, begins once", async () => {
    const call = made();
    restart(page(call), "is-on");
    restart(page(call), "is-on");
    await after();
    expect(call.on.has("is-on")).toBe(true);
    expect(looks.length).toBe(1);
  });
});
