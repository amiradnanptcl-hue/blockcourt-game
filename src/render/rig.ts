// Placing parts of a skeleton by hand, on top of whatever a clip has posed: bend a limb of two
// bones so its end meets a point, turn a palm onto a ball, twist the trunk, lower the hips.
// Everything is worked out from the bones' world matrices as they stand, so call these after
// the clip has been applied and the matrices are up to date. Nothing here allocates.
import { type Object3D, Quaternion, Vector3 } from "three";
import { settle } from "./settle";

const a = new Vector3();
const b = new Vector3();
const c = new Vector3();
const dir = new Vector3();
const bend = new Vector3();
const mid = new Vector3();
const tip = new Vector3();
const v1 = new Vector3();
const v2 = new Vector3();
const v3 = new Vector3();
const v4 = new Vector3();
const unused = new Vector3();
const scale = new Vector3();
const qu = new Quaternion();
const ql = new Quaternion();
const qp = new Quaternion();
const r1 = new Quaternion();
const r2 = new Quaternion();
const want = new Quaternion();

/** How a bone is turned in the world, read from its world matrix as it stands. */
export function worldTurn(o: Object3D, out: Quaternion): Quaternion {
  o.matrixWorld.decompose(unused, out, scale);
  return out;
}

/** The smallest turn that takes one direction to another. Neither has to be of unit length. */
function between(from: Vector3, to: Vector3, out: Quaternion): Quaternion {
  return out.setFromUnitVectors(v1.copy(from).normalize(), v2.copy(to).normalize());
}

/**
 * Bends a limb of two bones, `upper` then `lower`, so that `end` meets `target`. `lower` must
 * be the child of `upper`. The middle joint bends towards `pole`, a direction in the world, or
 * the way it is already bent when there is none. A target out of reach is pointed at. With a
 * `weight` under 1 the limb goes only part of the way from where the clip had it.
 */
export function reach(upper: Object3D, lower: Object3D, end: Object3D, target: Vector3, pole: Vector3 | null, weight = 1): void {
  const parent = upper.parent;
  if (weight <= 0 || !parent) return;
  a.setFromMatrixPosition(upper.matrixWorld);
  b.setFromMatrixPosition(lower.matrixWorld);
  c.setFromMatrixPosition(end.matrixWorld);
  const l1 = a.distanceTo(b);
  const l2 = b.distanceTo(c);
  dir.subVectors(target, a);
  const far = dir.length();
  if (far < 1e-6 || l1 < 1e-6 || l2 < 1e-6) return;
  dir.multiplyScalar(1 / far);
  // Never quite straight and never folded flat: both would leave the bend with no direction.
  const d = Math.min(Math.max(far, Math.abs(l1 - l2) + 1e-4), (l1 + l2) * 0.999);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along));

  if (pole) bend.copy(pole);
  else bend.subVectors(b, a);
  bend.addScaledVector(dir, -bend.dot(dir));
  if (bend.lengthSq() < 1e-8) {
    bend.subVectors(c, b);
    bend.addScaledVector(dir, -bend.dot(dir));
  }
  if (bend.lengthSq() < 1e-8) {
    bend.set(dir.y, dir.z, dir.x);
    bend.addScaledVector(dir, -bend.dot(dir));
  }
  bend.normalize();
  mid.copy(a).addScaledVector(dir, along).addScaledVector(bend, out);
  tip.copy(a).addScaledVector(dir, d);

  worldTurn(upper, qu);
  worldTurn(lower, ql);
  worldTurn(parent, qp);
  // The upper bone swings its far end to the new middle. That carries the lower bone with it,
  // which then swings from wherever that left it to the target.
  between(v3.subVectors(b, a), v4.subVectors(mid, a), r1);
  between(v3.subVectors(c, b).applyQuaternion(r1), v4.subVectors(tip, mid), r2);
  qu.premultiply(r1);
  ql.premultiply(r1).premultiply(r2);
  want.copy(qp).invert().multiply(qu);
  if (weight >= 1) upper.quaternion.copy(want);
  else upper.quaternion.slerp(want, weight);
  want.copy(qu).invert().multiply(ql);
  if (weight >= 1) lower.quaternion.copy(want);
  else lower.quaternion.slerp(want, weight);
  settle(upper);
}

/**
 * Turns a hand so that `grip`, the place in the hand's own space where a ball sits, lies on
 * the line from the wrist to `ball`. The palm ends up facing the ball.
 */
export function palmTo(hand: Object3D, grip: Vector3, ball: Vector3, weight = 1): void {
  const parent = hand.parent;
  if (weight <= 0 || !parent) return;
  worldTurn(hand, qu);
  worldTurn(parent, qp);
  a.setFromMatrixPosition(hand.matrixWorld);
  b.copy(grip).applyQuaternion(qu);
  c.subVectors(ball, a);
  if (c.lengthSq() < 1e-8) return;
  between(b, c, r1);
  want.copy(qp).invert().multiply(qu.premultiply(r1));
  if (weight >= 1) hand.quaternion.copy(want);
  else hand.quaternion.slerp(want, weight);
  settle(hand);
}

/**
 * Turns a bone by `angle` about `axis`, a direction in the world. It does not bring the
 * matrices up to date, on purpose: several bones of one chain can be turned about the same
 * axis one after the other, each from the matrices as they stood, and the turns add up. Bring
 * the top one up to date when they are all done.
 */
export function turnWorld(bone: Object3D, axis: Vector3, angle: number): void {
  const parent = bone.parent;
  if (!parent || angle === 0) return;
  worldTurn(bone, qu);
  worldTurn(parent, qp);
  r1.setFromAxisAngle(axis, angle);
  bone.quaternion.copy(qp).invert().multiply(r1).multiply(qu);
}

/** Sets how a bone is turned in the world, whatever its parent is doing. Matrices are not brought up to date. */
export function setWorldTurn(bone: Object3D, turn: Quaternion): void {
  const parent = bone.parent;
  if (!parent) return;
  worldTurn(parent, qp);
  bone.quaternion.copy(qp).invert().multiply(turn);
}

/** Moves a bone by a step measured in the world. Matrices are not brought up to date. */
export function shift(bone: Object3D, step: Vector3): void {
  const parent = bone.parent;
  if (!parent) return;
  worldTurn(parent, qp);
  // `scale` was filled in by that call: the parent's own size in the world.
  a.copy(step).applyQuaternion(qp.invert());
  bone.position.x += a.x / scale.x;
  bone.position.y += a.y / scale.y;
  bone.position.z += a.z / scale.z;
}
