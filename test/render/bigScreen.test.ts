// The scoreboard over the centre spot is a picture painted while the match is on. A whole one takes a slow
// phone eight thousandths of a second, half of the time there is for everything.
import type { Mesh, MeshBasicMaterial } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bannersFor } from "../../src/levels/matchUp";
import { type BoardFacts, BigScreen } from "../../src/render/arenaScreens";

/** What has been written, and on how big a canvas. */
let written: { text: string; on: number }[] = [];
/** The pictures that have been asked for, and those that have been drawn. */
let asked: Crest[] = [];
let drawn: unknown[] = [];

class Crest {
  src = "";
  complete = false;
  naturalWidth = 0;
  private waiting: (() => void)[] = [];
  constructor() {
    asked.push(this);
  }
  addEventListener(_: "load", tell: () => void): void {
    this.waiting.push(tell);
  }
  /** It has come. */
  come(): void {
    this.complete = true;
    this.naturalWidth = 320;
    for (const tell of this.waiting.splice(0)) tell();
  }
}

function canvas(): object {
  const it = { width: 0, height: 0, getContext: () => g };
  const kept: Record<string, unknown> = {
    fillText: (text: string) => void written.push({ text, on: it.width }),
    measureText: () => ({ width: 100 }),
    drawImage: (picture: unknown) => void drawn.push(picture),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(4 * w * h) }),
  };
  const g = new Proxy(kept, { get: (all, name) => (name in all ? all[name as string] : () => {}), set: (all, name, value) => ((all[name as string] = value), true) });
  return it;
}

beforeEach(() => {
  written = [];
  asked = [];
  drawn = [];
  vi.stubGlobal("Image", Crest);
  vi.stubGlobal("document", { createElement: canvas, createElementNS: canvas });
  vi.stubGlobal("Path2D", class {});
});
afterEach(() => void vi.unstubAllGlobals());

const FRAME = 1 / 60;
const [cobras, ninjas] = bannersFor(["cobras", "ninjas"], 0);
const facts = (): BoardFacts => ({ home: cobras, away: ninjas, homeScore: 0, awayScore: 0, seconds: 90, period: "1st Half" });

/** One picture with the board in view. */
function draw(screen: BigScreen): void {
  screen.group.traverse((o) => {
    const mesh = o as Mesh;
    if (mesh.isMesh) (mesh.onBeforeRender as () => void)();
  });
}
const uploads = (screen: BigScreen): number => {
  let n = 0;
  screen.group.traverse((o) => {
    const { map } = ((o as Mesh).material ?? {}) as MeshBasicMaterial;
    const { width, height } = (map?.image ?? { width: 0, height: 0 }) as { width: number; height: number };
    if (map) n += map.version * width * height;
  });
  return n;
};
const has = (text: string): boolean => written.some((w) => w.text === text);

describe("the big screen", () => {
  it("shows the names, the score, the half and the time from the first picture", () => {
    const screen = new BigScreen();
    screen.show(facts(), FRAME);
    for (const text of ["Cobras", "Ninjas", "0", "1st Half", "1:30"]) expect(has(text), text).toBe(true);
  });

  it("paints a second going by on a small picture of its own", () => {
    const screen = new BigScreen();
    const f = facts();
    screen.show(f, FRAME);
    draw(screen);
    const whole = uploads(screen);
    written = [];
    f.seconds = 89;
    screen.show(f, FRAME);
    expect(written.map((w) => w.text)).toEqual(["1:29"]);
    expect(uploads(screen) - whole).toBeLessThan(whole / 6);
    // And nothing at all between two seconds.
    written = [];
    draw(screen);
    screen.show(f, FRAME);
    expect(written.length).toBe(0);
  });

  it("puts a basket up a moment later, when the picture of the basket itself is done with", () => {
    const screen = new BigScreen();
    const f = facts();
    screen.show(f, FRAME);
    draw(screen);
    written = [];
    f.homeScore = 2;
    screen.show(f, FRAME);
    expect(has("2")).toBe(false);
    let waited = 0;
    while (!has("2") && waited < 2) {
      draw(screen);
      screen.show(f, FRAME);
      waited += FRAME;
    }
    expect(waited).toBeGreaterThan(0.1);
    expect(waited).toBeLessThan(0.6);
  });

  it("is painted afresh for two other teams", () => {
    const screen = new BigScreen();
    const f = facts();
    screen.show(f, FRAME);
    draw(screen);
    written = [];
    [f.home, f.away] = bannersFor(["frost", "rhinos"], 1);
    screen.due();
    screen.show(f, FRAME);
    for (const text of ["Rhinos", "Frost"]) expect(has(text), text).toBe(true);
    expect(has("Cobras")).toBe(false);
  });

  it("does not wait for the crests, and puts each up when it comes", () => {
    const screen = new BigScreen();
    const f = facts();
    // Two that nobody has asked for yet: a crest is kept once it is here.
    [f.home, f.away] = bannersFor(["voltage", "flamingos"], 0);
    screen.show(f, FRAME);
    const crests = (): unknown[] => drawn.filter((d) => d instanceof Crest);
    expect(crests()).toEqual([]);
    expect(has("Voltage")).toBe(true);
    expect(asked.map((c) => /crest_(\w+)\.webp/.exec(c.src)?.[1])).toEqual(["voltage", "flamingos"]);
    for (const c of asked) c.come();
    draw(screen);
    screen.show(f, FRAME);
    expect(crests()).toEqual(asked);
  });

  it("is right at once when the picture jumps to somewhere else", () => {
    const screen = new BigScreen();
    const f = facts();
    screen.show(f, FRAME);
    draw(screen);
    written = [];
    f.awayScore = 3;
    f.seconds = 70;
    screen.due();
    screen.show(f, FRAME);
    expect(has("3")).toBe(true);
    expect(has("1:10")).toBe(true);
  });

  it("is left alone while nobody can see it", () => {
    const screen = new BigScreen();
    const f = facts();
    screen.show(f, FRAME);
    written = [];
    for (f.seconds = 89; f.seconds > 80; f.seconds--) screen.show(f, 1);
    expect(written.length).toBe(0);
  });
});
