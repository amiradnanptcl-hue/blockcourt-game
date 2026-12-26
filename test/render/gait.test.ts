// Walking, jogging and running as one way of getting about: which clips, how much of each and
// how fast to play them, so that the feet keep up with the floor at any speed.
import { describe, expect, it } from "vitest";
import type { ClipInfo } from "../../src/render/athlete";
import { Gait, strike } from "../../src/render/gait";

const loop = (speed: number, duration: number, left: [number, number][], right: [number, number][], drift = 0): ClipInfo => ({
  take: "made up",
  kind: "loop",
  duration,
  speed,
  velocity: [drift, Math.sqrt(speed * speed - drift * drift)],
  feet: { l: left, r: right },
});

// A walk of 1.44 m a lap, a jog of 2.88 m and a run of 3.6 m.
const WALK = loop(1.2, 1.2, [[0.3, 0.9]], [[0, 0.3], [0.9, 1.2]]);
const JOG = loop(3.6, 0.8, [[0.6, 0.7]], [[0.2, 0.3]]);
const RUN = loop(6, 0.6, [[0.15, 0.2]], [[0.45, 0.5]]);

/** The ground the mixed stride covers in a second: this has to be the speed, or the feet slide. */
const covered = (g: Gait, k = 1): number => (g.weights[0]! * 1.44 + g.weights[1]! * 2.88 + g.weights[2]! * 3.6) * k * g.rate;

describe("when a foot comes down in a loop", () => {
  it("is where its time on the floor begins", () => {
    expect(strike(RUN, "l")).toBeCloseTo(0.15, 6);
    expect(strike(RUN, "r")).toBeCloseTo(0.45, 6);
  });

  it("is before the end of the loop when the foot is still down as the loop comes round", () => {
    expect(strike(WALK, "r")).toBeCloseTo(0.9, 6);
  });

  it("is the start of the loop when the foot lands exactly there", () => {
    expect(strike(loop(1, 1, [[0, 0.4]], [[0.5, 0.9]]), "l")).toBe(0);
  });

  it("refuses a clip in which the foot never comes down", () => {
    expect(() => strike(loop(1, 1, [], [[0.5, 0.9]]), "l")).toThrow(/foot/);
  });
});

describe("the gait", () => {
  it("is each clip alone, at its own pace, at the speed it was captured at", () => {
    const g = new Gait(WALK, JOG, RUN);
    g.mix(1.2, 1);
    expect(Array.from(g.weights)).toEqual([1, 0, 0]);
    expect(g.rate).toBeCloseTo(1 / 1.2, 6);
    g.mix(3.6, 1);
    expect(Array.from(g.weights)).toEqual([0, 1, 0]);
    expect(g.rate).toBeCloseTo(1 / 0.8, 6);
    g.mix(6, 1);
    expect(Array.from(g.weights)).toEqual([0, 0, 1]);
    expect(g.rate).toBeCloseTo(1 / 0.6, 6);
  });

  it("mixes the two clips either side of a speed in between", () => {
    const g = new Gait(WALK, JOG, RUN);
    g.mix(2.4, 1);
    expect(g.weights[0]).toBeCloseTo(0.5, 6);
    expect(g.weights[1]).toBeCloseTo(0.5, 6);
    expect(g.weights[2]).toBe(0);
    g.mix(5.4, 1);
    expect(g.weights[0]).toBe(0);
    expect(g.weights[1]).toBeCloseTo(0.25, 6);
    expect(g.weights[2]).toBeCloseTo(0.75, 6);
  });

  it("covers the ground the player covers, at every speed from a walk up", () => {
    const g = new Gait(WALK, JOG, RUN);
    for (let speed = 1.2; speed <= 9; speed += 0.3) {
      g.mix(speed, 1);
      expect(g.weights[0]! + g.weights[1]! + g.weights[2]!, `at ${speed}`).toBeCloseTo(1, 6);
      expect(covered(g), `at ${speed}`).toBeCloseTo(speed, 5);
    }
  });

  it("runs with quicker steps, not longer ones, beyond the speed of the run", () => {
    const g = new Gait(WALK, JOG, RUN);
    g.mix(9, 1);
    expect(Array.from(g.weights)).toEqual([0, 0, 1]);
    expect(g.rate).toBeCloseTo(1.5 / 0.6, 6);
  });

  it("walks with shorter and slower steps below a walk, and leaves the rest to a stance", () => {
    const g = new Gait(WALK, JOG, RUN);
    g.mix(0.6, 1);
    expect(g.weights[0]).toBeGreaterThan(0.5);
    expect(g.weights[0]).toBeLessThan(1);
    expect(g.weights[1]).toBe(0);
    expect(g.weights[2]).toBe(0);
    expect(g.rate).toBeLessThan(1 / 1.2);
    expect(g.rate).toBeGreaterThan(0.5 / 1.2);
    expect(covered(g)).toBeCloseTo(0.6, 5);
  });

  it("stands still at no speed", () => {
    const g = new Gait(WALK, JOG, RUN);
    g.mix(0, 1);
    expect(Array.from(g.weights)).toEqual([0, 0, 0]);
    expect(g.rate).toBe(0);
  });

  it("gives a taller player a longer stride at the same pace", () => {
    const g = new Gait(WALK, JOG, RUN);
    g.mix(1.2 * 1.05, 1.05);
    expect(g.weights[0]).toBeCloseTo(1, 6);
    expect(g.rate).toBeCloseTo(1 / 1.2, 6);
    expect(covered(g, 1.05)).toBeCloseTo(1.26, 5);
  });

  it("has every clip put its left foot down at the same moment of the stride", () => {
    const g = new Gait(WALK, JOG, RUN);
    expect(g.time(0, 0)).toBeCloseTo(0.3, 6);
    expect(g.time(1, 0)).toBeCloseTo(0.6, 6);
    expect(g.time(2, 0)).toBeCloseTo(0.15, 6);
    // Half a stride on, each is half its own length further in, round the end of the loop.
    expect(g.time(0, 0.5)).toBeCloseTo(0.9, 6);
    expect(g.time(1, 0.5)).toBeCloseTo(0.2, 6);
    expect(g.time(2, 0.5)).toBeCloseTo(0.45, 6);
    expect(g.time(2, 3.5)).toBeCloseTo(0.45, 6);
  });

  it("says which way the mixed clips carry the body, off straight ahead", () => {
    const g = new Gait(WALK, JOG, loop(6, 0.6, [[0.15, 0.2]], [[0.45, 0.5]], 0.6));
    g.mix(1.2, 1);
    expect(g.yaw).toBeCloseTo(0, 6);
    g.mix(6, 1);
    expect(g.yaw).toBeCloseTo(Math.asin(0.1), 5);
    g.mix(4.8, 1);
    expect(g.yaw).toBeGreaterThan(0);
    expect(g.yaw).toBeLessThan(Math.asin(0.1));
  });

  it("refuses clips that are not in order of speed", () => {
    expect(() => new Gait(JOG, WALK, RUN)).toThrow(/quicker/);
  });
});
