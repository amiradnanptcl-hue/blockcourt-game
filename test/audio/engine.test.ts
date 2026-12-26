// The browser's sound engine is the slowest thing the game asks for: a tenth of a second on a laptop,
// and four times that on a phone. It is made as the page begins to load, so that the first tap does not have
// to wait for it, and so that it is known in good time whether one is needed. Sound is on from the first moment that the browser allows: at once, or else with the first
// touch there is, wherever on the page that is.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Sound, switched } from "../../src/audio/sound";

/** The browser lets this site be heard: by itself, or because somebody has touched the page. */
let allowed = true;

class Engine {
  static all: Engine[] = [];
  state = allowed ? "running" : "suspended";
  onstatechange: (() => void) | null = null;
  readonly sampleRate = 48000;
  readonly currentTime = 0;
  readonly destination = {};
  started = 0;
  constructor() {
    Engine.all.push(this);
  }
  private asked: (() => void)[] = [];
  /** It never happens at once. And where nobody has touched the page it does not happen at all, and nothing is said. */
  resume(): Promise<void> {
    return new Promise((ok) => {
      this.asked.push(ok);
      if (allowed) void Promise.resolve().then(() => this.to("running"));
    });
  }
  suspend(): Promise<void> {
    return Promise.resolve().then(() => this.to("suspended"));
  }
  private to(state: string): void {
    if (this.state === state) return;
    this.state = state;
    if (state === "running") for (const ok of this.asked.splice(0)) ok();
    this.onstatechange?.();
  }
  private part(): Record<string, unknown> {
    const level = (): object => ({ value: 0, setTargetAtTime: () => {} });
    const part: Record<string, unknown> = { gain: level(), pan: level(), frequency: level(), Q: level(), threshold: level(), knee: level(), ratio: level(), attack: level(), release: level(), playbackRate: level() };
    part["connect"] = (to: unknown) => to;
    part["start"] = () => void this.started++;
    part["stop"] = () => {};
    return part;
  }
  createDynamicsCompressor = () => this.part();
  createGain = () => this.part();
  createConvolver = () => this.part();
  createBiquadFilter = () => this.part();
  createStereoPanner = () => this.part();
  createBufferSource = () => this.part();
  createBuffer = (_n: number, length: number, rate: number) => ({ duration: length / rate, length, sampleRate: rate, copyToChannel: () => {} });
}

beforeEach(() => {
  Engine.all = [];
  allowed = true;
  vi.useFakeTimers();
  vi.stubGlobal("window", { AudioContext: Engine, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Lets everything be made that is made while the page loads. */
function loaded(): Sound {
  const sound = new Sound();
  sound.prepare();
  vi.runAllTimers();
  return sound;
}

/** Lets whatever is on its way in the engine happen. */
async function settled(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

describe("the sound engine", () => {
  it("is made while the page loads, and the first tap makes nothing", () => {
    const sound = loaded();
    expect(Engine.all.length).toBe(1);
    sound.unlock();
    expect(Engine.all.length).toBe(1);
  });

  it("comes before the sounds that are made here, and plays each once that is there", async () => {
    const sound = new Sound();
    sound.prepare();
    expect(Engine.all.length).toBe(1);
    await settled();
    sound.play("tick");
    expect(Engine.all[0]?.started).toBe(0);
    vi.runAllTimers();
    sound.play("tick");
    expect(Engine.all[0]?.started).toBe(1);
  });

  it("is heard from the first moment where the browser lets it be", async () => {
    const sound = loaded();
    let told = 0;
    sound.whenFree(() => told++);
    await settled();
    expect(sound.heard).toBe(true);
    expect(told).toBe(1);
    sound.play("tick");
    expect(Engine.all[0]?.started).toBe(1);
  });

  it("is heard from the first touch where it does not, and says so then", async () => {
    allowed = false;
    const sound = loaded();
    let told = 0;
    sound.whenFree(() => told++);
    await settled();
    expect(sound.heard).toBe(false);
    expect(sound.asleep).toBe(true);
    // Nothing is saved up meanwhile, to come all at once later.
    for (let i = 0; i < 9; i++) sound.play("tick");
    expect(Engine.all[0]?.started).toBe(0);
    allowed = true;
    sound.unlock();
    // The sound of the touch itself is not lost, though the engine is still on its way up.
    sound.play("tick");
    expect(Engine.all[0]?.started).toBe(1);
    await settled();
    expect(sound.heard).toBe(true);
    expect(sound.asleep).toBe(false);
    expect(told).toBe(1);
    sound.unlock();
    await settled();
    expect(told).toBe(1);
  });

  it("tells whoever asks once it is heard already", async () => {
    const sound = loaded();
    await settled();
    let told = 0;
    sound.whenFree(() => told++);
    expect(told).toBe(1);
  });

  it("goes quiet with the page, and is there again with it", async () => {
    const sound = loaded();
    await settled();
    sound.setHidden(true);
    await settled();
    expect(sound.heard).toBe(false);
    sound.play("tick");
    expect(Engine.all[0]?.started).toBe(0);
    // A key that is pressed on another page does not wake it.
    sound.unlock();
    await settled();
    expect(sound.heard).toBe(false);
    sound.setHidden(false);
    await settled();
    expect(sound.heard).toBe(true);
  });

  it("is made by the touch itself for somebody quicker than the page", async () => {
    const sound = new Sound();
    sound.unlock();
    expect(Engine.all.length).toBe(1);
    await settled();
    expect(sound.heard).toBe(true);
    sound.prepare();
    vi.runAllTimers();
    expect(Engine.all.length).toBe(1);
  });

  it("wakes at a tap on a switch that says it is on, and is not put off by it", () => {
    // It says On and nothing is to be heard: whoever taps it there wants to hear something.
    expect(switched(true, true)).toBe(true);
    expect(switched(true, false)).toBe(false);
    expect(switched(false, true)).toBe(true);
    expect(switched(false, false)).toBe(true);
  });

  it("says so too where there is none, as soon as it is known", () => {
    vi.stubGlobal("window", { setTimeout: (f: () => void, ms: number) => setTimeout(f, ms) });
    const sound = new Sound();
    let told = 0;
    sound.whenFree(() => told++);
    expect(told).toBe(0);
    sound.prepare();
    expect(told).toBe(1);
  });

  it("does without where there is none", () => {
    vi.stubGlobal("window", { setTimeout: (f: () => void, ms: number) => setTimeout(f, ms) });
    const sound = loaded();
    expect(() => {
      sound.unlock();
      sound.play("tick");
    }).not.toThrow();
    expect([sound.heard, sound.asleep]).toEqual([false, false]);
    // No touch would change that, so nobody is asked for one.
    let told = 0;
    sound.whenFree(() => told++);
    expect(told).toBe(1);
  });
});
