import { Bone, Group, Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { palmTo, reach, shift, turnWorld } from "../../src/render/rig";

/** A limb hanging straight down from a parent that is itself turned and moved, as a real arm's is. */
function limb(): { root: Group; upper: Bone; lower: Bone; end: Bone } {
  const root = new Group();
  root.position.set(2, 0, -3);
  root.rotation.y = 0.7;
  root.scale.setScalar(1.05);
  const shoulder = new Bone();
  shoulder.position.set(0.2, 1.5, 0);
  shoulder.rotation.set(0.3, 0.2, Math.PI);
  const upper = new Bone();
  upper.rotation.z = 0.1;
  const lower = new Bone();
  lower.position.y = 0.32;
  lower.rotation.x = 0.4;
  const end = new Bone();
  end.position.y = 0.3;
  root.add(shoulder);
  shoulder.add(upper);
  upper.add(lower);
  lower.add(end);
  root.updateMatrixWorld(true);
  return { root, upper, lower, end };
}

const at = (o: { matrixWorld: Bone["matrixWorld"] }): Vector3 => new Vector3().setFromMatrixPosition(o.matrixWorld);

describe("reaching with two bones", () => {
  it("puts the end of the limb on a target it can reach, without stretching a bone", () => {
    const { upper, lower, end } = limb();
    const l1 = at(upper).distanceTo(at(lower));
    const l2 = at(lower).distanceTo(at(end));
    const target = at(upper).add(new Vector3(0.25, -0.2, 0.3));
    reach(upper, lower, end, target, null);
    expect(at(end).distanceTo(target)).toBeLessThan(1e-4);
    expect(at(upper).distanceTo(at(lower))).toBeCloseTo(l1, 5);
    expect(at(lower).distanceTo(at(end))).toBeCloseTo(l2, 5);
  });

  it("points straight at a target that is out of reach", () => {
    const { upper, lower, end } = limb();
    const from = at(upper);
    const target = from.clone().add(new Vector3(3, 1, 0));
    reach(upper, lower, end, target, null);
    const way = target.clone().sub(from).normalize();
    const got = at(end).sub(from);
    expect(got.clone().normalize().dot(way)).toBeGreaterThan(0.9999);
    // All but straight: the last few millimetres are kept so the joint never locks.
    expect(got.length()).toBeGreaterThan(0.64);
  });

  it("bends the middle joint the way it is told to", () => {
    for (const pole of [new Vector3(0, 0, 1), new Vector3(0, 0, -1), new Vector3(1, 0, 0)]) {
      const { upper, lower, end } = limb();
      const from = at(upper);
      const target = from.clone().add(new Vector3(0, -0.4, 0));
      reach(upper, lower, end, target, pole);
      expect(at(end).distanceTo(target)).toBeLessThan(1e-4);
      expect(at(lower).sub(from).dot(pole)).toBeGreaterThan(0.1);
    }
  });

  it("goes only part of the way when it is given less than its full weight", () => {
    const { upper, lower, end } = limb();
    const before = at(end);
    const target = at(upper).add(new Vector3(0.3, 0.1, 0.3));
    reach(upper, lower, end, target, null, 0.5);
    const now = at(end);
    expect(now.distanceTo(before)).toBeGreaterThan(0.05);
    expect(now.distanceTo(target)).toBeGreaterThan(0.05);
    expect(now.distanceTo(target)).toBeLessThan(before.distanceTo(target));
  });
});

describe("turning a palm onto the ball", () => {
  it("points the hand's grip at the ball", () => {
    const { end } = limb();
    const grip = new Vector3(0.09, 0.11, 0.08);
    const ball = at(end).add(new Vector3(0.1, -0.1, 0.05));
    palmTo(end, grip, ball);
    const turned = new Quaternion();
    end.matrixWorld.decompose(new Vector3(), turned, new Vector3());
    const way = grip.clone().normalize().applyQuaternion(turned);
    expect(way.dot(ball.clone().sub(at(end)).normalize())).toBeGreaterThan(0.9999);
  });
});

describe("turning part of the body about a line in the world", () => {
  it("adds up along a chain when every bone is turned from the same matrices", () => {
    const { root, upper, lower, end } = limb();
    const up = new Vector3(0, 1, 0);
    const before = at(end).sub(at(upper));
    turnWorld(upper, up, 0.2);
    turnWorld(lower, up, 0.3);
    root.updateMatrixWorld(true);
    // The far bone has gone round by both turns, about the upright through where it joins.
    const tip = new Vector3(0, 1, 0).transformDirection(end.matrixWorld);
    const was = new Vector3(0, 1, 0).applyQuaternion(new Quaternion().setFromAxisAngle(up, -0.5)).length();
    expect(was).toBeCloseTo(1, 6);
    const lowerWas = limb();
    const tipWas = new Vector3(0, 1, 0).transformDirection(lowerWas.end.matrixWorld);
    expect(tip.angleTo(tipWas.clone().applyAxisAngle(up, 0.5))).toBeLessThan(1e-4);
    // And the upper bone by its own turn only.
    const mid = at(lower).sub(at(upper));
    const midWas = at(lowerWas.lower).sub(at(lowerWas.upper));
    expect(mid.angleTo(midWas.applyAxisAngle(up, 0.2))).toBeLessThan(1e-4);
    expect(before.length()).toBeGreaterThan(0);
  });
});

describe("moving a bone by a step in the world", () => {
  it("moves it by that step however its parent is turned and scaled", () => {
    const { root, lower } = limb();
    const before = at(lower);
    shift(lower, new Vector3(0.05, -0.12, 0.2));
    root.updateMatrixWorld(true);
    const moved = at(lower).sub(before);
    expect(moved.x).toBeCloseTo(0.05, 5);
    expect(moved.y).toBeCloseTo(-0.12, 5);
    expect(moved.z).toBeCloseTo(0.2, 5);
  });
});
