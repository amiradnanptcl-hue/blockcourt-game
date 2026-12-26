import { describe, expect, it } from "vitest";
import {
  AUTO_RELEASE_TICK,
  aimError,
  Grade,
  gradeRelease,
  heldBall,
  goodTicks,
  IDEAL_TICK,
  jumpHeight,
  longShot,
  strayFrom,
  TAKEOFF_TICK,
  tooFar,
  windowScale,
} from "../src/sim/shot";

const MS = 1000 / 120;

describe("the jump", () => {
  it("peaks exactly at the ideal release", () => {
    const top = jumpHeight(IDEAL_TICK);
    expect(top).toBeGreaterThan(0.35);
    expect(jumpHeight(IDEAL_TICK - 1)).toBeLessThan(top);
    expect(jumpHeight(IDEAL_TICK + 1)).toBeLessThan(top);
  });

  it("stays on the ground before take-off and after landing", () => {
    expect(jumpHeight(TAKEOFF_TICK)).toBe(0);
    expect(jumpHeight(0)).toBe(0);
    expect(jumpHeight(400)).toBe(0);
  });

  it("lets go by itself before landing", () => {
    expect(AUTO_RELEASE_TICK).toBeGreaterThan(IDEAL_TICK);
    expect(jumpHeight(AUTO_RELEASE_TICK)).toBeGreaterThan(0);
  });

  it("moves the held ball smoothly, with no jumps", () => {
    const a = { f: 0, y: 0 };
    const b = { f: 0, y: 0 };
    for (let t = 0; t < 130; t++) {
      heldBall(t, a);
      heldBall(t + 1, b);
      expect(Math.hypot(a.f - b.f, a.y - b.y)).toBeLessThan(0.07);
    }
  });
});

describe("grading a release", () => {
  it("uses the windows in the plan at the standard distance", () => {
    expect(gradeRelease(0, 1)).toBe(Grade.Perfect);
    expect(gradeRelease(4, 1)).toBe(Grade.Perfect); // 33 ms
    expect(gradeRelease(-5, 1)).toBe(Grade.Good); // 42 ms
    expect(gradeRelease(10, 1)).toBe(Grade.Good); // 83 ms
    expect(gradeRelease(-11, 1)).toBe(Grade.Early); // 92 ms
    expect(gradeRelease(11, 1)).toBe(Grade.Late);
  });

  it("is tighter from further out, and slightly kinder on a hot streak", () => {
    expect(windowScale(7, 0)).toBeLessThan(windowScale(4.3, 0));
    expect(windowScale(7, 3)).toBeGreaterThan(windowScale(7, 0));
    expect(windowScale(7, 3) / windowScale(7, 0)).toBeLessThan(1.2);
    expect(windowScale(7, 30)).toBe(windowScale(7, 3));
  });
});

describe("a shot from far out", () => {
  /** Where five a side stands for a three, and where halfway is, from the ring. */
  const SET = 7.6;
  const HALFWAY = 10.425;

  it("is judged as it always was from anywhere a three is usually taken", () => {
    for (let d = 0.5; d <= SET + 0.2; d += 0.1) {
      const was = 1.1 + (0.88 - 1.1) * Math.min(1, Math.max(0, (d - 4.3) / 2.7));
      expect(windowScale(d, 0)).toBeCloseTo(was, 12);
      expect(strayFrom(d)).toBe(1);
      expect(longShot(d)).toBe(false);
    }
  });

  it("has less and less room for error with every step back from there", () => {
    let room = windowScale(SET + 0.2, 0);
    let stray = 1;
    for (let d = SET + 0.4; d < HALFWAY; d += 0.2) {
      expect(windowScale(d, 0)).toBeLessThan(room);
      expect(strayFrom(d)).toBeGreaterThan(stray);
      room = windowScale(d, 0);
      stray = strayFrom(d);
    }
    // A metre and a half further back than usual, less than half of the room is left.
    expect(windowScale(9.1, 0)).toBeLessThan(windowScale(SET, 0) / 2);
  });

  it("comes down to one right moment by halfway, hot streak or not", () => {
    expect(goodTicks(windowScale(HALFWAY, 0))).toBeLessThan(1);
    expect(goodTicks(windowScale(HALFWAY, 9))).toBeLessThan(1);
    expect(longShot(HALFWAY)).toBe(true);
  });

  it("is out of anybody's reach from well inside the other half", () => {
    expect(tooFar(HALFWAY)).toBe(false);
    expect(tooFar(HALFWAY + 0.6)).toBe(true);
    expect(tooFar(22)).toBe(true);
  });
});

describe("what a timing error does to the shot", () => {
  const out = { along: 0, across: 0 };

  it("a perfect release has no error at all", () => {
    aimError(3, 1, out);
    expect(out).toEqual({ along: 0, across: 0 });
  });

  it("early falls short, late goes long", () => {
    aimError(-14, 1, out);
    expect(out.along).toBeLessThan(0);
    aimError(14, 1, out);
    expect(out.along).toBeGreaterThan(0);
  });

  it("grows with every extra tick of error", () => {
    let last = 0;
    for (let e = 5; e * MS < 230; e++) {
      aimError(e, 1, out);
      expect(out.along).toBeGreaterThan(last);
      last = out.along;
    }
  });
});
