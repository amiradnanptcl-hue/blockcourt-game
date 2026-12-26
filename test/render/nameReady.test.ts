// Getting the name's own explosion ready behind the loading screen. It has a graphics context of its own, and what it asks
// of the chip stands in one line with what the whole court asks. So it asks first, and its picture may come later.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NameBurst, Rewind } from "../../src/render/nameBurst";

/** What was asked of the chip, in order. */
let said: string[] = [];
/** The chip is done with the program. */
let made = true;
/** There are no graphics to be had for it. */
let none = false;

vi.mock("three", async (original) => {
  const three = await original<typeof import("three")>();
  class WebGLRenderer {
    readonly debug = {};
    readonly info = { programs: [{ isReady: () => made, getUniforms: () => said.push("asked"), getAttributes: () => {} }] };
    outputColorSpace = "";
    constructor() {
      if (none) throw new Error("no graphics");
      said.push("context");
    }
    getContext = () => ({ isContextLost: () => false });
    compile = () => said.push("program");
    setPixelRatio = () => {};
    setSize = (w: number, h: number) => said.push(`size ${w} x ${h}`);
    render = () => said.push("drawn");
    dispose = () => {};
    forceContextLoss = () => said.push("gone");
  }
  return { ...three, WebGLRenderer };
});

const box = (left: number, top: number, width: number, height: number): DOMRect => ({ left, top, width, height }) as DOMRect;

/** The name on a page: its letters, its picture, and the canvas once that is there. */
function page(): { name: HTMLElement; classes: Set<string>; at: { letters: DOMRect; canvas: DOMRect }; canvases: number; come: () => void; fail: () => void } {
  let done = (): void => {};
  let failed = (_: Error): void => {};
  const classes = new Set<string>();
  const at = { letters: box(20, 100, 350, 180), canvas: box(0, 0, 390, 844) };
  const set = {
    classes,
    at,
    canvases: 0,
    come: () => done(),
    fail: () => failed(new Error("not a picture")),
    name: undefined as unknown as HTMLElement,
  };
  const picture = { width: 1440, height: 768, decode: () => new Promise<void>((yes, no) => ([done, failed] = [yes, no])) };
  const letters = {
    get offsetWidth() {
      return at.letters.width;
    },
    getBoundingClientRect: () => at.letters,
    after: () => set.canvases++,
  };
  vi.stubGlobal("document", { createElement: () => ({ getBoundingClientRect: () => at.canvas, remove: () => set.canvases-- }) });
  vi.stubGlobal("window", { devicePixelRatio: 3 });
  set.name = {
    querySelector: (what: string) => (what === "span" ? letters : picture),
    classList: { add: (one: string) => classes.add(one), remove: (one: string) => classes.delete(one) },
  } as unknown as HTMLElement;
  return set;
}

const breath = (): Promise<void> => new Promise((done) => setTimeout(done, 25));

beforeEach(() => {
  said = [];
  made = true;
  none = false;
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

describe("the name's explosion", () => {
  it("asks the chip for all it needs at once, with its picture still on the way", () => {
    const set = page();
    void NameBurst.ready(set.name, () => false);
    expect(said.slice(0, 1)).toEqual(["context"]);
    expect(said).toContain("program");
    expect(said).not.toContain("drawn");
    expect(said).not.toContain("asked");
    // Its parts are what is seen of the name from now on.
    expect(set.classes.has("is-apart")).toBe(true);
  });

  it("is drawn once both the picture and the program are there, and waits for neither", async () => {
    made = false;
    const set = page();
    const ready = NameBurst.ready(set.name, () => false);
    set.come();
    await breath();
    expect(said).not.toContain("asked");
    expect(said).not.toContain("drawn");
    made = true;
    expect(await ready).not.toBeNull();
    expect(said.at(-1)).toBe("drawn");
  });

  it("hangs round the name where that is by then", async () => {
    const hung = vi.spyOn(Rewind.prototype, "hang");
    const set = page();
    const ready = NameBurst.ready(set.name, () => false);
    // Its letters have come meanwhile, and what is above it on the page is taller now.
    set.at.letters = box(20, 160, 350, 180);
    set.come();
    await ready;
    const [early, late] = [hung.mock.calls[0]?.[0], hung.mock.calls.at(-1)?.[0]];
    expect(hung).toHaveBeenCalledTimes(2);
    expect(late?.head).toBeGreaterThan((early?.head ?? 0) + 10);
    hung.mockRestore();
  });

  it("is as large as the page is by then", async () => {
    const set = page();
    const ready = NameBurst.ready(set.name, () => false);
    expect(said).toContain("size 390 x 844");
    set.at.canvas = box(0, 0, 844, 390);
    set.come();
    await ready;
    expect(said.slice(-2)).toEqual(["size 844 x 390", "drawn"]);
    // Nothing is made anew for a page that is as it was.
    said = [];
    const same = page();
    const again = NameBurst.ready(same.name, () => false);
    same.come();
    await again;
    expect(said.filter((one) => one.startsWith("size"))).toHaveLength(1);
  });

  it.each([
    ["nobody waits for it any more", (set: ReturnType<typeof page>) => set.come(), () => true],
    ["its picture cannot be had", (set: ReturnType<typeof page>) => set.fail(), () => false],
    [
      "the name is not on the page any more",
      (set: ReturnType<typeof page>) => {
        set.at.letters = box(0, 0, 0, 0);
        set.come();
      },
      () => false,
    ],
  ])("leaves nothing behind when %s", async (_, then, late) => {
    const set = page();
    const ready = NameBurst.ready(set.name, late);
    then(set);
    expect(await ready).toBeNull();
    expect(set.canvases).toBe(0);
    expect(set.classes.size).toBe(0);
    expect(said).not.toContain("drawn");
    expect(said.at(-1)).toBe("gone");
  });

  it("asks for nothing at all where the name is not shown, and does without where there are no graphics for it", async () => {
    const hidden = page();
    hidden.at.letters = box(0, 0, 0, 0);
    expect(await NameBurst.ready(hidden.name, () => false)).toBeNull();
    expect(said).toEqual([]);
    none = true;
    const without = page();
    expect(await NameBurst.ready(without.name, () => false)).toBeNull();
    expect(without.canvases).toBe(0);
    expect(without.classes.size).toBe(0);
  });
});
