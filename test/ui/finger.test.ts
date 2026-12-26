import { describe, expect, it } from "vitest";
import { Curtain } from "../../src/ui/curtain";
import { Finger } from "../../src/ui/finger";

const FRAME = 1 / 60;
const AT = { x: 300, y: 600 };

function go(f: Finger, seconds: number, at: { x: number; y: number } | null = AT, press = false): void {
  for (let t = 0; t < seconds - 1e-6; t += FRAME) f.update(FRAME, at, press);
}

describe("the hand that points", () => {
  it("reaches in from its own side, from below, and is there in half a second", () => {
    for (const side of [1, -1] as const) {
      const f = new Finger(side);
      f.update(FRAME, AT, false);
      expect((f.x - AT.x) * side).toBeGreaterThan(30);
      expect(f.y).toBeGreaterThan(AT.y + 40);
      expect(f.seen).toBeLessThan(0.3);
      go(f, 0.5);
      expect(Math.abs(f.x - AT.x)).toBeLessThan(3);
      expect(Math.abs(f.y - AT.y)).toBeLessThan(3);
      expect(f.seen).toBe(1);
    }
  });

  it("goes when there is nothing to point at, from where it was", () => {
    const f = new Finger(1);
    go(f, 1);
    const { x, y } = f;
    f.update(FRAME, null, false);
    expect(f.seen).toBeGreaterThan(0.5);
    go(f, 0.4, null);
    expect(f.seen).toBe(0);
    expect([f.x, f.y]).toEqual([x, y]);
  });

  it("glides from one thing to the next and does not jump", () => {
    const f = new Finger(1);
    go(f, 1);
    f.update(FRAME, { x: 100, y: 300 }, false);
    expect(f.x).toBeGreaterThan(230);
    let furthest = f.x;
    for (let i = 0; i < 60; i++) {
      f.update(FRAME, { x: 100, y: 300 }, false);
      expect(f.x).toBeLessThanOrEqual(furthest);
      furthest = f.x;
    }
    expect(f.x - 100).toBeLessThan(1);
    expect(f.x).toBeGreaterThanOrEqual(100);
  });

  it("stays on what it is dragging", () => {
    const f = new Finger(-1);
    go(f, 1, AT, true);
    for (let i = 1; i <= 12; i++) {
      const at = { x: AT.x + (52 * i) / 12, y: AT.y };
      f.update(FRAME, at, true);
      expect(at.x - f.x).toBeLessThan(12);
    }
  });

  it("presses at once, holds, and lets go", () => {
    const f = new Finger(1);
    go(f, 1);
    expect(f.lift).toBeGreaterThan(0.5);
    go(f, 0.12, AT, true);
    expect(f.lift).toBeLessThan(0.1);
    go(f, 2, AT, true);
    expect(f.lift).toBeLessThan(0.01);
    expect(f.touches).toBe(1);
    go(f, 0.25, AT, false);
    expect(f.lift).toBeGreaterThan(0.5);
    expect(f.touches).toBe(1);
  });

  it("taps by itself: down, and up again", () => {
    const f = new Finger(1);
    go(f, 1);
    f.tap();
    let lowest = 1;
    for (let i = 0; i < 8; i++) {
      f.update(FRAME, AT, false);
      lowest = Math.min(lowest, f.lift);
    }
    expect(lowest).toBeLessThan(0.15);
    expect(f.touches).toBe(1);
    go(f, 0.35);
    expect(f.lift).toBeGreaterThan(0.5);
  });

  it("flicks to one side while it is down, and comes back in the air", () => {
    for (const way of [1, -1]) {
      const f = new Finger(1);
      go(f, 1);
      f.flick(way);
      let far = 0;
      let down = 1;
      for (let i = 0; i < 12; i++) {
        f.update(FRAME, AT, false);
        far = Math.max(far, f.slide * way);
        if (f.slide * way > 20) down = Math.min(down, f.lift);
      }
      expect(far).toBeGreaterThan(55);
      expect(down).toBeLessThan(0.3);
      expect(f.touches).toBe(1);
      go(f, 0.7);
      expect(Math.abs(f.slide)).toBeLessThan(1);
    }
  });

  it("flicks up and down the glass as well, and slides without coming off it", () => {
    for (const way of [1, -1]) {
      const f = new Finger(1);
      go(f, 1);
      f.flick(0, way);
      let far = 0;
      for (let i = 0; i < 12; i++) {
        f.update(FRAME, AT, false);
        far = Math.max(far, f.drop * way);
        expect(f.slide).toBe(0);
      }
      expect(far).toBeGreaterThan(55);
      go(f, 0.7);
      expect(Math.abs(f.drop)).toBeLessThan(1);
      // Down on the button already: it goes to one side and comes back, and is never off the glass.
      go(f, 0.5, AT, true);
      const { touches } = f;
      f.flick(way);
      far = 0;
      for (let i = 0; i < 40; i++) {
        f.update(FRAME, AT, true);
        far = Math.max(far, f.slide * way);
        expect(f.lift).toBeLessThan(0.1);
      }
      expect(far).toBeGreaterThan(55);
      expect(f.touches).toBe(touches);
    }
  });

  it("moves a little while it waits, so that the eye finds it, but not for somebody who has asked for less motion", () => {
    const spread = (calm: boolean): number => {
      const f = new Finger(1, calm);
      go(f, 1);
      let low = 9;
      let high = -9;
      for (let i = 0; i < 90; i++) {
        f.update(FRAME, AT, false);
        low = Math.min(low, f.lift);
        high = Math.max(high, f.lift);
      }
      return high - low;
    };
    expect(spread(false)).toBeGreaterThan(0.3);
    expect(spread(true)).toBe(0);
    // And it is simply there, where it belongs.
    const calm = new Finger(1, true);
    calm.update(FRAME, AT, false);
    expect([calm.x, calm.y]).toEqual([AT.x, AT.y]);
  });

  it("comes to no harm from a frame that takes for ever, or no time at all", () => {
    const f = new Finger(1);
    f.update(0, AT, false);
    f.update(3, AT, true);
    f.flick(1);
    f.update(3, AT, false);
    f.update(3, AT, false);
    expect(f.x).toBeCloseTo(AT.x, 3);
    expect(f.slide).toBeCloseTo(0, 3);
    expect(f.seen).toBe(1);
  });
});

