import { describe, expect, it } from "vitest";
import { type Runner, Shoes, type Tread } from "../../src/audio/shoes";
import { Kind } from "../../src/sim/finish";
import { Act } from "../../src/sim/match/state";

const DT = 1 / 60;

function runner(vx = 0, vz = 0): Runner {
  return { vx, vz, act: Act.Free, t: 0, kind: Kind.Jumper };
}

class Heard implements Tread {
  readonly squeaks: { who: number; level: number }[] = [];
  readonly steps: number[] = [];
  readonly lands: { who: number; level: number }[] = [];
  squeak(who: number, level: number): void {
    this.squeaks.push({ who, level });
  }
  step(who: number): void {
    this.steps.push(who);
  }
  land(who: number, level: number): void {
    this.lands.push({ who, level });
  }
}

const shoes = (): Shoes => new Shoes(() => 0.5);

describe("shoes on the floor", () => {
  it("do not squeak on a straight run or a gentle turn", () => {
    const heard = new Heard();
    const s = shoes();
    const all = [runner(0, 4.5)];
    for (let i = 0; i < 240; i++) {
      const a = (i / 240) * 0.8;
      all[0]!.vx = 4.5 * Math.sin(a);
      all[0]!.vz = 4.5 * Math.cos(a);
      s.update(DT, all, -1, heard);
    }
    expect(heard.squeaks).toEqual([]);
  });

  it("squeak once on a hard stop, louder for a faster one", () => {
    const stop = (speed: number): Heard => {
      const heard = new Heard();
      const s = shoes();
      const all = [runner(speed, 0)];
      for (let i = 0; i < 40; i++) s.update(DT, all, -1, heard);
      for (let i = 0; i < 40; i++) {
        all[0]!.vx = Math.max(0, all[0]!.vx - 40 * DT);
        s.update(DT, all, -1, heard);
      }
      return heard;
    };
    const [slow, fast] = [stop(3.4), stop(5)];
    expect(slow.squeaks).toHaveLength(1);
    expect(fast.squeaks).toHaveLength(1);
    expect(fast.squeaks[0]!.level).toBeGreaterThan(slow.squeaks[0]!.level);
  });

  it("do not all squeak at once when ten players turn together", () => {
    const heard = new Heard();
    const s = shoes();
    const all = Array.from({ length: 10 }, () => runner(0, 5));
    for (let i = 0; i < 40; i++) s.update(DT, all, -1, heard);
    for (const p of all) p.vz = -5;
    for (let i = 0; i < 12; i++) s.update(DT, all, -1, heard);
    expect(heard.squeaks.length).toBeGreaterThan(0);
    expect(heard.squeaks.length).toBeLessThan(4);
  });

  it("are heard stride by stride only for the player being followed", () => {
    const heard = new Heard();
    const s = shoes();
    const all = [runner(0, 4.4), runner(0, 4.4)];
    for (let i = 0; i < 120; i++) s.update(DT, all, 1, heard);
    // Two seconds at 4.4 m/s is close to seven strides.
    expect(heard.steps.length).toBeGreaterThanOrEqual(6);
    expect(heard.steps.length).toBeLessThanOrEqual(9);
    expect(new Set(heard.steps)).toEqual(new Set([1]));
  });

  it("land after a leap, harder from a dunk", () => {
    const land = (act: Act, kind: Kind): Heard => {
      const heard = new Heard();
      const s = shoes();
      const all = [runner()];
      Object.assign(all[0]!, { act, kind });
      for (let i = 0; i < 95; i++) {
        all[0]!.t = i * 2;
        s.update(DT, all, -1, heard);
      }
      return heard;
    };
    const leap = land(Act.Jump, Kind.Jumper);
    const dunk = land(Act.Shoot, Kind.Dunk);
    expect(leap.lands).toHaveLength(1);
    expect(dunk.lands).toHaveLength(1);
    expect(dunk.lands[0]!.level).toBeGreaterThan(leap.lands[0]!.level);
    expect(land(Act.Shoot, Kind.Set).lands).toEqual([]);
  });
});
