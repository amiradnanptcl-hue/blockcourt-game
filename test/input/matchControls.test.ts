// What the keyboard does in a match and on a page. The thumbs need a real screen, and were tried on one.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type MatchControlHooks, MatchControls } from "../../src/input/matchControls";
import { Pad } from "../../src/input/pad";
import { Move } from "../../src/sim/match/command";

/** As much of the page as the controls ask for. */
class FakeElement {
  className = "";
  readonly style = { transform: "" };
  readonly classList = { toggle: () => false, add: () => undefined, remove: () => undefined };
  constructor(private readonly onPage = false) {}
  append(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
  closest(): FakeElement | null {
    return this.onPage ? this : null;
  }
}

const heard = new Map<string, (e: unknown) => void>();
let playing = true;
let out = 0;

const press = (code: string, target: unknown = null, more: object = {}): void => {
  heard.get("keydown")?.({ code, target, repeat: false, timeStamp: 0, preventDefault: () => undefined, ...more });
};

/** The court under a pair of thumbs, 390 wide. Its events are sent to whoever listens. */
class FakeCourt extends FakeElement {
  readonly on = new Map<string, (e: unknown) => void>();
  override addEventListener(type?: string, fn?: (e: unknown) => void): void {
    if (type && fn) this.on.set(type, fn);
  }
  getBoundingClientRect(): object {
    return { left: 0, top: 0, width: 390, height: 844 };
  }
  touch(type: string, x: number, at: number, y = 600): void {
    this.on.get(type)?.({ target: null, pointerId: 1, clientX: x, clientY: y, timeStamp: at, preventDefault: () => undefined });
  }
}

/** A thumb on the right of the court, and what the game hears of it. */
function thumb(more: Partial<MatchControlHooks> = {}): { court: FakeCourt; controls: MatchControls; heard: string[]; at(ms: number): void } {
  vi.stubGlobal("Element", FakeElement);
  vi.stubGlobal("document", { createElement: () => new FakeElement(), addEventListener: () => undefined, removeEventListener: () => undefined });
  vi.stubGlobal("window", { addEventListener: (type: string, fn: (e: unknown) => void) => heard.set(type, fn), removeEventListener: () => undefined });
  let now = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  const pad = new Pad();
  const said: string[] = [];
  vi.spyOn(pad, "swipe").mockImplementation((dir, move = Move.Cross) => void said.push(`${["cross", "back", "spin"][move]} ${dir}`));
  vi.spyOn(pad, "press").mockImplementation(() => void said.push("down"));
  vi.spyOn(pad, "release").mockImplementation(() => void said.push("up"));
  const court = new FakeCourt();
  const controls = new MatchControls(court as unknown as HTMLElement, pad, {
    onPress: () => undefined,
    playing: () => true,
    tickAt: () => 0,
    canSwipe: () => true,
    finishing: () => false,
    unhurried: () => false,
    early: () => 0,
    heading: () => 0,
    onButton: () => undefined,
    onPause: () => undefined,
    ...more,
  });
  return { court, controls, heard: said, at: (ms) => void (now = 1000 + ms) };
}

describe("a flick", () => {
  /** Whether a thumb that takes `ms` to go 40 to the right has flicked, and whether it was taken for a press on the way. */
  const flicks = (ms: number, unhurried: boolean): [swiped: boolean, pressed: boolean] => {
    vi.stubGlobal("Element", FakeElement);
    vi.stubGlobal("document", { createElement: () => new FakeElement(), addEventListener: () => undefined, removeEventListener: () => undefined });
    vi.stubGlobal("window", { addEventListener: () => undefined, removeEventListener: () => undefined });
    let now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const pad = new Pad();
    const swipe = vi.spyOn(pad, "swipe");
    const down = vi.spyOn(pad, "press");
    const court = new FakeCourt();
    const controls = new MatchControls(court as unknown as HTMLElement, pad, {
      onPress: () => undefined,
      playing: () => true,
      tickAt: () => 0,
      canSwipe: () => true,
      finishing: () => false,
      unhurried: () => unhurried,
      early: () => 0,
      heading: () => 0,
      onButton: () => undefined,
      onPause: () => undefined,
    });
    court.touch("pointerdown", 300, now);
    for (let i = 1; i <= 10; i++) {
      now = 1000 + (ms * i) / 10;
      court.touch("pointermove", 300 + 4 * i, now);
      controls.poll(now);
    }
    return [swipe.mock.calls.length > 0, down.mock.calls.length > 0];
  };
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("is quick in a match, where a thumb that stays is a shot", () => {
    expect(flicks(90, false)).toEqual([true, false]);
    expect(flicks(500, false)).toEqual([false, true]);
  });

  it("may take its time where there is nothing else it could mean", () => {
    expect(flicks(90, true)).toEqual([true, false]);
    expect(flicks(900, true)).toEqual([true, false]);
  });
});

describe("which way it goes", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** A quick one, so far across and so far down. */
  const flick = (dx: number, dy: number, hooks: Partial<MatchControlHooks> = {}): string[] => {
    const t = thumb(hooks);
    t.court.touch("pointerdown", 300, 0);
    for (let i = 1; i <= 5; i++) {
      t.at(i * 10);
      t.court.touch("pointermove", 300 + (dx * i) / 5, i * 10, 600 + (dy * i) / 5);
    }
    t.court.touch("pointerup", 300 + dx, 60, 600 + dy);
    return t.heard;
  };

  it("sideways steps across, down the screen hops back, and up it spins", () => {
    expect(flick(40, 6)).toEqual(["cross 1"]);
    expect(flick(-40, -6)).toEqual(["cross -1"]);
    expect(flick(5, 40)).toEqual(["back 1"]);
    expect(flick(-5, -40)).toEqual(["spin 1"]);
  });

  it("is none of them if it goes nowhere in particular", () => {
    expect(flick(30, 29)).toEqual(["down", "up"]);
  });
});

