// The ring on its spring: it shakes when the ball hits it, and gives under a player hanging on it.
import { describe, expect, it } from "vitest";
import { RingSpring } from "../../src/render/ringSpring";

/** Runs it for so many seconds and says how far down and how far up it went. */
function run(ring: RingSpring, seconds: number, fps = 60): { down: number; up: number } {
  let down = 0;
  let up = 0;
  for (let n = 0; n < Math.round(seconds * fps); n++) {
    ring.update(1 / fps);
    down = Math.max(down, ring.angle);
    up = Math.min(up, ring.angle);
  }
  return { down, up };
}

describe("the ring on its spring", () => {
  it("does nothing until something touches it", () => {
    const ring = new RingSpring();
    expect(run(ring, 1)).toEqual({ down: 0, up: 0 });
  });

  it("shakes when the ball hits it, harder for a harder hit, and is still again within a second", () => {
    const soft = new RingSpring();
    soft.hit(1);
    const hard = new RingSpring();
    hard.hit(4);
    const a = run(soft, 0.2);
    const b = run(hard, 0.2);
    expect(b.down).toBeGreaterThan(a.down * 2);
    expect(b.down).toBeLessThan(0.06);
    expect(b.up).toBeLessThan(-0.01);
    run(hard, 0.8);
    expect(Math.abs(hard.angle)).toBeLessThan(0.0006);
  });

  it("bends down under a player who hangs on it and springs back up past level when they let go", () => {
    const ring = new RingSpring();
    ring.hang(1 / 6);
    const held = run(ring, 1 / 6);
    expect(held.down).toBeGreaterThan(0.09);
    expect(held.down).toBeLessThan(0.16);
    // It goes down once and stays down. It does not shake while there is a hand on it.
    expect(ring.angle).toBeGreaterThan(held.down * 0.95);
    const free = run(ring, 0.2);
    expect(free.up).toBeLessThan(-0.04);
    run(ring, 1.2);
    expect(Math.abs(ring.angle)).toBeLessThan(0.0006);
  });

  it("does the same at any frame rate", () => {
    const deep = [30, 60, 120].map((fps) => {
      const ring = new RingSpring();
      ring.hang(1 / 6);
      return run(ring, 1 / 6, fps).down;
    });
    expect(Math.max(...deep) - Math.min(...deep)).toBeLessThan(0.012);
  });
});
