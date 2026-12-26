// The clockwork of a picture that moves: held, let go on, put to a moment. There is no browser here, so the
// browser's own animation is stood in for by one that keeps to the same rules.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Cues } from "../../src/ui/cues";

/** An animation as the standard has it: to play one that stands at its end begins it again. */
class Runs {
  static all: Runs[] = [];
  onfinish: (() => void) | null = null;
  playState = "running";
  currentTime = 0;
  readonly end: number;
  constructor(
    readonly effect: { getComputedTiming(): { endTime: number }; fill?: string },
    _timeline?: unknown,
  ) {
    this.end = effect.getComputedTiming().endTime;
    Runs.all.push(this);
  }
  play(): void {
    if (this.currentTime >= this.end) this.currentTime = 0;
    this.playState = "running";
  }
  /** Everything goes on for the moment it takes the browser to hold it. */
  pause(): void {
    this.currentTime += Runs.slow;
    this.playState = "paused";
  }
  static slow = 0;
  finish(): void {
    if (this.end === Infinity) throw new Error("has no end");
    this.currentTime = this.end;
    this.playState = "finished";
    this.onfinish?.();
  }
  cancel(): void {
    this.playState = "idle";
  }
  pass(ms: number): void {
    if (this.playState !== "running") return;
    this.currentTime += ms;
    if (this.currentTime >= this.end) this.finish();
  }
}

interface Timing {
  delay?: number;
  duration: number;
  iterations?: number;
  fill?: string;
}
const effect = ({ delay = 0, duration, iterations = 1, fill }: Timing) => ({ getComputedTiming: () => ({ endTime: iterations === Infinity ? Infinity : delay + duration }), ...(fill === undefined ? {} : { fill }) });
const part = () => ({ animate: (_frames: unknown, timing: Timing) => new Runs(effect(timing)) }) as unknown as HTMLElement;
const pass = (ms: number): void => {
  for (const one of [...Runs.all]) one.pass(ms);
};
const cues = (): Cues => new Cues({} as HTMLElement);

beforeEach(() => {
  Runs.all = [];
  Runs.slow = 0;
  vi.stubGlobal("Animation", Runs);
  vi.stubGlobal("KeyframeEffect", class {
    readonly getComputedTiming: () => { endTime: number };
    constructor(_target: null, _frames: null, timing: Timing) {
      this.getComputedTiming = effect(timing).getComputedTiming;
    }
  });
  vi.stubGlobal("document", { timeline: {} });
});
afterEach(() => vi.unstubAllGlobals());

describe("what moves in a picture", () => {
  it("does each thing at its moment, and not while it is held", () => {
    const c = cues();
    const said: string[] = [];
    c.say(1, () => said.push("one"));
    c.say(2, () => said.push("two"));
    pass(1000);
    expect(said).toEqual(["one"]);
    c.hold(true);
    pass(5000);
    expect(said).toEqual(["one"]);
    c.hold(false);
    pass(999);
    expect(said).toEqual(["one"]);
    pass(1);
    expect(said).toEqual(["one", "two"]);
  });

  it("never begins again what came to its end in the moment of being held", () => {
    const c = cues();
    const said: string[] = [];
    c.move(part(), [], 0.5, 0.5);
    c.say(1, () => said.push("one"));
    c.sway(part(), [], 1);
    pass(990);
    Runs.slow = 16;
    c.hold(true);
    c.hold(false);
    expect(Runs.all.map((one) => one.currentTime)).toEqual([1000, 1000, 1006]);
    // What was to be done then is done, once.
    expect(said).toEqual(["one"]);
    pass(5000);
    expect(said).toEqual(["one"]);
  });

  it("can be put to any moment, and stays there without a sound", () => {
    const c = cues();
    const said: string[] = [];
    c.move(part(), [], 0.5, 0.5);
    c.say(1, () => said.push("one"));
    c.sway(part(), [], 1);
    c.seek(6.5);
    pass(5000);
    expect(Runs.all.map((one) => [one.playState, one.currentTime])).toEqual([["paused", 6500], ["paused", 6500], ["paused", 6500]]);
    expect(said).toEqual([]);
  });

  it("stands where the first move begins until then, and between two where the last one ended", () => {
    const c = cues();
    const [one, two] = [part(), part()];
    c.move(one, [], 0, 1);
    c.move(two, [], 0, 1);
    c.move(one, [], 2, 1);
    expect(Runs.all.map((r) => r.effect.fill)).toEqual(["both", "both", "forwards"]);
    c.clear();
    expect(Runs.all.every((r) => r.playState === "idle")).toBe(true);
    c.move(one, [], 0, 1);
    expect(Runs.all.at(-1)!.effect.fill).toBe("both");
  });
});
