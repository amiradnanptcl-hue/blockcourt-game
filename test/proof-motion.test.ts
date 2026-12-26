import { describe, expect, it } from "vitest";
import { lapPose, passArc, strideRate, type LapPose, type Point } from "../src/proof/motion";
import { planStands } from "../src/render/crowdLayout";
import { BASELINE_Z, COURT_WIDTH, GRAVITY, HALF_COURT_LENGTH } from "../src/sim/constants";

describe("running a lap", () => {
  const lap = { cx: 1, cz: 7, radius: 6, turn: 1 as const };
  const pose: LapPose = { x: 0, z: 0, heading: 0, lean: 0 };
  const at = (distance: number, turn: 1 | -1 = 1): LapPose => {
    lapPose({ ...lap, turn }, distance, 5, pose);
    return { ...pose };
  };

  it("stays on the circle and comes back to where it started", () => {
    for (const d of [0, 3, 11, 30]) expect(Math.hypot(at(d).x - 1, at(d).z - 7)).toBeCloseTo(6, 9);
    const round = 2 * Math.PI * 6;
    expect(at(round).x).toBeCloseTo(at(0).x, 9);
    expect(at(round).z).toBeCloseTo(at(0).z, 9);
  });

  it.each([1, -1] as const)("faces the way it is going (turn %i)", (turn) => {
    const a = at(4, turn);
    const b = at(4.001, turn);
    // The athlete's forward is +Z, turned by the heading about the upright axis.
    expect(Math.sin(a.heading)).toBeCloseTo((b.x - a.x) / 0.001, 3);
    expect(Math.cos(a.heading)).toBeCloseTo((b.z - a.z) / 0.001, 3);
  });

  it.each([1, -1] as const)("leans into the bend by as much as the speed needs (turn %i)", (turn) => {
    const a = at(9, turn);
    expect(Math.abs(a.lean)).toBeCloseTo(Math.atan(25 / (GRAVITY * 6)), 9);
    // A roll of `lean` about the athlete's forward axis tips the head this way across the floor.
    const tipX = -Math.sin(a.lean) * Math.cos(a.heading);
    const tipZ = Math.sin(a.lean) * Math.sin(a.heading);
    expect(tipX * (1 - a.x) + tipZ * (7 - a.z)).toBeGreaterThan(0);
  });
});

describe("athletes of different heights on one lap", () => {
  it("play the stride at a rate that makes them all cover the same ground", () => {
    // A taller athlete's stride is longer, so it is played slower. The feet still match the floor.
    const clipSpeed = 5.4;
    const short = strideRate(4.86, clipSpeed, 0.98);
    const tall = strideRate(4.86, clipSpeed, 1.03);
    expect(clipSpeed * 0.98 * short).toBeCloseTo(4.86, 9);
    expect(clipSpeed * 1.03 * tall).toBeCloseTo(4.86, 9);
    expect(tall).toBeLessThan(short);
    expect(strideRate(5.4, clipSpeed, 1)).toBeCloseTo(1, 9);
  });
});

describe("a pass", () => {
  it("goes from hand to hand on the arc gravity gives it", () => {
    const from = { x: 0, y: 0.4, z: 1 };
    const to = { x: 3, y: 1.2, z: 5 };
    const p: Point = { x: 0, y: 0, z: 0 };
    passArc(from, to, 0, 0.8, p);
    expect(p).toEqual(from);
    passArc(from, to, 1, 0.8, p);
    expect(p).toEqual(to);
    passArc(from, to, 0.5, 0.8, p);
    expect(p.x).toBeCloseTo(1.5, 9);
    expect(p.y).toBeCloseTo(0.8 + (GRAVITY * 0.8 * 0.8) / 8, 9);
  });
});

describe("the test crowd's seats", () => {
  const plan = planStands();

  it("seats a few hundred people", () => {
    expect(plan.seats.length).toBeGreaterThan(250);
    expect(plan.seats.length).toBeLessThan(450);
  });

  it("keeps everyone off the court and clear of its lines", () => {
    for (const s of plan.seats) {
      const beside = Math.abs(s.x) > COURT_WIDTH / 2 + 1.2;
      const behind = s.z < BASELINE_Z - 2.5;
      expect(beside || behind).toBe(true);
      expect(s.z).toBeLessThan(BASELINE_Z + HALF_COURT_LENGTH + 0.5);
    }
  });

  it("gives everyone room, a step to sit on and a view of the court", () => {
    const cells = new Set<string>();
    for (const s of plan.seats) {
      const key = `${Math.round(s.x / 0.45)},${Math.round(s.z / 0.45)}`;
      expect(cells.has(key)).toBe(false);
      cells.add(key);
      // Sitting on top of one of the steps.
      const step = plan.steps.find(
        (b) => Math.abs(s.x - b.x) <= b.width / 2 + 1e-9 && Math.abs(s.z - b.z) <= b.depth / 2 + 1e-9 && Math.abs(s.y - b.height) < 1e-9,
      );
      expect(step).toBeDefined();
      // Looking into the court: forward is +Z turned by `facing`, and ten metres on is inside the lines.
      const ahead = { x: s.x + Math.sin(s.facing) * 10, z: s.z + Math.cos(s.facing) * 10 };
      expect(Math.abs(ahead.x)).toBeLessThan(COURT_WIDTH / 2);
      expect(ahead.z).toBeGreaterThan(BASELINE_Z);
    }
  });

  it("puts each row higher than the one in front", () => {
    const left = plan.seats.filter((s) => s.x < -COURT_WIDTH / 2).sort((a, b) => b.x - a.x);
    expect(left[left.length - 1]!.y).toBeGreaterThan(left[0]!.y + 1);
  });
});
