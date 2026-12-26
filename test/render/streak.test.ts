// The streak behind a ball: what it covers, and which way it faces.
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { OURS } from "../../src/render/ink";
import { Streak, STREAKS } from "../../src/render/streak";

const eye = new Vector3(0, 2, 10);
const LOOK = STREAKS.perfect;

/** Something goes along x at `speed` for so many seconds of its own time, drawn every `dt`. */
function fly(streak: Streak, seconds: number, dt: number, speed = 9, from = 0): number {
  let x = from;
  for (let t = 0; t < seconds; t += dt) {
    x += speed * dt;
    streak.update(x, 3, 0, dt, eye);
  }
  return x;
}

/** The two edges of the strip at one of its points: 0 is the head. */
function edges(streak: Streak, i: number): [Vector3, Vector3] {
  const at = streak.mesh.geometry.getAttribute("position");
  return [new Vector3().fromBufferAttribute(at, i * 2), new Vector3().fromBufferAttribute(at, i * 2 + 1)];
}
const wide = (streak: Streak, i: number): number => {
  const [a, b] = edges(streak, i);
  return a.distanceTo(b) / streak.spill;
};
const middle = (streak: Streak, i: number): Vector3 => {
  const [a, b] = edges(streak, i);
  return a.add(b).multiplyScalar(0.5);
};

