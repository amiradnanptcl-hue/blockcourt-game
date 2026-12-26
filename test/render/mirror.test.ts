import { AnimationClip, AnimationMixer, Bone, Group, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from "three";
import { describe, expect, it } from "vitest";
import type { ClipInfo } from "../../src/render/athlete";
import { mirrorClip, mirrorInfo } from "../../src/render/mirror";

/**
 * Hips and two arms of two bones. The arms are mirror images of each other in where they are,
 * but not in how their own axes lie: the right one is rolled about its length, as bones from a
 * modelling tool often are.
 */
function rig(): { root: Group; names: Record<string, Bone> } {
  const root = new Group();
  const hips = new Bone();
  hips.name = "hips";
  hips.position.set(0, 1, 0);
  hips.rotation.x = 0.2;
  const names: Record<string, Bone> = { hips };
  for (const side of ["l", "r"] as const) {
    const sign = side === "l" ? 1 : -1;
    const arm = new Bone();
    arm.name = `arm_${side}`;
    arm.position.set(0.2 * sign, 0.4, 0);
    // Its own +y runs down and out.
    arm.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(0.6 * sign, -0.8, 0));
    if (side === "r") arm.quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 1.1));
    const fore = new Bone();
    fore.name = `fore_${side}`;
    fore.position.set(0, 0.3, 0);
    const hand = new Bone();
    hand.name = `hand_${side}`;
    hand.position.set(0, 0.25, 0);
    hips.add(arm);
    arm.add(fore);
    fore.add(hand);
    names[arm.name] = arm;
    names[fore.name] = fore;
    names[hand.name] = hand;
  }
  root.add(hips);
  root.updateMatrixWorld(true);
  return { root, names };
}

/** Two keys: at rest, then the left arm lifted and bent and the hips moved to the left and turned. */
function clipFor(names: Record<string, Bone>): AnimationClip {
  const key = (bone: string, extra: Quaternion): QuaternionKeyframeTrack => {
    const rest = names[bone]!.quaternion;
    const moved = rest.clone().multiply(extra);
    return new QuaternionKeyframeTrack(`${bone}.quaternion`, [0, 1], [...rest.toArray(), ...moved.toArray()]);
  };
  const none = new Quaternion();
  return new AnimationClip("wave", 1, [
    key("hips", new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.5)),
    key("arm_l", new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0).normalize(), -1.2)),
    key("fore_l", new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.7)),
    key("arm_r", none),
    key("fore_r", new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.2)),
    new VectorKeyframeTrack("hips.position", [0, 1], [0, 1, 0, 0.5, 0.9, 0.2]),
  ]);
}

/** Where every bone is, in the root's space, with the clip at `time`. */
function posed(clip: AnimationClip, time: number): Record<string, Vector3> {
  const { root, names } = rig();
  const mixer = new AnimationMixer(root);
  mixer.clipAction(clip).play();
  mixer.setTime(time);
  root.updateMatrixWorld(true);
  const out: Record<string, Vector3> = {};
  for (const [name, bone] of Object.entries(names)) out[name] = new Vector3().setFromMatrixPosition(bone.matrixWorld);
  return out;
}

const other = (name: string): string => (name.endsWith("_l") ? `${name.slice(0, -2)}_r` : name.endsWith("_r") ? `${name.slice(0, -2)}_l` : name);

describe("a clip seen in a mirror", () => {
  it("puts every bone where its opposite number was, on the other side", () => {
    const { root, names } = rig();
    const clip = clipFor(names);
    const mirrored = mirrorClip(clip, root, "wave_mirror");
    expect(mirrored.name).toBe("wave_mirror");
    expect(mirrored.duration).toBe(clip.duration);
    for (const time of [0, 0.4, 1]) {
      const was = posed(clip, time);
      const now = posed(mirrored, time);
      for (const name of Object.keys(was)) {
        const from = was[other(name)]!;
        expect(now[name]!.distanceTo(new Vector3(-from.x, from.y, from.z)), `${name} at ${time}`).toBeLessThan(1e-4);
      }
    }
  });

  it("comes back to itself when mirrored twice", () => {
    const { root, names } = rig();
    const clip = clipFor(names);
    const twice = mirrorClip(mirrorClip(clip, root, "a"), root, "b");
    for (const time of [0, 0.4, 1]) {
      const was = posed(clip, time);
      const now = posed(twice, time);
      for (const name of Object.keys(was)) expect(now[name]!.distanceTo(was[name]!), name).toBeLessThan(1e-4);
    }
  });

  it("leaves the clip it was made from alone", () => {
    const { root, names } = rig();
    const clip = clipFor(names);
    const before = clip.tracks.map((t) => Array.from(t.values));
    mirrorClip(clip, root, "m");
    expect(clip.tracks.map((t) => Array.from(t.values))).toEqual(before);
  });
});

describe("what a clip says about itself, seen in a mirror", () => {
  const info: ClipInfo = {
    take: "x",
    kind: "loop",
    duration: 1,
    feet: { l: [[0, 0.2]], r: [[0.5, 0.7]] },
    speed: 3,
    velocity: [-3, 0.5],
    travel: [1, 2],
    ball: {
      held: [
        [0, 0.3, "r"],
        [0.4, 0.5, "both"],
      ],
      bounces: [{ release: 0.3, floor: 0.35, catch: 0.4, down: 3, up: 2, hand: "r", to_hand: "both" }],
      release: { time: 0.9, hand: "r", from: [0.1, 2, 0.3] },
    },
  };

  it("swaps left for right and turns sideways travel round", () => {
    const m = mirrorInfo(info);
    expect(m.feet).toEqual({ l: [[0.5, 0.7]], r: [[0, 0.2]] });
    expect(m.velocity).toEqual([3, 0.5]);
    expect(m.travel).toEqual([-1, 2]);
    expect(m.speed).toBe(3);
    expect(m.ball?.held).toEqual([
      [0, 0.3, "l"],
      [0.4, 0.5, "both"],
    ]);
    expect(m.ball?.bounces[0]).toMatchObject({ hand: "l", to_hand: "both" });
    expect(m.ball?.release).toEqual({ time: 0.9, hand: "l", from: [-0.1, 2, 0.3] });
  });

  it("does not change the one it was given", () => {
    mirrorInfo(info);
    expect(info.velocity).toEqual([-3, 0.5]);
    expect(info.ball?.held[0]).toEqual([0, 0.3, "r"]);
  });
});
