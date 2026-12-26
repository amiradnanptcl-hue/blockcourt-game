// Feet that stand still while they are down: which one stands, which one steps, and how far from where the clips have it.
import { describe, expect, it } from "vitest";
import { Footing } from "../../src/render/footing";

const FRAME = 1 / 60;
interface Place {
  x: number;
  y: number;
  z: number;
}
interface Seen {
  /** How fast each foot goes over the floor as it is drawn, in m/s, and how high it is lifted. */
  pace: [number, number];
  lift: [number, number];
  /** How far each is from where the clips have it. */
  off: [number, number];
}

/** Plays `pictures` of a body whose clips put the feet at these places, and says what is drawn. */
function play(f: Footing, pictures: number, speed: (t: number) => number, left: (t: number, x: number) => Place, right: (t: number, x: number) => Place, air: (t: number) => boolean = () => false, dt = FRAME): Seen[] {
  const seen: Seen[] = [];
  let x = 0;
  let was: [number, number, number, number] | null = null;
  for (let i = 0; i < pictures; i++) {
    const t = i * dt;
    const v = speed(t);
    x += v * dt;
    const l = left(t, x);
    const r = right(t, x);
    f.update(l.x, l.y, l.z, r.x, r.y, r.z, v, 0, air(t), dt);
    const now: [number, number, number, number] = [l.x + f.l.ox, l.z + f.l.oz, r.x + f.r.ox, r.z + f.r.oz];
    const p = was ?? now;
    seen.push({
      pace: [Math.hypot(now[0] - p[0], now[1] - p[1]) / dt, Math.hypot(now[2] - p[2], now[3] - p[3]) / dt],
      lift: [f.l.lift, f.r.lift],
      off: [Math.hypot(f.l.ox, f.l.oz), Math.hypot(f.r.ox, f.r.oz)],
    });
    was = now;
  }
  return seen;
}
/** A pose that does not move, carried along: what skating is. */
const stiff = (side: number) => (_t: number, x: number): Place => ({ x, y: 0, z: 0.16 * side });
const steadier = (s: Seen): number => Math.min(...s.pace);

