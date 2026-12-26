// The first lesson, on the glass of a phone. What there is to do is called over the stick, at the lower left, and
// the picture goes with the player: whoever runs on past one light slides the next one about under it.
import { readFileSync } from "node:fs";
import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { MatchCamera } from "../../src/render/matchCamera";
import { packCommand } from "../../src/sim/match/command";
import type { Tour } from "../../src/tour/tour";
import { begin, FRAME, run, stickOf, type Thumbs } from "./watch";

const page = readFileSync(new URL("../../src/ui/tour.css", import.meta.url), "utf8");
const word = /\.does\[data-at="stick"\] b \{([^}]*)\}/.exec(page)?.[1] ?? "";
const said = (what: RegExp): number => Number(what.exec(word)?.[1] ?? Number.NaN);
/** The middle of the stick, in shares of the glass, and in points how far round it reaches. */
const STICK = { x: said(/left: ([\d.]+)%/) / 100, y: said(/top: ([\d.]+)%/) / 100, round: 62 };
/** The word stands this far over the middle of the stick, and is this high. "Drag" is as wide as that. */
const OVER = said(/calc\(-100% - (\d+)px\)/);
const HIGH = said(/font-size: (\d+)px/) + 15;
const WIDE = 108;
/** More than half of the ring on the floor is to be seen: so many points from its middle. And enough room beside somebody. */
const SEEN = 28;
const BESIDE = 12;
/** Half as wide as somebody is on the glass, and how tall they are on the court. */
const HALF = 15;
const TALL = 1.95;
/** From the middle of somebody with their name over their head to the middle of a light beyond them: half of it is to be seen past the name. */
const APART = 22;

/** Runs to where the light is, and to the next one only so many seconds after it has gone there. */
class Late implements Thumbs {
  readonly down = false;
  readonly leaning = true;
  private right = 0;
  private up = 0;
  private since = 0;

  constructor(
    private readonly tour: Tour,
    private readonly seconds: number,
  ) {}

  look(): void {
    const { tour } = this;
    if (tour.reached > 0) this.since += FRAME;
    if (tour.reached > 0 && this.since <= this.seconds) return;
    this.right = tour.lean.right;
    this.up = tour.lean.up;
  }

  command(): number {
    return packCommand(...stickOf(this.right, this.up, this.tour.match.state), false, 0, 0);
  }
}

describe("the first run", () => {
  it("keeps the player and the lights clear of the thumb and of the word over it, however late somebody turns", () => {
    expect([STICK.x, STICK.y, OVER, HIGH].every((n) => n > 0)).toBe(true);
    const at = { x: 0, z: 0 };
    const p = new Vector3();
    /** How far something on the glass is from the stick and the word: a point, or something this wide and this high over it. */
    const room = (right: number, down: number, half = 0, tall = 0): number => {
      const aside = Math.max(0, Math.abs(right) - half);
      const near = Math.min(Math.max(0, down - tall), down);
      return Math.min(Math.hypot(aside, near) - STICK.round, Math.hypot(Math.max(0, aside - WIDE / 2), Math.max(0, -OVER - HIGH - down, down - tall + OVER)));
    };
    for (const [wide, high] of [
      [390, 844],
      [360, 640],
      [430, 932],
    ] as const)
      for (const seconds of [0, 0.25, 0.5, 1, 1.5]) {
        const tour = begin("move");
        const from = tour.match.state.tick;
        const lens = new PerspectiveCamera(58, wide / high, 0.1, 200);
        const camera = new MatchCamera(lens, 0, false);
        camera.resize(wide / high);
        run(
          tour,
          () => {
            camera.update(tour.match.state, 1, FRAME);
            lens.updateMatrixWorld();
            const place = (what: string, x: number, z: number, tall: number, least: number): number => {
              const head = ((1 - p.set(x, tall, z).project(lens).y) / 2) * high;
              p.set(x, 0, z).project(lens);
              const across = ((p.x + 1) / 2) * wide;
              const down = ((1 - p.y) / 2) * high;
              const clear = Math.min(room(across - STICK.x * wide, down - STICK.y * high, tall > 0 ? HALF : 0, down - head), across, wide - across, down, high - down);
              expect(clear, `${what} at ${across.toFixed()}, ${down.toFixed()} of ${wide} x ${high}, for somebody ${seconds} s late`).toBeGreaterThan(least);
              return across;
            };
            const me = tour.match.state.players[0];
            const stands = me ? place("the player", me.x, me.z, TALL, BESIDE) : 0;
            const shines = tour.light(at) ? place(`light ${tour.reached + 1}`, at.x, at.z, 0, SEEN) : 0;
            // The first thing anybody sees of the game is where to go.
            if (tour.match.state.tick === from) expect(Math.abs(shines - stands), "the first light is behind the player").toBeGreaterThan(APART);
            return tour.reached < 2;
          },
          new Late(tour, seconds),
        );
      }
  });

  it("is as short with four keys, which only ever go one of eight ways", () => {
    const tour = begin("move");
    const EIGHTH = Math.PI / 4;
    let t = 0;
    let turn = Number.NaN;
    const n = run(tour, () => tour.reached < 2, {
      down: false,
      leaning: true,
      look: () => {
        // They look again a few times a second, and press what is nearest.
        t += FRAME;
        if (!Number.isNaN(turn) && t < 0.25) return;
        t = 0;
        turn = Math.round(Math.atan2(tour.lean.right, tour.lean.up) / EIGHTH) * EIGHTH;
      },
      command: () => packCommand(...stickOf(Math.sin(turn), Math.cos(turn), tour.match.state), false, 0, 0),
    });
    expect(n.seconds).toBeLessThan(3);
  });
});
