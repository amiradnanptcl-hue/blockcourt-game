import { type Bone, Quaternion, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { type Athlete, type AthleteModel, type Layer } from "../../src/render/athlete";
import { loadAthlete } from "./model";

let model: AthleteModel;
let rest: Athlete;

beforeAll(async () => {
  model = await loadAthlete();
  rest = model.spawn();
  rest.pose([], 0);
  rest.root.updateMatrixWorld(true);
});

const layer = (clip: string, time: number, weight = 1, trunk = weight): Layer => ({ clip, time, weight, trunk, yaw: 0, pin: false });
const DEGREES = 180 / Math.PI;
const BACK = ["pelvis", "spine_01", "spine_02", "spine_03"];
/** What a lean must not move: the chest and all on it, and the legs. */
const SAME = ["spine_03", "neck_01", "head", "clavicle_l", "upperarm_r", "hand_l", "hand_r", "thigh_l", "thigh_r", "calf_l", "calf_r", "foot_l", "foot_r"];

const bone = (a: Athlete, name: string): Bone => a.root.getObjectByName(name) as Bone;
const place = (a: Athlete, name: string): Vector3 => new Vector3().setFromMatrixPosition(bone(a, name).matrixWorld);
const turned = (a: Athlete, name: string): Quaternion => bone(a, name).getWorldQuaternion(new Quaternion());
/** How far one bone of the back is bent forwards from the one below it, against how the two stand at rest. In degrees. */
function bent(a: Athlete, from: string, to: string): number {
  const own = turned(a, from).multiply(turned(rest, from).invert());
  const next = turned(a, to).multiply(turned(rest, to).invert());
  const q = own.invert().multiply(next);
  if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
  return 2 * Math.atan2(q.x, q.w) * DEGREES;
}

function both(layers: Layer[]): [Athlete, Athlete] {
  const was = model.spawn();
  was.pose(layers, layers.length);
  was.root.updateMatrixWorld(true);
  const now = model.spawn();
  now.pose(layers, layers.length);
  now.hinge();
  now.root.updateMatrixWorld(true);
  return [was, now];
}

const LEANING: [string, Layer[]][] = [
  ["on guard", [layer("guard", 0.4)]],
  ["in a slide", [layer("slide", 0.3)]],
  ["at a dribble", [layer("dribble_stand", 0.4)]],
  ["at a run with the ball", [layer("dribble_run", 0.2)]],
  ["running under a dribble", [layer("run", 0.2, 1, 0), layer("dribble_run", 0.2, 0, 1)]],
  ["as the ball goes through the legs", [layer("legs", 0.5)]],
];

describe("a body that leans", () => {
  it.each(LEANING)("does it at the hips, and not by folding over at the belt: %s", (_, layers) => {
    const [was, now] = both(layers);
    // What was wrong: nearly all of the lean was in the back.
    expect(bent(was, "pelvis", "spine_03")).toBeGreaterThan(25);
    expect(bent(now, "pelvis", "spine_03")).toBeLessThan(24);
    for (let j = 1; j < BACK.length; j++) expect(Math.abs(bent(now, BACK[j - 1]!, BACK[j]!)), BACK[j]).toBeLessThan(9);
  });

  it.each(LEANING)("has its chest, its arms and its legs turned as they were: %s", (_, layers) => {
    const [was, now] = both(layers);
    for (const name of SAME) expect(turned(now, name).angleTo(turned(was, name)), name).toBeLessThan(0.002);
  });

  it.each(LEANING)("stands where it stood: %s", (_, layers) => {
    const [was, now] = both(layers);
    for (const name of ["thigh_l", "thigh_r", "foot_l", "foot_r", "ball_l", "ball_r"]) expect(place(now, name).distanceTo(place(was, name)), name).toBeLessThan(0.004);
    // The chest comes forwards with the hips, by less than the length of a hand.
    expect(place(now, "spine_03").distanceTo(place(was, "spine_03"))).toBeLessThan(0.12);
  });

  it("is left alone where it is arched back, as at the top of a dunk", () => {
    const layers = [layer("slam", model.clip("slam").jump?.apex ?? 0.6)];
    const [was, now] = both(layers);
    if (bent(was, "pelvis", "spine_03") > 0) return;
    expect(turned(now, "pelvis").angleTo(turned(was, "pelvis"))).toBeLessThan(0.002);
  });
});