describe("a thumb that slides while it holds the button", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** Down, held until it counts as a press, then so far to the side in so many milliseconds, and up. */
  const slide = (dx: number, ms: number, finishing: boolean): string[] => {
    const t = thumb({ finishing: () => finishing });
    t.court.touch("pointerdown", 300, 0);
    t.at(100);
    t.controls.poll(1100);
    for (let i = 1; i <= 10; i++) {
      const at = 200 + (ms * i) / 10;
      t.at(at);
      t.court.touch("pointermove", 300 + (dx * i) / 10, at);
      t.controls.poll(1000 + at);
    }
    t.court.touch("pointerup", 300 + dx, 900);
    return t.heard;
  };

  it("adds a flourish to a shot at the ring, once, and lets go of it as ever", () => {
    expect(slide(50, 90, true)).toEqual(["down", "cross 1", "up"]);
    expect(slide(-50, 90, true)).toEqual(["down", "cross -1", "up"]);
  });

  it("does nothing by creeping, nor when no such shot is going up", () => {
    expect(slide(30, 1200, true)).toEqual(["down", "up"]);
    expect(slide(50, 90, false)).toEqual(["down", "up"]);
  });
});

describe("the keys", () => {
  beforeEach(() => {
    vi.stubGlobal("Element", FakeElement);
    vi.stubGlobal("document", { createElement: () => new FakeElement(), addEventListener: () => undefined, removeEventListener: () => undefined });
    vi.stubGlobal("window", { addEventListener: (type: string, fn: (e: unknown) => void) => heard.set(type, fn), removeEventListener: () => undefined });
    playing = true;
    out = 0;
    const hooks: MatchControlHooks = {
      onPress: () => undefined,
      playing: () => playing,
      tickAt: () => 0,
      canSwipe: () => false,
      finishing: () => false,
      unhurried: () => false,
      early: () => 0,
      heading: () => 0,
      onButton: () => undefined,
      onPause: () => out++,
    };
    new MatchControls(new FakeElement() as unknown as HTMLElement, new Pad(), hooks);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("Escape and P stop a match", () => {
    press("Escape");
    press("KeyP");
    expect(out).toBe(2);
  });

  it("Escape is the way out of a page as well, wherever on it the keyboard is", () => {
    playing = false;
    press("Escape");
    press("Escape", new FakeElement(true));
    expect(out).toBe(2);
  });

  it("holding the key down, or with another, does nothing more", () => {
    press("Escape", null, { repeat: true });
    press("Escape", null, { ctrlKey: true });
    expect(out).toBe(0);
  });

  it("C hops back, V spins, and Q and E step across, or turn on the way up to the ring", () => {
    vi.unstubAllGlobals();
    let can = true;
    let up = false;
    const t = thumb({ canSwipe: () => can, finishing: () => up });
    for (const code of ["KeyC", "KeyV", "KeyQ", "KeyE"]) press(code);
    expect(t.heard).toEqual(["back 1", "spin 1", "cross -1", "cross 1"]);
    t.heard.length = 0;
    can = false;
    for (const code of ["KeyC", "KeyV", "KeyQ"]) press(code);
    expect(t.heard).toEqual([]);
    up = true;
    for (const code of ["KeyC", "KeyV", "KeyE"]) press(code);
    expect(t.heard).toEqual(["cross 1"]);
    vi.restoreAllMocks();
  });

  it("the keys that play do nothing on a page", () => {
    playing = false;
    for (const code of ["Space", "KeyW", "ShiftLeft", "KeyQ", "KeyC", "KeyV"]) press(code);
    expect(out).toBe(0);
  });
});
