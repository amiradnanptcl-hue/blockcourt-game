// The drill's shooter: plain capsules posed from the simulation. In a match the motion-captured
// athletes (cast.ts) stand in its place, on the same inputs.
import {
  CapsuleGeometry,
  Group,
  type Material,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  SphereGeometry,
  Vector3,
} from "three";
import { smoothstep } from "../sim/math";
import { AUTO_RELEASE_TICK, heldBall, IDEAL_TICK, jumpHeight, TAKEOFF_TICK } from "../sim/shot";
import { type GameState, Mode } from "../sim/state";

const UPPER_ARM = 0.34;
const FOREARM = 0.34;
const THIGH = 0.48;
const SHIN = 0.48;
const HIP = 1.0;
const TORSO = 0.54;
const LAND_TICK = 2 * IDEAL_TICK - TAKEOFF_TICK;

const UP = new Vector3(0, 1, 0);
const ELBOW_RIGHT = new Vector3(0.5, -1, 0.1);
const ELBOW_LEFT = new Vector3(-0.8, -1, 0.1);
const KNEE = new Vector3(0, 0, -1);

const a = new Vector3();
const b = new Vector3();
const dir = new Vector3();
const bend = new Vector3();
const joint = new Vector3();
const hands = { f: 0, y: 0 };

/** Stretches a capsule, built along Y, between two points. */
function place(mesh: Object3D, from: Vector3, to: Vector3): void {
  dir.subVectors(to, from);
  mesh.position.copy(from).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
}

/** Finds the elbow or knee for a two-part limb. Moves `end` closer if it is out of reach. */
function solveJoint(start: Vector3, end: Vector3, l1: number, l2: number, hint: Vector3): void {
  dir.subVectors(end, start);
  const d = Math.min(Math.max(dir.length(), 0.05), l1 + l2 - 0.002);
  dir.normalize();
  end.copy(start).addScaledVector(dir, d);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  bend.copy(hint).addScaledVector(dir, -hint.dot(dir)).normalize();
  joint.copy(start).addScaledVector(dir, along).addScaledVector(bend, out);
}

interface Limb {
  upper: Mesh;
  lower: Mesh;
  tip: Mesh;
}

export class Shooter {
  readonly group = new Group();
  /** Where the held ball is drawn, in world space. */
  readonly ball = new Vector3();
  ballVisible = true;

  private readonly torso: Mesh;
  private readonly hips: Mesh;
  private readonly head: Mesh;
  private readonly arms: [Limb, Limb];
  private readonly legs: [Limb, Limb];
  private readonly right = new Vector3();
  private readonly left = new Vector3();
  private readonly ballLocal = new Vector3(0, 1.1, -0.35);
  private readonly ballOffset = new Vector3();
  private lastMode: number = Mode.Ready;
  private stride = 0;

  constructor() {
    const shirt = new MeshStandardMaterial({ color: "#ece7dc", roughness: 0.85 });
    const skin = new MeshStandardMaterial({ color: "#7d5a46", roughness: 0.75 });
    const dark = new MeshStandardMaterial({ color: "#20282c", roughness: 0.85 });
    this.torso = this.part(new CapsuleGeometry(0.165, TORSO - 0.16, 4, 14), shirt);
    this.torso.scale.set(1.2, 1, 0.8);
    this.hips = this.part(new CapsuleGeometry(0.172, 0.08, 4, 14), dark);
    this.hips.scale.set(1.22, 1, 0.88);
    this.head = this.part(new SphereGeometry(0.12, 18, 14), skin);
    this.head.scale.set(0.92, 1.12, 1);
    const arm = (): Limb => ({
      upper: this.part(new CapsuleGeometry(0.052, UPPER_ARM, 3, 10), skin),
      lower: this.part(new CapsuleGeometry(0.043, FOREARM, 3, 10), skin),
      tip: this.part(new SphereGeometry(0.058, 10, 8), skin),
    });
    const leg = (): Limb => ({
      upper: this.part(new CapsuleGeometry(0.085, THIGH, 3, 10), dark),
      lower: this.part(new CapsuleGeometry(0.056, SHIN, 3, 10), skin),
      tip: this.part(new CapsuleGeometry(0.055, 0.16, 3, 8), shirt),
    });
    this.arms = [arm(), arm()];
    this.legs = [leg(), leg()];
  }

  private part(geo: CapsuleGeometry | SphereGeometry, mat: Material): Mesh {
    const m = new Mesh(geo, mat);
    m.castShadow = true;
    this.group.add(m);
    return m;
  }