describe("the band that covers a change of scene", () => {
  it("closes, changes the scene once while everything is covered, stands, and opens", () => {
    const c = new Curtain();
    expect(c.busy).toBe(false);
    expect(c.update(FRAME)).toBe(false);
    c.close(0.5);
    let cuts = 0;
    let at = -1;
    let t = 0;
    let last = 0;
    while (c.busy) {
      if (c.update(FRAME)) {
        cuts++;
        at = c.value;
      }
      // It only ever goes one way.
      if (c.busy) expect(c.value).toBeGreaterThanOrEqual(last);
      last = c.value;
      t += FRAME;
      expect(t).toBeLessThan(3);
    }
    expect(cuts).toBe(1);
    expect(at).toBe(1);
    expect(c.value).toBe(0);
    expect(t).toBeGreaterThan(0.9);
    expect(t).toBeLessThan(1.4);
  });

  it("is brisk when it has nothing to say", () => {
    const time = (stand: number): number => {
      const c = new Curtain();
      c.close(stand);
      let t = 0;
      while (c.busy) {
        c.update(FRAME);
        t += FRAME;
      }
      return t;
    };
    expect(time(0)).toBeLessThan(0.75);
    expect(time(0.5) - time(0)).toBeCloseTo(0.5, 1);
  });

  it("changes the scene at once, with no band, for somebody who has asked for less motion", () => {
    const c = new Curtain(true);
    c.close(0.5);
    expect(c.update(FRAME)).toBe(true);
    expect(c.value).toBe(0);
    expect(c.busy).toBe(false);
    expect(c.update(FRAME)).toBe(false);
  });

  it("is dropped at once when something else takes the screen", () => {
    const c = new Curtain();
    c.close(0.5);
    for (let i = 0; i < 30; i++) c.update(FRAME);
    c.drop();
    expect([c.value, c.busy]).toEqual([0, false]);
    expect(c.update(FRAME)).toBe(false);
  });

  it("stands still for one frame at least, however long that frame was", () => {
    const c = new Curtain();
    c.close(0);
    expect(c.update(5)).toBe(true);
    expect(c.value).toBe(1);
  });
});
