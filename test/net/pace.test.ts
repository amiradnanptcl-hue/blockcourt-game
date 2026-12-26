// An online match can only be shown so far past what is final. On a long or uneven line the picture
// would stand still again and again until the next word comes, and then jump. It must run evenly instead,
// as little behind the server's clock as that takes.
import { describe, expect, it } from "vitest";
import { Pace } from "../../src/net/pace";

const FRAME = 1000 / 60;
/** Steps in a frame, when all is well. */
const STEPS = 2;

/** Draws the picture for so many frames. `top` says how far it may go, by the step the clock is at. */
class Screen {
  readonly pace = new Pace();
  now = 5001;
  /** The server's clock, in steps, when this phone's says 5000. */
  from = 0;
  /** By frame: how far the picture moved on, in frames. */
  readonly moved: number[] = [];

  get clock(): number {
    return this.from + (this.now - 5000) * 0.12;
  }

  draw(frames: number, top: (clock: number) => number): void {
    for (let i = 0; i < frames; i++) {
      this.now += FRAME;
      const was = this.pace.at;
      const limit = top(this.clock);
      const at = this.pace.next(this.now, this.clock, limit);
      expect(at).toBeLessThan(limit);
      this.moved.push((at - was) / STEPS);
    }
  }

  /** Frames in which the picture was more than a tenth out of its stride, since the last time this was asked. */
  uneven(): number {
    return this.moved.splice(0).filter((m) => m < 0.9 || m > 1.1).length;
  }
}

/** Word comes every `every` steps, and lets the picture go on to `ahead` steps past the clock of that moment. */
const word =
  (every: number, ahead: number) =>
  (clock: number): number =>
    Math.floor(clock / every) * every + ahead;

describe("the pace of an online match", () => {
  it("is the server's clock while the line leaves room", () => {
    const s = new Screen();
    s.from = -100;
    s.draw(120, word(6, 14));
    expect(s.pace.at).toBeCloseTo(s.clock, 6);
    s.moved.shift();
    expect(s.uneven()).toBe(0);
  });

  it("is even on a line that does not, a little behind", () => {
    const s = new Screen();
    // The clock would be ahead of what may be shown for half of the time.
    s.draw(30, word(6, 3));
    s.uneven();
    s.draw(600, word(6, 3));
    expect(s.uneven()).toBe(0);
    expect(s.clock - s.pace.at).toBeGreaterThan(2);
    expect(s.clock - s.pace.at).toBeLessThan(5);
  });

  it("stands still no more than now and then on a line that is late by chance", () => {
    const s = new Screen();
    let roll = 7;
    const next = (): number => ((roll = (Math.imul(roll, 1103515245) + 12345) >>> 0) >>> 8) / 16777216;
    let top = 0;
    const late = (clock: number): number => {
      if (next() < 0.5) top = Math.max(top, clock + 5 - 6 * next());
      return top;
    };
    s.draw(60, late);
    s.uneven();
    s.draw(1200, late);
    // In twenty seconds.
    expect(s.uneven()).toBeLessThan(12);
  });

  it("comes back to the clock when the line gets better, too slowly to be seen", () => {
    const s = new Screen();
    s.draw(120, word(6, 0));
    expect(s.clock - s.pace.at).toBeGreaterThan(5);
    s.moved.length = 0;
    s.draw(900, word(6, 14));
    expect(s.pace.at).toBeCloseTo(s.clock, 6);
    expect(s.uneven()).toBe(0);
  });

  it("goes on from the present after a real break, and does not stay far behind for it", () => {
    const s = new Screen();
    s.draw(60, word(6, 14));
    const stop = word(6, 14)(s.clock);
    // Nothing for a second.
    s.draw(60, () => stop);
    expect(s.pace.at).toBeGreaterThan(stop - 0.1);
    s.draw(1, word(6, 14));
    expect(s.clock - s.pace.at).toBeLessThan(1);
  });

  it("does not jump when the server's clock turns out to be a moment off", () => {
    const s = new Screen();
    s.draw(60, word(6, 14));
    s.uneven();
    s.from += 2;
    s.draw(120, word(6, 14));
    expect(s.pace.at).toBeCloseTo(s.clock, 6);
    s.from -= 2;
    s.draw(120, word(6, 14));
    expect(s.pace.at).toBeCloseTo(s.clock, 6);
    expect(s.uneven()).toBe(0);
  });

  it("goes to where the clock is when that is somewhere else altogether", () => {
    const s = new Screen();
    s.draw(60, word(6, 14));
    s.from += 4000;
    s.draw(1, word(6, 14));
    expect(s.pace.at).toBeCloseTo(s.clock, 6);
  });
});
