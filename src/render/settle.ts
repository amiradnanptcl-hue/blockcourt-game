// Where the parts of a body are in the world, worked out from how its bones are turned.
//
// Three does this by itself, in one way only: a part and all that hangs on it, down to the last
// finger, every time. Posing a body asks for it up to eight times a picture, and the drawing goes
// over it all once more. With ten bodies of nearly sixty parts that was the dearest thing in a
// picture. So a body is told about once, when it is put together, and from then on its parts are
// gone through in a plain list: the two dozen that posing asks about whenever they have moved, the
// fingers and the meshes once, at the end.
//
// How each part is placed and turned stays where three keeps it, so whoever moves a body by hand can
// still ask three to do the whole of it, with `updateMatrixWorld(true)` on its root.
import { AttachedBindMode, type Bone, Group, type Object3D, type Quaternion, type SkinnedMesh } from "three";

/** What hangs on one part, itself first and every part after the one it hangs on. */
interface Below {
  main: readonly Object3D[];
  /** The small ones, which nobody asks about before the body is drawn. */
  rest: readonly Object3D[];
}

const known = new WeakMap<Object3D, Below>();
const quiet = (): void => {};
/** What three calls when a turn changes. It is in the library and not in its types. */
type Watched = Quaternion & { _onChange(then: () => void): Quaternion };
/** Of something that hangs on nothing. */
const NOWHERE: readonly number[] = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** Tells about a body, once it is put together. `small` says which of its parts can wait until everything else is in its place. */
export function tell(root: Object3D, small: (part: Object3D) => boolean): void {
  root.traverse((top) => {
    const main: Object3D[] = [];
    const rest: Object3D[] = [];
    const all = small(top);
    top.traverse((o) => void (all || !small(o) ? main : rest).push(o));
    known.set(top, { main, rest });
    const bone = top as Bone;
    if (!bone.isBone) return;
    // Three also keeps a turn as three angles, worked out afresh at every change of it. Nobody reads a bone's.
    (bone.quaternion as Watched)._onChange(quiet);
    // There is nothing to draw among the bones, and what is hidden is not gone through to see.
    if (!(bone.parent as Bone | null)?.isBone) bone.visible = false;
  });
}

/** Puts one part in its place in the world, from where the part it hangs on is. */
function place(o: Object3D): void {
  const { position, quaternion, scale } = o;
  const { x, y, z, w } = quaternion;
  const x2 = x + x;
  const y2 = y + y;
  const z2 = z + z;
  const xx = x * x2;
  const xy = x * y2;
  const xz = x * z2;
  const yy = y * y2;
  const yz = y * z2;
  const zz = z * z2;
  const wx = w * x2;
  const wy = w * y2;
  const wz = w * z2;
  // Its own turn and size, a column for each of its sides.
  const ax = (1 - yy - zz) * scale.x;
  const ay = (xy + wz) * scale.x;
  const az = (xz - wy) * scale.x;
  const bx = (xy - wz) * scale.y;
  const by = (1 - xx - zz) * scale.y;
  const bz = (yz + wx) * scale.y;
  const cx = (xz + wy) * scale.z;
  const cy = (yz - wx) * scale.z;
  const cz = (1 - xx - yy) * scale.z;
  const { x: px, y: py, z: pz } = position;
  const from = o.parent ? o.parent.matrixWorld.elements : NOWHERE;
  const to = o.matrixWorld.elements;
  for (let i = 0; i < 3; i++) {
    const f0 = from[i] as number;
    const f1 = from[i + 4] as number;
    const f2 = from[i + 8] as number;
    to[i] = f0 * ax + f1 * ay + f2 * az;
    to[i + 4] = f0 * bx + f1 * by + f2 * bz;
    to[i + 8] = f0 * cx + f1 * cy + f2 * cz;
    to[i + 12] = f0 * px + f1 * py + f2 * pz + (from[i + 12] as number);
  }
}

/** Puts a part and all that hangs on it in their places, but for the small ones. Of a body that has not been told about, three does it, small ones and all. */
export function settle(top: Object3D): void {
  const below = known.get(top);
  if (!below) {
    top.updateMatrixWorld(true);
    return;
  }
  const { main } = below;
  for (let i = 0; i < main.length; i++) place(main[i] as Object3D);
}

/** The small ones on a part that is in its place itself. Once for a whole body, before it is drawn. */
export function settleRest(top: Object3D): void {
  const rest = known.get(top)?.rest;
  if (!rest) return;
  for (let i = 0; i < rest.length; i++) {
    const o = rest[i] as Object3D;
    place(o);
    const skin = o as SkinnedMesh;
    if (skin.isSkinnedMesh && skin.bindMode === AttachedBindMode) skin.bindMatrixInverse.copy(skin.matrixWorld).invert();
  }
}

/** Everything from this part down, small ones too. */
export function settleAll(top: Object3D): void {
  settle(top);
  settleRest(top);
}

/** Moves a whole body that is in its place straight up. Nothing in it turns, so nothing has to be worked out again. */
export function raise(root: Object3D, by: number): void {
  root.position.y += by;
  const below = known.get(root);
  if (!below) {
    root.updateMatrixWorld(true);
    return;
  }
  const from = root.parent ? root.parent.matrixWorld.elements : NOWHERE;
  const x = (from[4] as number) * by;
  const y = (from[5] as number) * by;
  const z = (from[6] as number) * by;
  const { main } = below;
  for (let i = 0; i < main.length; i++) {
    const at = (main[i] as Object3D).matrixWorld.elements;
    at[12] += x;
    at[13] += y;
    at[14] += z;
  }
}

/**
 * Holds bodies whose parts are put in their places by whoever poses them. Before it draws, three goes
 * over the whole scene to do that itself, and here it stops: there is nothing left to do. So this
 * never moves, and nothing goes on it that waits for three to be put in its place.
 */
export class Settled extends Group {
  override updateMatrixWorld(_force?: boolean): void {}
}