describe("feet on a floor", () => {
  it.each([0.6, 1, 1.8])("take steps under a body that glides at %f m/s: one of them always stands still", (v) => {
    const seen = play(new Footing(), 240, () => v, stiff(1), stiff(-1)).slice(1);
    for (const [i, s] of seen.entries()) expect(steadier(s), `picture ${i}`).toBeLessThan(0.02);
    // Both take their turn.
    for (const side of [0, 1] as const) expect(seen.filter((s) => s.pace[side] > 0.5).length, `foot ${side}`).toBeGreaterThan(20);
  });

  it("come off the floor to do it", () => {
    const seen = play(new Footing(), 240, () => 1.4, stiff(1), stiff(-1));
    for (const side of [0, 1] as const) {
      const moving = seen.filter((s) => s.pace[side] > 0.6);
      expect(moving.filter((s) => s.lift[side] > 0.008).length / moving.length, `foot ${side}`).toBeGreaterThan(0.75);
      expect(Math.max(...seen.map((s) => s.lift[side]))).toBeLessThan(0.08);
      // One that stands is down.
      expect(seen.filter((s) => s.pace[side] < 0.001 && s.lift[side] > 0.03).length).toBeLessThan(seen.length * 0.1);
    }
  });

  it("are left alone where the clips have them right already, as at a steady walk", () => {
    // Each foot stands for half a second and swings for half of one, over the floor, to where it stands next.
    const v = 1.2;
    const walk = (side: number, phase: number) => (t: number): Place => {
      const u = t + phase;
      const n = Math.floor(u);
      const swing = Math.max(0, (u - n - 0.5) / 0.5);
      return { x: v * (n - phase + 0.25 + swing * swing * (3 - 2 * swing)), y: 0.09 * Math.sin(Math.PI * swing), z: 0.12 * side };
    };
    const seen = play(new Footing(), 300, () => v, walk(1, 0), walk(-1, 0.5));
    for (const [i, s] of seen.entries()) {
      expect(Math.max(...s.off), `picture ${i}`).toBeLessThan(0.12);
      // Half of the time each: from a moment after it has come down to when it is picked up again.
      const u = (i * FRAME) % 1;
      if (i > 60 && u > 0.05 && u < 0.5) expect(s.off[0], `left, picture ${i}`).toBeLessThan(0.04);
      if (i > 60 && u > 0.55) expect(s.off[1], `right, picture ${i}`).toBeLessThan(0.04);
    }
  });

  it("do not both leave the floor at a slow pace, whatever the clips do: one is held down on it", () => {
    // Both hover, as in a mix of two clips that are out of step.
    const hover = (side: number) => (t: number, x: number): Place => ({ x: x + 0.05 * Math.sin(t * 9 + side), y: 0.05 + 0.03 * Math.sin(t * 7 + side), z: 0.16 * side });
    const f = new Footing();
    let x = 0;
    let held = 0;
    for (let i = 0; i < 240; i++) {
      x += 1.1 * FRAME;
      const [l, r] = [hover(1)(i * FRAME, x), hover(-1)(i * FRAME, x)];
      f.update(l.x, l.y, l.z, r.x, r.y, r.z, 1.1, 0, false, FRAME);
      if (i > 20) held += Math.min(l.y + f.l.lift, r.y + f.r.lift) < 0.035 ? 1 : 0;
    }
    expect(held / 219).toBeGreaterThan(0.9);
  });

  it("are not nailed down in the middle of a swing, nor pulled down from a leap", () => {
    // The toes of a runner pass close over the floor at their fastest.
    const v = 4;
    const swing = (phase: number) => (t: number, x: number): Place => {
      const u = 2 * Math.PI * (t / 0.7 + phase);
      return { x: x + 0.55 * Math.sin(u), y: 0.02 + 0.2 * Math.max(0, -Math.sin(u + 0.4)), z: 0 };
    };
    const f = new Footing();
    let x = 0;
    let was: [number, number] = [0, 0];
    for (let i = 0; i < 240; i++) {
      x += v * FRAME;
      const [l, r] = [swing(0)(i * FRAME, x), swing(0.5)(i * FRAME, x)];
      f.update(l.x, l.y, l.z, r.x, r.y, r.z, v, 0, false, FRAME);
      // How much the place it is drawn at differs from the clip's never leaps.
      if (i > 3) expect(Math.abs(f.l.ox - was[0]) * 60, `left, picture ${i}`).toBeLessThan(v + 3);
      if (i > 3) expect(Math.abs(f.r.ox - was[1]) * 60, `right, picture ${i}`).toBeLessThan(v + 3);
      was = [f.l.ox, f.r.ox];
    }
    const g = new Footing();
    for (let i = 0; i < 40; i++) {
      g.update(0, 0.6, 0.1, 0, 0.7, -0.1, 0.3, 0, false, FRAME);
      expect(Math.min(g.l.lift, g.r.lift)).toBeGreaterThan(-0.01);
    }
  });

  it("do not move under somebody who stands and sways", () => {
    const sway = (side: number) => (t: number): Place => ({ x: 0.012 * Math.sin(t * 2), y: 0, z: 0.16 * side + 0.01 * Math.cos(t * 1.7) });
    const seen = play(new Footing(), 300, () => 0, sway(1), sway(-1)).slice(1);
    for (const s of seen) expect(Math.max(...s.pace)).toBeLessThan(1e-6);
  });

  it("come back under somebody who has stopped", () => {
    const seen = play(new Footing(), 200, (t) => (t < 1.5 ? 1.6 : 0), stiff(1), stiff(-1));
    expect(Math.max(...(seen.at(-1) as Seen).off)).toBeLessThan(0.07);
    for (const s of seen.slice(-20)) expect(Math.max(...s.pace)).toBeLessThan(1e-6);
  });

  it("are both free in the air, and come down where the clips have them", () => {
    const f = new Footing();
    play(f, 50, () => 1.4, stiff(1), stiff(-1));
    const seen = play(f, 40, () => 1.4, stiff(1), stiff(-1), () => true);
    expect(Math.max(...(seen.at(-1) as Seen).off)).toBeLessThan(0.005);
    expect(Math.max(...(seen.at(-1) as Seen).lift)).toBeLessThan(0.002);
  });

  it("are never left further behind than a leg goes, however fast the body is taken away", () => {
    for (const v of [3, 5, 8]) {
      const seen = play(new Footing(), 200, () => v, stiff(1), stiff(-1));
      for (const s of seen) expect(Math.max(...s.off), `${v} m/s`).toBeLessThan(0.36);
    }
  });

  it("go with a body that is put somewhere else, and start afresh when told to", () => {
    const f = new Footing();
    play(f, 60, () => 0, stiff(1), stiff(-1));
    f.update(30, 0, 0.16, 30, 0, -0.16, 0, 0, false, FRAME);
    expect(Math.hypot(f.l.ox, f.l.oz) + Math.hypot(f.r.ox, f.r.oz)).toBe(0);
    play(f, 25, () => 1.5, stiff(1), stiff(-1));
    f.reset();
    f.update(4, 0, 0.16, 4, 0, -0.16, 1, 0, false, FRAME);
    expect([f.l.ox, f.l.oz, f.l.lift, f.r.ox, f.r.oz, f.r.lift]).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("do the same on a phone that draws a third as often", () => {
    for (const dt of [1 / 120, 1 / 20]) {
      const seen = play(new Footing(), Math.round(4 / dt), () => 1.2, stiff(1), stiff(-1), () => false, dt).slice(1);
      expect(seen.filter((s) => steadier(s) < 0.02).length / seen.length, `${dt}`).toBeGreaterThan(0.97);
    }
  });
});
