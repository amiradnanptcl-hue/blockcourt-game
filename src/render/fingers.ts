// The shapes a hand makes. No clip moves the fingers: they lie as the model was built, half closed.
// Here every joint is bent about its own hinge instead, by how far it is from straight, so a hand
// can lie round a ball, stand open, hang loose, or close.
//
// The hinges are worked out once from the skeleton at rest. A finger bends in the plane of its own
// first bone and the palm. The thumb bends across the palm.
import { type Bone, type Object3D, Quaternion, Vector3 } from "three";
import type { Hand } from "./athlete";
import { worldTurn } from "./rig";

export const Grip = { Easy: 0, Ball: 1, Open: 2, Fist: 3, Ring: 4, Three: 5, Point: 6 } as const;
export type Grip = (typeof Grip)[keyof typeof Grip];

const FINGERS = ["thumb", "index", "middle", "ring", "pinky"] as const;
/** For each finger, in degrees: how far each of its three joints is from straight, and how far the whole finger leans away from the middle one. */
type Shape = readonly (readonly [number, number, number, number])[];
const SHAPES: readonly Shape[] = [
  // Easy
  [[4, 4, 8, 0], [20, 26, 14, 0], [24, 30, 16, 0], [28, 34, 18, 0], [32, 38, 20, 0]],
  // Ball
  [[-10, -4, 4, 0], [10, 22, 16, 9], [8, 22, 16, 0], [9, 22, 16, 6], [12, 22, 16, 15]],
  // Open
  [[-12, -8, -4, 0], [4, 9, 5, 7], [3, 8, 5, 0], [5, 9, 5, 5], [8, 11, 6, 12]],
  // Fist
  [[16, 34, 48, 0], [74, 96, 62, 0], [78, 98, 64, 0], [80, 98, 64, 0], [82, 96, 62, 0]],
  // Ring
  [[2, 10, 14, 0], [40, 78, 46, 0], [42, 80, 48, 0], [42, 80, 48, 0], [44, 78, 46, 0]],
  // Three: the thumb and the first finger touch, and the others stand up for a shot from out there
  [[0, 40, 40, 0], [70, 50, 30, 0], [4, 8, 5, 0], [5, 9, 5, 8], [8, 11, 6, 17]],
  // Point
  [[12, 30, 34, 0], [2, 6, 4, 0], [72, 94, 60, 0], [78, 98, 64, 0], [80, 96, 62, 0]],
];

const RAD = Math.PI / 180;
/** The numbers of one hand's shape: four for each finger. */
const SIZE = FINGERS.length * 4;
const FLAT: readonly Float32Array[] = SHAPES.map((shape) => Float32Array.from(shape.flat(), (v) => v * RAD));

interface Joint {
  bone: Bone;
  rest: Quaternion;
  /** What it bends about, and what the finger leans about, in its own terms. */
  hinge: Vector3;
  lean: Vector3 | null;
  /** How far from straight it is at rest. */
  bent: number;
}

const v1 = new Vector3();
const v2 = new Vector3();
const q1 = new Quaternion();
const q2 = new Quaternion();

/** From one direction to another about an axis, in radians. */
function angle(from: Vector3, to: Vector3, about: Vector3): number {
  return Math.atan2(v1.crossVectors(from, to).dot(about), from.dot(to));
}

export class Fingers {
  private readonly joints: Record<Hand, Joint[]>;
  /** How each hand is shaped just now. */
  private readonly now: Record<Hand, Float32Array> = { l: new Float32Array(SIZE), r: new Float32Array(SIZE) };

  /** `root` is an athlete at rest with its matrices up to date. `grips` is where a ball sits in each hand, from the wrist: the side the palm is on. */
  constructor(root: Object3D, grips: Record<Hand, readonly [number, number, number]>) {
    this.joints = { l: this.measure(root, "l", grips.l), r: this.measure(root, "r", grips.r) };
  }

  private measure(root: Object3D, hand: Hand, grip: readonly [number, number, number]): Joint[] {
    const find = (name: string): Bone => {
      const found = root.getObjectByName(name);
      if (!found) throw new Error(`Athlete has no ${name}`);
      return found as Bone;
    };
    const place = (name: string): Vector3 => new Vector3().setFromMatrixPosition(find(name).matrixWorld);
    const wrist = place(`hand_${hand}`);
    const first = place(`index_01_${hand}`);
    const last = place(`pinky_01_${hand}`);
    // Out of the palm, on the side the ball is.
    const palm = new Vector3().crossVectors(first.clone().sub(wrist), last.clone().sub(wrist)).normalize();
    const ball = new Vector3(...grip).applyQuaternion(worldTurn(find(`hand_${hand}`), q1));
    if (palm.dot(ball) < 0) palm.negate();
    /** Across the palm, towards the thumb. */
    const across = first.clone().sub(last).normalize();

    const joints: Joint[] = [];
    for (const finger of FINGERS) {
      const thumb = finger === "thumb";
      const bones = [1, 2, 3].map((n) => find(`${finger}_0${n}_${hand}`));
      const ways = bones.map((b) => new Vector3(0, 1, 0).applyQuaternion(worldTurn(b, q1)));
      const way = ways[0] as Vector3;
      const towards = thumb ? palm.clone().multiplyScalar(0.6).sub(across) : palm;
      const hinge = new Vector3().crossVectors(way, towards).normalize();
      // Away from the middle finger: the first one goes towards the thumb, the last two the other way.
      const out = Math.sign(v2.crossVectors(palm, way).dot(across)) * (finger === "index" ? 1 : -1);
      bones.forEach((bone, n) => {
        const back = worldTurn(bone, q1).clone().invert();
        // The thumb is measured from how it rests, the others from straight.
        const bent = thumb ? 0 : n === 0 ? Math.asin(way.dot(palm)) : angle(ways[n - 1] as Vector3, ways[n] as Vector3, hinge);
        joints.push({
          bone,
          rest: bone.quaternion.clone(),
          hinge: hinge.clone().applyQuaternion(back),
          lean: n === 0 && !thumb && finger !== "middle" ? palm.clone().multiplyScalar(out).applyQuaternion(back) : null,
          bent,
        });
      });
    }
    return joints;
  }

  /** Brings a hand `step` of the way, from 0 to 1, to a shape, or to one between two of them, `share` of the way to the `second`. */
  shape(hand: Hand, grip: Grip, second: Grip, share: number, step: number): void {
    const now = this.now[hand];
    const a = FLAT[grip] as Float32Array;
    const b = FLAT[second] as Float32Array;
    for (let i = 0; i < SIZE; i++) {
      const want = (a[i] as number) * (1 - share) + (b[i] as number) * share;
      now[i] = (now[i] as number) + (want - (now[i] as number)) * step;
    }
    const joints = this.joints[hand];
    for (let j = 0; j < joints.length; j++) {
      const { bone, rest, hinge, lean, bent } = joints[j] as Joint;
      const finger = ((j / 3) | 0) * 4;
      q1.setFromAxisAngle(hinge, (now[finger + (j % 3)] as number) - bent);
      bone.quaternion.copy(rest);
      if (lean) bone.quaternion.multiply(q2.setFromAxisAngle(lean, now[finger + 3] as number));
      bone.quaternion.multiply(q1);
    }
  }
}
