import { type Bone, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { type Athlete, type AthleteModel, type Layer, MIRROR } from "../../src/render/athlete";
import { loadAthlete } from "./model";

let model: AthleteModel;

beforeAll(async () => {
  model = await loadAthlete();
});

const layer = (clip: string, time: number, weight = 1, pin = false, trunk = weight, yaw = 0): Layer => ({ clip, time, weight, trunk, yaw, pin });

const BONES = ["pelvis", "head", "hand_l", "hand_r", "foot_l", "foot_r", "ball_l", "ball_r", "lowerarm_l", "lowerarm_r", "calf_l", "calf_r"];

/** Where the named bones are, in the athlete's own space. */
function places(a: Athlete): Record<string, Vector3> {
  a.root.updateMatrixWorld(true);
  const out: Record<string, Vector3> = {};
  for (const name of BONES) out[name] = new Vector3().setFromMatrixPosition((a.root.getObjectByName(name) as Bone).matrixWorld);
  return out;
}

function expectSame(got: Record<string, Vector3>, want: Record<string, Vector3>, within: number, note: string): void {
  for (const name of BONES) expect(got[name]!.distanceTo(want[name]!), `${name} ${note}`).toBeLessThan(within);
}

describe("a blended pose", () => {
  it("of one whole clip is the pose three's own player gives", () => {
    for (const [clip, time] of [
      ["run", 0.21],
      ["jump_shot", 0.7],
      ["slide", 0.33],
      ["dribble_run", 0.55],
      ["dunk", 0.62],
      ["ready", 0.9],
      ["stand", 0.2],
    ] as const) {
      const theirs = model.spawn();
      theirs.play(clip, time);
      theirs.update(0);
      const ours = model.spawn();
      ours.pose([layer(clip, time)], 1);
      expectSame(places(ours), places(theirs), 0.002, `in ${clip}`);
    }
  });

  it("wraps a loop round and holds the end of anything else", () => {
    const a = model.spawn();
    const b = model.spawn();
    const run = model.clip("run").duration;
    a.pose([layer("run", 0.2 + 3 * run)], 1);
    b.pose([layer("run", 0.2)], 1);
    expectSame(places(a), places(b), 1e-3, "after three laps");
    const shot = model.clip("jump_shot").duration;
    a.pose([layer("jump_shot", shot + 5)], 1);
    b.pose([layer("jump_shot", shot)], 1);
    expectSame(places(a), places(b), 1e-3, "past the end");
  });

  it("is the pose at rest when there is nothing in it", () => {
    const a = model.spawn();
    const rest = places(a);
    a.pose([layer("run", 0.3)], 1);
    a.pose([], 0);
    expectSame(places(a), rest, 1e-5, "with no clip");
    a.pose([layer("run", 0.3, 0)], 1);
    expectSame(places(a), rest, 1e-5, "with a clip of no weight");
  });

  it("does not care how one clip's weight is split up", () => {
    const a = model.spawn();
    const b = model.spawn();
    a.pose([layer("slide", 0.2, 0.4), layer("slide", 0.2, 0.6)], 2);
    b.pose([layer("slide", 0.2)], 1);
    expectSame(places(a), places(b), 1e-5, "split in two");
  });

  it("lies between the clips it is made of", () => {
    const a = model.spawn();
    const stand = model.spawn();
    const dip = model.spawn();
    const low = model.clip("jump_shot").jump!.lowest;
    stand.pose([layer("stand", 0.1)], 1);
    dip.pose([layer("jump_shot", low)], 1);
    a.pose([layer("stand", 0.1, 0.5), layer("jump_shot", low, 0.5)], 2);
    const hips = places(a).pelvis!.y;
    // The dip before the jump is well below standing, and half of each sits between them.
    expect(places(dip).pelvis!.y).toBeLessThan(places(stand).pelvis!.y - 0.1);
    expect(hips).toBeGreaterThan(places(dip).pelvis!.y + 0.04);
    expect(hips).toBeLessThan(places(stand).pelvis!.y - 0.04);
  });

  it("takes the legs from one clip and all above the waist from another", () => {
    const run = model.spawn();
    const dribble = model.spawn();
    const both = model.spawn();
    for (const [at, up] of [[0.1, 0.4], [0.35, 0.7], [0.5, 0.05]] as const) {
      run.pose([layer("run", at)], 1);
      dribble.pose([layer("dribble_stand", up)], 1);
      both.pose([layer("run", at, 1, false, 0), layer("dribble_stand", up, 0, false, 1)], 2);
      const legs = places(run);
      const got = places(both);
      const want = places(dribble);
      for (const name of ["pelvis", "calf_l", "calf_r", "foot_l", "foot_r", "ball_l", "ball_r"]) expect(got[name]!.distanceTo(legs[name]!), `${name} at ${at}`).toBeLessThan(1e-4);
      // Above the waist everything is where the dribble has it, whichever way the running hips turn and lean.
      const waist = new Vector3().setFromMatrixPosition(both.spine[0]!.matrixWorld);
      const theirs = new Vector3().setFromMatrixPosition(dribble.spine[0]!.matrixWorld);
      for (const name of ["head", "hand_l", "hand_r", "lowerarm_l", "lowerarm_r"]) {
        expect(got[name]!.clone().sub(waist).distanceTo(want[name]!.clone().sub(theirs)), `${name} at ${at}`).toBeLessThan(1e-4);
      }
    }
  });

  it("turns a clip about upright before mixing it in", () => {
    const a = model.spawn();
    const b = model.spawn();
    const up = new Vector3(0, 1, 0);
    a.pose([layer("dribble_run", 0.3)], 1);
    b.pose([layer("dribble_run", 0.3, 1, false, 1, 0.6)], 1);
    const was = places(a);
    const now = places(b);
    for (const name of BONES) expect(now[name]!.distanceTo(was[name]!.clone().applyAxisAngle(up, 0.6)), name).toBeLessThan(1e-4);
  });

  it("keeps the hips over the athlete's own spot when a clip is pinned, and still lets them rise", () => {
    const a = model.spawn();
    const free = model.spawn();
    // A rebound carries the body a metre up the floor and well off it.
    const land = model.clip("rebound").jump!.land;
    free.pose([layer("rebound", land)], 1);
    a.pose([layer("rebound", land, 1, true)], 1);
    const there = places(free).pelvis!;
    const here = places(a).pelvis!;
    expect(Math.hypot(there.x, there.z)).toBeGreaterThan(0.8);
    expect(Math.hypot(here.x, here.z)).toBeLessThan(0.02);
    expect(here.y).toBeCloseTo(there.y, 3);
  });
});

describe("the clips made in a mirror when the file loads", () => {
  it("slide the other way", () => {
    expect(model.clip("slide").velocity![0]).toBeLessThan(-3);
    expect(model.clip(`slide${MIRROR}`).velocity![0]).toBeGreaterThan(3);
    expect(model.clip(`slide${MIRROR}`).duration).toBe(model.clip("slide").duration);
  });

  it("put each side of the body where the other side was", () => {
    const a = model.spawn();
    const b = model.spawn();
    for (const time of [0, 0.15, 0.3]) {
      a.pose([layer("slide", time)], 1);
      b.pose([layer(`slide${MIRROR}`, time)], 1);
      const was = places(a);
      const now = places(b);
      for (const name of BONES) {
        const from = was[name.endsWith("_l") ? `${name.slice(0, -2)}_r` : name.endsWith("_r") ? `${name.slice(0, -2)}_l` : name]!;
        expect(now[name]!.distanceTo(new Vector3(-from.x, from.y, from.z)), `${name} at ${time}`).toBeLessThan(0.01);
      }
    }
  });
});