  update(s: GameState, alpha: number, dt: number): void {
    const p = s.player;
    const x = p.px + (p.x - p.px) * alpha;
    const z = p.pz + (p.z - p.pz) * alpha;
    const shooting = p.mode === Mode.Shoot;
    const airborne = shooting || p.mode === Mode.Follow;
    // Drawn time runs between the last step and this one, like everything else.
    const t = airborne ? Math.max(0, p.t - 1 + alpha) : 0;
    const jump = jumpHeight(t);
    this.group.position.set(x, jump, z);
    this.group.rotation.y = Math.atan2(x, z); // local -z faces the hoop

    // Crouch before take-off, and a softer one on landing.
    const load = smoothstep(0, 20, t) * (1 - smoothstep(22, TAKEOFF_TICK, t));
    const land = smoothstep(LAND_TICK - 2, LAND_TICK + 10, t) * (1 - smoothstep(LAND_TICK + 12, LAND_TICK + 40, t));
    const crouch = airborne ? load + 0.5 * land : 0;
    const idle = airborne ? 0 : 0.18;
    const hipY = HIP - 0.26 * Math.max(crouch, idle);
    const lean = 0.2 * Math.max(crouch, idle * 0.6);

    // Upper body
    a.set(0, hipY, 0);
    b.set(0, hipY + TORSO * Math.cos(lean), -TORSO * Math.sin(lean));
    const shoulderY = b.y - 0.02 + 0.06 * smoothstep(40, IDEAL_TICK, t);
    const shoulderZ = b.z;
    place(this.torso, a, b);
    this.hips.position.set(0, hipY - 0.02, 0);
    this.head.position.set(0, b.y + 0.25, b.z - 0.03);

    // The ball in the hands
    heldBall(t, hands);
    a.set(0, hands.y - jump, -hands.f);
    if (shooting) {
      if (this.lastMode !== Mode.Shoot) this.ballOffset.subVectors(this.ballLocal, a);
      this.ballOffset.multiplyScalar(Math.exp(-20 * dt));
      this.ballLocal.copy(a).add(this.ballOffset);
    } else if (p.mode === Mode.Ready) {
      this.ballLocal.lerp(a, 1 - Math.exp(-14 * dt));
    } else if (p.mode === Mode.Wait) {
      // The next ball is passed in from the side during the last part of the wait.
      const k = 1 - Math.min(1, Math.max(0, (p.wait - alpha) / 18));
      const e = k * k * (3 - 2 * k);
      this.ballLocal.set(1.9 * (1 - e), 1.1 + 0.25 * Math.sin(k * Math.PI), -0.36 - 0.9 * (1 - e));
      this.ballVisible = k > 0;
    }
    if (p.mode === Mode.Follow) this.ballVisible = false;
    else if (p.mode !== Mode.Wait) this.ballVisible = true;
    this.lastMode = p.mode;

    // Hands: on the ball, then held high after the release, then down again.
    const follow = p.mode === Mode.Follow;
    const waiting = p.mode === Mode.Wait;
    if (follow) {
      const drop = smoothstep(LAND_TICK, LAND_TICK + 50, t);
      const flick = smoothstep(0, 10, t - Math.min(s.last.error + IDEAL_TICK, AUTO_RELEASE_TICK));
      a.set(0.08 + 0.2 * drop, 2.2 - 0.05 * flick - 1.15 * drop, -0.3 - 0.12 * flick + 0.15 * drop);
      b.set(-0.12 - 0.16 * drop, 2.12 - 1.07 * drop, -0.26 + 0.1 * drop);
    } else if (waiting && !this.ballVisible) {
      a.set(0.24, 1.08, -0.3);
      b.set(-0.24, 1.08, -0.3);
    } else {
      const under = smoothstep(18, 50, t);
      a.set(0.125 - 0.075 * under, this.ballLocal.y - 0.03 - 0.07 * under, this.ballLocal.z + 0.02 + 0.06 * under);
      b.set(-0.125, this.ballLocal.y - 0.01, this.ballLocal.z + 0.01);
      if (waiting) {
        a.x = 0.14;
        a.z = b.z = -0.36;
        a.y = b.y = 1.1;
      }
    }
    const grip = shooting ? 1 : 1 - Math.exp(-(follow ? 30 : 16) * dt);
    this.right.lerp(a, grip);
    this.left.lerp(b, grip);
    this.poseArm(this.arms[0], 0.21, shoulderY, shoulderZ, this.right, ELBOW_RIGHT);
    this.poseArm(this.arms[1], -0.21, shoulderY, shoulderZ, this.left, ELBOW_LEFT);

    // Legs: planted, or striding while moving to the next spot.
    const moved = Math.hypot(p.x - p.px, p.z - p.pz) * 120; // m/s
    const go = Math.min(1, moved / 2);
    this.stride += moved * dt * 3.4;
    const tuck = smoothstep(0, 0.12, jump) * 0.05;
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? 1 : -1;
      const phase = this.stride + (i === 0 ? 0 : Math.PI);
      const leg = i === 0 ? this.legs[0] : this.legs[1];
      a.set(side * 0.1, hipY - 0.04, 0);
      b.set(
        side * 0.15,
        0.07 + tuck + go * 0.16 * Math.max(0, Math.cos(phase)),
        (i === 0 ? -0.05 : 0.05) + tuck + go * 0.3 * Math.sin(phase),
      );
      solveJoint(a, b, THIGH, SHIN, KNEE);
      place(leg.upper, a, joint);
      place(leg.lower, joint, b);
      leg.tip.position.set(b.x, b.y - 0.012, b.z - 0.06);
      leg.tip.rotation.x = Math.PI / 2 + tuck * 9;
    }

    this.ball.copy(this.ballLocal);
    this.group.updateMatrixWorld();
    this.group.localToWorld(this.ball);
  }

  private poseArm(arm: Limb, x: number, y: number, z: number, hand: Vector3, hint: Vector3): void {
    a.set(x, y, z);
    b.copy(hand);
    solveJoint(a, b, UPPER_ARM, FOREARM, hint);
    place(arm.upper, a, joint);
    place(arm.lower, joint, b);
    arm.tip.position.copy(b);
  }
}