describe("the streak behind a ball", () => {
  it("is as long as the ball went in its time, however often it is drawn and however slowly it is shown", () => {
    for (const dt of [1 / 30, 1 / 60, 1 / 215]) {
      const streak = new Streak();
      streak.start(LOOK, OURS);
      const head = fly(streak, 1, dt);
      expect(middle(streak, 0).x).toBeCloseTo(head, 3);
      const long = head - middle(streak, streak.points - 1).x;
      expect(long, `${dt} s`).toBeGreaterThan(9 * LOOK.life * 0.93);
      expect(long, `${dt} s`).toBeLessThan(9 * LOOK.life * 1.03);
    }
  });

  it("is wider the further off it is, so that it can be seen from the back of the court", () => {
    const from = (z: number): number => {
      const streak = new Streak();
      streak.start(LOOK, OURS);
      for (let i = 0; i < 40; i++) streak.update(i * 0.1, 3, 0, 1 / 60, new Vector3(4, 3, z));
      return wide(streak, 0);
    };
    expect(from(4)).toBeCloseTo(LOOK.width, 2);
    // Not by much: beside the ball it would look like something else.
    expect(from(16)).toBeGreaterThan(1.3 * LOOK.width);
    expect(from(60)).toBeLessThan(1.7 * LOOK.width);
  });

  it("is widest just behind the ball and comes to nothing", () => {
    const streak = new Streak();
    streak.start(LOOK, OURS);
    fly(streak, 1, 1 / 60);
    for (let i = 1; i < streak.points; i++) expect(wide(streak, i)).toBeLessThanOrEqual(wide(streak, i - 1) + 1e-6);
    expect(wide(streak, streak.points - 1)).toBeLessThan(0.02 * LOOK.width);
  });

  it("is a whole flame from the start, and not the wide end of a long one", () => {
    const streak = new Streak();
    streak.start(LOOK, OURS);
    fly(streak, 5 / 60, 1 / 60);
    // Five places have been seen. The last of them is the tip, and it narrows all the way there.
    expect(wide(streak, 2)).toBeLessThan(0.8 * wide(streak, 0));
    expect(wide(streak, 3)).toBeLessThan(0.55 * wide(streak, 0));
  });

  it("is never wider than it is long", () => {
    const streak = new Streak();
    streak.start(LOOK, OURS);
    for (let i = 1; i < 12; i++) {
      fly(streak, 1 / 60, 1 / 60, 9, i * 0.15);
      const long = middle(streak, 0).x - middle(streak, streak.points - 1).x;
      expect(wide(streak, 0), `after ${i}`).toBeLessThanOrEqual(long + 1e-6);
    }
  });

  it("turns its flat side to the eye", () => {
    const streak = new Streak();
    streak.start(LOOK, OURS);
    fly(streak, 0.5, 1 / 60);
    for (const i of [0, 3, 8]) {
      const [a, b] = edges(streak, i);
      const across = b.sub(a).normalize();
      expect(Math.abs(across.x)).toBeLessThan(0.02);
      const look = middle(streak, i).sub(eye).normalize();
      expect(Math.abs(across.dot(look))).toBeLessThan(0.05);
    }
  });

  it("begins at the ball and not where the last one ended", () => {
    const streak = new Streak();
    streak.start(LOOK, OURS);
    fly(streak, 0.5, 1 / 60);
    streak.start(LOOK, OURS);
    fly(streak, 1 / 60, 1 / 60, 9, -10);
    for (let i = 0; i < streak.points; i++) expect(middle(streak, i).x).toBeLessThan(-9.5);
  });

  it("draws no line to a ball that is somewhere else all at once, as after a correction from the other phone", () => {
    const streak = new Streak();
    streak.start(LOOK, OURS);
    fly(streak, 0.4, 1 / 60);
    streak.update(-6, 3, 0, 1 / 60, eye);
    streak.update(-5.85, 3, 0, 1 / 60, eye);
    expect(streak.on).toBe(true);
    for (let i = 0; i < streak.points; i++) expect(middle(streak, i).x).toBeLessThan(-5.8);
    // The fastest ball there is, on a phone that has nearly stopped, is not that.
    const quick = new Streak();
    quick.start(LOOK, OURS);
    fly(quick, 0.6, 1 / 20, 16);
    expect(middle(quick, 0).x - middle(quick, quick.points - 1).x).toBeGreaterThan(5);
  });

  it("fades out once it is let go, and is then not drawn", () => {
    const streak = new Streak();
    streak.start(LOOK, OURS);
    fly(streak, 0.4, 1 / 60);
    expect(streak.mesh.visible).toBe(true);
    streak.stop();
    const was = middle(streak, 0).x;
    streak.update(50, 3, 0, 1 / 60, eye);
    // It stays where it was. Only the ball goes on.
    expect(middle(streak, 0).x).toBeCloseTo(was, 1);
    expect(streak.mesh.visible).toBe(true);
    for (let i = 0; i < 60; i++) streak.update(50, 3, 0, 1 / 60, eye);
    expect(streak.mesh.visible).toBe(false);
  });

  it("lasts only as long as it was given, when it was given a time", () => {
    const streak = new Streak();
    streak.start(STREAKS.cross, OURS);
    fly(streak, 0.1, 1 / 60);
    expect(streak.on).toBe(true);
    fly(streak, 1, 1 / 60);
    expect(streak.on).toBe(false);
    expect(streak.mesh.visible).toBe(false);
  });

  it("is cleared at once when the picture changes", () => {
    const streak = new Streak();
    streak.start(LOOK, OURS);
    fly(streak, 0.4, 1 / 60);
    streak.clear();
    expect(streak.on).toBe(false);
    expect(streak.mesh.visible).toBe(false);
  });

  it("does not twist when the ball turns back the way it came", () => {
    const streak = new Streak();
    streak.start(LOOK, OURS);
    // Down to the floor and straight up again.
    for (let i = 0; i < 24; i++) streak.update(0, 1 + 0.09 * Math.abs(12.5 - i), 0, 1 / 60, eye);
    const [a, b] = edges(streak, 0);
    const before = b.sub(a);
    for (let i = 1; i < streak.points; i++) {
      const [c, d] = edges(streak, i);
      const across = d.sub(c);
      if (across.length() < 1e-4) continue;
      expect(across.dot(before), `at ${i}`).toBeGreaterThan(0);
      before.copy(across);
    }
  });

  it("does not come apart when the ball hangs still", () => {
    const streak = new Streak();
    streak.start(LOOK, OURS);
    for (let i = 0; i < 30; i++) streak.update(1, 3, 0, 1 / 60, eye);
    const at = streak.mesh.geometry.getAttribute("position");
    for (let i = 0; i < at.count * 3; i++) expect(Number.isFinite(at.array[i])).toBe(true);
  });
});
