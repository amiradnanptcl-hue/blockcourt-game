// The name of the game coming together as the game opens: its own explosion, run backwards.
import { describe, expect, it } from "vitest";
import { CUES, GONE, type Page, Rewind, SPARKS, solid, TOPPED, WHOLE } from "../../src/render/nameBurst";
import { BODIES, NAME_PLAN, type Outline, PLATES } from "../../src/render/nameParts";

/** A phone of 390 by 844 with the name where the home screen has it, and a wide window. */
const PHONE: Page = { left: -23.7, right: 489.7, foot: -875, head: 237 };
const WIDE: Page = { left: -420, right: 1260, foot: -780, head: 166 };
const PARTS = BODIES.length + PLATES.length;

/** How much of the letters a part covers. */
function area([, at]: Outline): number {
  let twice = 0;
  for (let i = 0; i < at.length; i += 2) {
    const j = (i + 2) % at.length;
    twice += at[i]! * at[j + 1]! - at[j]! * at[i + 1]!;
  }
  return twice / 200;
}

/** How far a part is from its place, in units. */
function off(run: Rewind, i: number): number {
  return Math.hypot(run.poses[i * 16]!, run.poses[i * 16 + 1]!, run.poses[i * 16 + 2]!);
}

/** The mean of that over some of the parts. */
function spread(run: Rewind, time: number, first: number, count: number): number {
  run.at(time);
  let sum = 0;
  for (let i = first; i < first + count; i++) sum += off(run, i);
  return sum / count;
}

/** When the first of some parts is in its place. */
function firstIn(run: Rewind, first: number, count: number): number {
  for (let time = 0; time <= WHOLE; time += 0.005) {
    run.at(time);
    for (let i = first; i < first + count; i++) if (off(run, i) === 0) return time;
  }
  return Infinity;
}

describe("the parts of the name", () => {
  it("cover its letters twice: once with the bodies, and once with the plates on the front of them", () => {
    const [bodies, plates] = [BODIES, PLATES].map((all) => all.reduce((sum, one) => sum + area(one), 0)) as [number, number];
    expect(bodies).toBeGreaterThan(40_000);
    expect(Math.abs(plates / bodies - 1)).toBeLessThan(0.02);
  });

  it("say of every side whether it is a cut, and lie within the picture of the name", () => {
    for (const [cuts, at] of [...BODIES, ...PLATES]) {
      expect(cuts).toHaveLength(at.length / 2);
      expect(cuts).toContain("1");
      for (let i = 0; i < at.length; i += 2) {
        expect(at[i]! / 10).toBeGreaterThan(NAME_PLAN.left);
        expect(at[i]! / 10).toBeLessThan(NAME_PLAN.right);
        expect(at[i + 1]! / 10).toBeGreaterThan(NAME_PLAN.foot);
        expect(at[i + 1]! / 10).toBeLessThan(NAME_PLAN.head);
      }
    }
  });

  it("are one small drawing", () => {
    const shape = solid();
    expect(shape.index!.count / 3).toBeLessThan(9000);
    expect(shape.index!.count / 3).toBeGreaterThan(2000);
    expect(Math.max(...shape.index!.array)).toBeLessThan(shape.attributes["position"]!.count);
  });
});

for (const [name, page] of [
  ["a phone", PHONE],
  ["a wide window", WIDE],
] as const) {
  describe(`the name coming together on ${name}`, () => {
    const run = new Rewind(page);

    it("hangs in the air to begin with: every part well away from its place, and in front of whoever looks", () => {
      run.at(0);
      for (let i = 0; i < PARTS; i++) {
        expect(off(run, i)).toBeGreaterThan(60);
        expect(run.seen(i).near).toBeGreaterThan(0.25);
      }
    });

    it("hangs all over the page, and nearly all of it is on the page", () => {
      run.at(0);
      const spots = Array.from({ length: PARTS }, (_, i) => ({ ...run.seen(i) }));
      const there = spots.filter(({ x, y }) => x > page.left && x < page.right && y > page.foot && y < page.head);
      expect(there.length / PARTS).toBeGreaterThan(0.85);
      // As many on the left as on the right, and some of them below the name.
      const middle = NAME_PLAN.wide / 2;
      const left = spots.filter(({ x }) => x < middle).length / PARTS;
      expect(left).toBeGreaterThan(0.38);
      expect(left).toBeLessThan(0.62);
      expect(spots.filter(({ y }) => y < NAME_PLAN.foot).length / PARTS).toBeGreaterThan(0.2);
    });

    it("runs backwards: slowly at first, and faster and faster until the parts are in place", () => {
      for (const [first, count] of [
        [0, BODIES.length],
        [BODIES.length, PLATES.length],
      ] as const) {
        const until = firstIn(run, first, count);
        const all = [0, 0.25, 0.5, 0.75, 1].map((share) => spread(run, share * until, first, count));
        const steps = all.slice(1).map((next, i) => all[i]! - next);
        expect(steps[0]! / all[0]!).toBeLessThan(0.08);
        for (let i = 1; i < steps.length; i++) expect(steps[i]!).toBeGreaterThan(steps[i - 1]!);
        expect(steps[3]!).toBeGreaterThan(4 * steps[0]!);
      }
    });

    it("has the bodies in place before the plates that go on them", () => {
      let last = 0;
      while (last < WHOLE) {
        run.at(last);
        if (Array.from(BODIES, (_, i) => off(run, i)).every((far) => far === 0)) break;
        last += 0.01;
      }
      expect(last).toBeLessThan(0.86 * WHOLE);
      const away = PLATES.filter((_, i) => off(run, BODIES.length + i) > 5).length;
      expect(away / PLATES.length).toBeGreaterThan(0.9);
    });

    it("ends with every part exactly in its place, straight, painted as in the picture, and with no spark left", () => {
      run.at(WHOLE);
      expect(run.depth).toBe(0);
      for (let i = 0; i < PARTS; i++) {
        expect(off(run, i)).toBe(0);
        expect([...run.poses.subarray(i * 16 + 4, i * 16 + 8)].map(Math.abs)).toEqual([0, 0, 0, 1]);
        expect(run.poses[i * 16 + 8]).toBe(1);
      }
      for (let i = PARTS; i < PARTS + SPARKS; i++) expect(run.poses[i * 16 + 3]).toBe(0);
    });

    it("glows as it locks, and has calmed down before the picture is all there is", () => {
      run.at(WHOLE);
      const lit = Array.from({ length: PARTS }, (_, i) => run.poses[i * 16 + 3]!);
      expect(Math.max(...lit)).toBeGreaterThan(0.8);
      run.at(GONE);
      for (let i = 0; i < PARTS; i++) expect(run.poses[i * 16 + 3]).toBeLessThan(0.06);
    });

    it("can be hung up again, for a page that was turned while the game loaded", () => {
      const other = name === "a phone" ? WIDE : PHONE;
      run.hang(other);
      expect([...run.poses]).toEqual([...new Rewind(other).poses]);
      run.hang(page);
    });
  });
}

describe("how long that takes", () => {
  it("is no wait: whole in under a second and a half, with the ball already on its way down", () => {
    expect(WHOLE).toBeGreaterThan(1);
    expect(WHOLE).toBeLessThan(1.5);
    expect(TOPPED).toBeLessThan(WHOLE);
    expect(WHOLE - TOPPED).toBeLessThan(0.36);
  });

  it("is heard in order", () => {
    for (let i = 1; i < CUES.length; i++) expect(CUES[i]![0]).toBeGreaterThanOrEqual(CUES[i - 1]![0]);
  });
});
