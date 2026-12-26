// Which moment of a captured clip goes with each step of the simulation. The simulation's clock
// rules: the feet leave the floor, the hand meets the ball and the ring is grabbed on its steps.
import { beforeAll, describe, expect, it } from "vitest";
import type { AthleteModel, ClipInfo } from "../../src/render/athlete";
import { crossTime, dribbleTime, finishTime, jumpTime, shotTime } from "../../src/render/moves";
import { Kind, timing } from "../../src/sim/finish";
import { CATCH_TICK, crossFloor, crossTicks, PUSH_TICK, Style } from "../../src/sim/match/dribble";
import { DRIBBLE_TICKS, JUMP_CROUCH, JUMP_RISE } from "../../src/sim/match/tuning";
import { loadAthlete } from "./model";

let model: AthleteModel;
beforeAll(async () => {
  model = await loadAthlete();
});

/** That time never runs backwards, nor jumps, over a stretch of steps. */
function smooth(time: (t: number) => number, from: number, to: number, fastest: number, note: string): void {
  for (let t = from; t < to; t++) {
    const gone = time(t + 1) - time(t);
    expect(gone, `${note} at ${t}`).toBeGreaterThanOrEqual(0);
    expect(gone * 120, `${note} at ${t}`).toBeLessThanOrEqual(fastest);
  }
}

describe("the clock of a shot", () => {
  it("leaves the floor, tops out and lands with the simulation", () => {
    for (const name of ["jump_shot", "pull_up"]) {
      const clip = model.clip(name);
      const { takeoff, top, land, end } = timing(Kind.Jumper);
      expect(shotTime(clip, Kind.Jumper, takeoff), name).toBeCloseTo(clip.jump!.takeoff, 5);
      expect(shotTime(clip, Kind.Jumper, top), name).toBeCloseTo(clip.jump!.apex, 5);
      expect(shotTime(clip, Kind.Jumper, land), name).toBeCloseTo(clip.jump!.land, 5);
      smooth((t) => shotTime(clip, Kind.Jumper, t), 0, end, 1.8, name);
    }
  });

  it("lets a free throw go at the clip's own release, at the clip's own pace", () => {
    const clip = model.clip("free_throw");
    expect(shotTime(clip, Kind.Set, timing(Kind.Set).ideal)).toBeCloseTo(clip.ball!.release!.time, 5);
    smooth((t) => shotTime(clip, Kind.Set, t), 0, 115, 1.01, "free throw");
  });

  it("runs a lay-up and a dunk step for step, because they were made to its numbers", () => {
    for (const [kind, name] of [[Kind.Layup, "layup"], [Kind.Dunk, "dunk"], [Kind.Slam, "slam"]] as const) {
      const clip = model.clip(name);
      expect(finishTime(timing(kind).ideal), name).toBeCloseTo(clip.ball!.release!.time, 2);
      expect(finishTime(timing(kind).land), name).toBeCloseTo(clip.jump!.land, 1);
    }
  });

  it("goes up for a block or a rebound with the leap", () => {
    const clip = model.clip("rebound");
    expect(jumpTime(clip, JUMP_CROUCH)).toBeCloseTo(clip.jump!.takeoff, 5);
    expect(jumpTime(clip, JUMP_CROUCH + JUMP_RISE)).toBeCloseTo(clip.jump!.apex, 5);
    expect(jumpTime(clip, JUMP_CROUCH + 2 * JUMP_RISE)).toBeCloseTo(clip.jump!.land, 5);
    smooth((t) => jumpTime(clip, t), 0, 92, 2.1, "rebound");
  });
});

describe("the clock of a dribble", () => {
  const bounceOf = (clip: ClipInfo) => clip.ball!.bounces[0]!;

  it("has the ball on the floor, in the hand and pushed away when the simulation does", () => {
    for (const name of ["dribble_run", "dribble_stand"]) {
      const clip = model.clip(name);
      const { catch: caught, release } = bounceOf(clip);
      expect(dribbleTime(clip, 0), name).toBeCloseTo(0, 5);
      expect(dribbleTime(clip, CATCH_TICK), name).toBeCloseTo(caught, 5);
      expect(dribbleTime(clip, PUSH_TICK), name).toBeCloseTo(release, 5);
      expect(dribbleTime(clip, DRIBBLE_TICKS - 1e-6), name).toBeCloseTo(clip.duration, 4);
      smooth((t) => dribbleTime(clip, t), 0, DRIBBLE_TICKS - 1, 2.6, name);
    }
  });

  it("changes hands with the simulation, from wherever in a bounce it started", () => {
    for (const [name, style] of [["cross", Style.Front], ["legs", Style.Legs]] as const) {
      const clip = model.clip(name);
      const { floor, catch: caught } = bounceOf(clip);
      for (const bounce of [0, 15, 30, 48, 60]) {
        const time = (step: number): number => crossTime(clip, bounce, step);
        expect(time(crossFloor(bounce)), `${name} ${bounce}`).toBeCloseTo(floor, 5);
        expect(time(crossTicks(bounce)), `${name} ${bounce}`).toBeCloseTo(caught, 5);
        smooth(time, 0, crossTicks(bounce), 1.6, `${name} ${bounce} ${style}`);
      }
    }
  });
});
