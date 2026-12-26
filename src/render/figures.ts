// The players of a match as plain shapes: rounded limbs posed from the simulation. Every
// limb of every player is one instance of the same cylinder or the same ball, so the whole
// cast costs two draw calls however many are on court. They stand in until the
// motion-captured athlete has downloaded, and for good if it never does.
import { Color, CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, Matrix4, MeshStandardMaterial, SphereGeometry, Vector3 } from "three";
import { rise, timing } from "../sim/finish";
import { smoothstep } from "../sim/math";
import { Act, type Athlete, BallMode, type MatchState } from "../sim/match/state";
import { JUMP_END, leap } from "../sim/match/step";
import { JUMP_CROUCH } from "../sim/match/tuning";
import { TOSSED } from "./spin";

export interface Kit {
  shirt: string;
  shorts: string;
  skin: string;
  shoes: string;
}

const UPPER_ARM = 0.34;
const FOREARM = 0.34;
const THIGH = 0.48;
const SHIN = 0.48;
const HIP = 1.0;
const TORSO = 0.54;
const SHOULDER = 0.21;
const HIP_HALF = 0.1;

// Capsules of one figure, in the order their instances are stored.
const Part = { Torso: 0, Hips: 1, RightUpper: 2, RightFore: 3, LeftUpper: 4, LeftFore: 5, RightThigh: 6, RightShin: 7, LeftThigh: 8, LeftShin: 9 } as const;
const CAPSULES = 10;
// Each capsule has a ball at either end. After those come the head, two hands and two feet.
const HEAD = CAPSULES * 2;
const HANDS = HEAD + 1;
const FEET = HANDS + 2;
const BALLS = FEET + 2;

type KitPart = keyof Kit;
const CAPSULE_KIT: readonly KitPart[] = ["shirt", "shorts", "skin", "skin", "skin", "skin", "shorts", "skin", "shorts", "skin"];

interface Pose {
  crouch: number;
  lean: number;
  roll: number;
  stride: number;
  /** Hands, in the body's own terms: x to its right, y up, z ahead. */
  right: Vector3;
  left: Vector3;
  fresh: boolean;
}

// Scratch values, reused every frame.
const m = new Matrix4();
const ax = new Vector3();
const ay = new Vector3();
const az = new Vector3();
const dir = new Vector3();
const bend = new Vector3();
const a = new Vector3();
const b = new Vector3();
const j = new Vector3();
const wa = new Vector3();
const wb = new Vector3();
const wj = new Vector3();
const hip = new Vector3();
const chest = new Vector3();
const want = new Vector3();
const other = new Vector3();
const ballLocal = new Vector3();
const wantCopy = new Vector3();
const ELBOW_RIGHT = new Vector3(0.55, -1, -0.25);
const ELBOW_LEFT = new Vector3(-0.55, -1, -0.25);
const KNEE = new Vector3(0, 0.2, 1);

/** Finds the elbow or knee of a two-part limb. Pulls `end` in if it is out of reach. */
function solve(start: Vector3, end: Vector3, l1: number, l2: number, hint: Vector3, out: Vector3): void {
  dir.subVectors(end, start);
  const length = dir.length();
  if (length < 1e-5) dir.set(0, -1, 0);
  else dir.multiplyScalar(1 / length);
  const d = Math.min(Math.max(length, 0.05), l1 + l2 - 0.002);
  end.copy(start).addScaledVector(dir, d);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const reach = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  bend.copy(hint).addScaledVector(dir, -hint.dot(dir));
  if (bend.lengthSq() < 1e-6) bend.set(0, 0, 1).addScaledVector(dir, -dir.z);
  bend.normalize();
  out.copy(start).addScaledVector(dir, along).addScaledVector(bend, reach);
}

export class Figures {
  readonly group = new Group();
  private readonly limbs: InstancedMesh;
  private readonly joints: InstancedMesh;
  private readonly poses: Pose[] = [];
  private readonly heads: Vector3[] = [];
  // The body being posed: where it stands and which way it faces.
  private bx = 0;
  private by = 0;
  private bz = 0;
  private fx = 0;
  private fz = -1;
  private fig = 0;

  constructor(kits: readonly Kit[]) {
    const count = kits.length;
    const cloth = new MeshStandardMaterial({ roughness: 0.82, metalness: 0 });
    this.limbs = new InstancedMesh(new CylinderGeometry(1, 1, 1, 12, 1, true), cloth, count * CAPSULES);
    this.joints = new InstancedMesh(new SphereGeometry(1, 12, 8), cloth, count * BALLS);
    this.wear(kits);
    for (let i = 0; i < count; i++) {
      this.poses.push({ crouch: 0.2, lean: 0.1, roll: 0, stride: 0, right: new Vector3(), left: new Vector3(), fresh: true });
      this.heads.push(new Vector3());
    }
    for (const mesh of [this.limbs, this.joints]) {
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
    }
    this.group.add(this.limbs, this.joints);
  }

  /** Where the top of a player's head is, for anything that has to sit above it. */
  head(slot: number): Vector3 {
    return this.heads[slot] ?? this.heads[0] ?? want;
  }

  /** Forget the last match's poses, so nobody slides in from where they stood. */
  reset(): void {
    for (const pose of this.poses) pose.fresh = true;
  }

  /** Turns a point in the body's own terms into a point in the world. */
  private world(local: Vector3, out: Vector3): Vector3 {
    return out.set(
      this.bx - this.fz * local.x + this.fx * local.z,
      this.by + local.y,
      this.bz + this.fx * local.x + this.fz * local.z,
    );
  }

  /** A rounded limb between two points of the body. `rx` is its half width across the body, `rz` front to back. */
  private capsule(part: number, from: Vector3, to: Vector3, rx: number, rz: number): void {
    this.world(from, wa);
    this.world(to, wb);
    ay.subVectors(wb, wa);
    const length = ay.length();
    if (length < 1e-5) ay.set(0, 1, 0);
    else ay.multiplyScalar(1 / length);
    // Across the body where that makes sense, so a chest is wide and not deep.
    ax.set(-this.fz, 0, this.fx);
    ax.addScaledVector(ay, -ax.dot(ay));
    if (ax.lengthSq() < 1e-3) {
      ax.set(this.fx, 0, this.fz);
      ax.addScaledVector(ay, -ax.dot(ay));
    }
    ax.normalize();
    az.crossVectors(ax, ay);
    const mx = (wa.x + wb.x) / 2;
    const my = (wa.y + wb.y) / 2;
    const mz = (wa.z + wb.z) / 2;
    m.set(ax.x * rx, ay.x * length, az.x * rz, mx, ax.y * rx, ay.y * length, az.y * rz, my, ax.z * rx, ay.z * length, az.z * rz, mz, 0, 0, 0, 1);
    this.limbs.setMatrixAt(this.fig * CAPSULES + part, m);
    const cap = rx < rz ? rx : rz;
    const at = this.fig * BALLS + part * 2;
    m.set(ax.x * rx, ay.x * cap, az.x * rz, wa.x, ax.y * rx, ay.y * cap, az.y * rz, wa.y, ax.z * rx, ay.z * cap, az.z * rz, wa.z, 0, 0, 0, 1);
    this.joints.setMatrixAt(at, m);
    m.set(ax.x * rx, ay.x * cap, az.x * rz, wb.x, ax.y * rx, ay.y * cap, az.y * rz, wb.y, ax.z * rx, ay.z * cap, az.z * rz, wb.z, 0, 0, 0, 1);
    this.joints.setMatrixAt(at + 1, m);
  }

  /** A ball, squashed along the body's own axes. */
  private blob(slot: number, at: Vector3, sx: number, sy: number, sz: number): void {
    this.world(at, wj);
    // Right, up, and back: a right-handed set, so the faces keep their winding.
    m.set(-this.fz * sx, 0, -this.fx * sz, wj.x, 0, sy, 0, wj.y, this.fx * sx, 0, -this.fz * sz, wj.z, 0, 0, 0, 1);
    this.joints.setMatrixAt(this.fig * BALLS + slot, m);
  }

  private arm(upper: number, fore: number, hand: number, shoulderX: number, target: Vector3, hint: Vector3): void {
    a.set(chest.x + shoulderX, chest.y - 0.02, chest.z);
    b.copy(target);
    solve(a, b, UPPER_ARM, FOREARM, hint, j);
    wantCopy.copy(b);
    this.capsule(upper, a, j, 0.052, 0.052);
    this.capsule(fore, j, wantCopy, 0.043, 0.043);
    this.blob(hand, wantCopy, 0.058, 0.058, 0.058);
  }

  /** Puts every player in their kit. Called again when the teams change strips. */
  wear(kits: readonly Kit[]): void {
    const colour = new Color();
    for (let i = 0; i < kits.length; i++) {
      const kit = kits[i];
      if (!kit) continue;
      for (let part = 0; part < CAPSULES; part++) {
        colour.set(kit[CAPSULE_KIT[part] ?? "skin"]);
        this.limbs.setColorAt(i * CAPSULES + part, colour);
        this.joints.setColorAt(i * BALLS + part * 2, colour);
        this.joints.setColorAt(i * BALLS + part * 2 + 1, colour);
      }
      colour.set(kit.skin);
      for (let k = HEAD; k < FEET; k++) this.joints.setColorAt(i * BALLS + k, colour);
      colour.set(kit.shoes);
      for (let k = FEET; k < BALLS; k++) this.joints.setColorAt(i * BALLS + k, colour);
    }
    if (this.limbs.instanceColor) this.limbs.instanceColor.needsUpdate = true;
    if (this.joints.instanceColor) this.joints.instanceColor.needsUpdate = true;
  }

  /** `ball` is where the ball is drawn this frame. `dt` is in seconds. */
  update(s: MatchState, alpha: number, dt: number, ball: Vector3): void {
    for (let i = 0; i < this.poses.length; i++) {
      const p = s.players[i];
      const pose = this.poses[i];
      if (p && pose) this.pose(s, i, p, pose, alpha, dt, ball);
    }
    this.limbs.instanceMatrix.needsUpdate = true;
    this.joints.instanceMatrix.needsUpdate = true;
  }

  private pose(s: MatchState, i: number, p: Athlete, pose: Pose, alpha: number, dt: number, ball: Vector3): void {
    // A ball still being thrown to somebody is not theirs yet.
    const has = s.ballMode === BallMode.Held && s.holder === i && s.catchT <= TOSSED;
    // Only the team without the ball stands like a defender.
    const guarding = s.ballMode === BallMode.Held && s.holder >= 0 && s.players[s.holder]?.team !== p.team;
    // The one a pass is meant for puts its hands out to it.
    const catching = p.act === Act.Free && ((s.ballMode === BallMode.Pass && s.passTo === i) || (s.ballMode === BallMode.Held && s.holder === i && !has));
    // Drawn time runs between the last step and this one, like everything else.
    const t = p.act === Act.Free || p.act === Act.Stun ? 0 : Math.max(0, p.t - 1 + alpha);
    const jump = p.act === Act.Shoot ? rise(p.kind, t) : p.act === Act.Jump ? leap(t) : 0;
    this.fig = i;
    this.bx = p.px + (p.x - p.px) * alpha;
    this.by = jump;
    this.bz = p.pz + (p.z - p.pz) * alpha;
    this.fx = p.fx;
    this.fz = p.fz;

    // How fast it is going, and which way in its own terms.
    const dx = (p.x - p.px) * 120;
    const dz = (p.z - p.pz) * 120;
    const speed = Math.sqrt(dx * dx + dz * dz);
    const sideways = speed > 0.2 ? (-p.fz * dx + p.fx * dz) / speed : 0;
    const forwards = speed > 0.2 ? (p.fx * dx + p.fz * dz) / speed : 1;
    const go = Math.min(1, speed / 2.6);
    pose.stride += speed * dt * 3.4;

    let crouch = 0.18 + 0.1 * go;
    let lean = 0.1 + 0.2 * go * forwards;
    let wide = 0.16;
    if (p.act === Act.Shoot) {
      const clock = timing(p.kind);
      const load = smoothstep(0, 20, t) * (1 - smoothstep(22, clock.takeoff, t));
      const land = smoothstep(clock.land - 2, clock.land + 6, t);
      crouch = Math.max(load, 0.55 * land);
      lean = 0.06 + 0.16 * load;
    } else if (p.act === Act.Up) {
      crouch = 0.4;
      lean = 0.08;
      wide = 0.27;
    } else if (p.act === Act.Jump) {
      crouch = t < JUMP_CROUCH ? 0.8 : jump > 0 ? 0 : 0.5 * (1 - smoothstep(JUMP_END - 10, JUMP_END, t));
      lean = 0.03;
    } else if (p.act === Act.Reach) {
      crouch = 0.5;
      lean = 0.5;
      wide = 0.26;
    } else if (p.act === Act.Stun) {
      crouch = 0.36;
      lean = -0.1 + 0.16 * Math.sin((s.tick + alpha) * 0.11);
      wide = 0.22;
    } else if (has) crouch = 0.3 + 0.08 * go;
    else if (guarding) {
      crouch = 0.36;
      wide = 0.25;
    }
    const ease = pose.fresh ? 1 : 1 - Math.exp(-20 * dt);
    pose.crouch += (crouch - pose.crouch) * ease;
    pose.lean += (lean - pose.lean) * ease;
    pose.roll += (0.14 * go * sideways - pose.roll) * ease;

    // Body
    const hipY = HIP - 0.3 * pose.crouch;
    hip.set(0, hipY, 0);
    chest.set(TORSO * Math.sin(pose.roll), hipY + TORSO * Math.cos(pose.lean) * Math.cos(pose.roll), TORSO * Math.sin(pose.lean));
    a.set(0, hipY + 0.06, 0);
    b.set(chest.x, chest.y - 0.06, chest.z);
    this.capsule(Part.Torso, a, b, 0.198, 0.132);
    a.set(0, hipY - 0.1, 0);
    b.set(0, hipY + 0.02, 0);
    this.capsule(Part.Hips, a, b, 0.21, 0.15);
    a.set(chest.x * 1.25, chest.y + 0.26, chest.z * 1.2 + 0.02);
    this.blob(HEAD, a, 0.11, 0.134, 0.12);
    this.world(a, wj);
    this.heads[i]?.set(wj.x, wj.y + 0.16, wj.z);

    // Hands
    ballLocal.set(
      -p.fz * (ball.x - this.bx) + p.fx * (ball.z - this.bz),
      ball.y - this.by,
      p.fx * (ball.x - this.bx) + p.fz * (ball.z - this.bz),
    );
    let grip = 16;
    if (has && p.act === Act.Shoot) {
      want.set(ballLocal.x + 0.07, ballLocal.y - 0.06, ballLocal.z - 0.07);
      other.set(ballLocal.x - 0.125, ballLocal.y - 0.01, ballLocal.z);
      grip = 60;
    } else if (has && p.act === Act.Jump) {
      want.set(ballLocal.x + 0.11, ballLocal.y, ballLocal.z);
      other.set(ballLocal.x - 0.11, ballLocal.y, ballLocal.z);
      grip = 60;
    } else if (has) {
      // One hand rides the ball down and up. The other stays out to keep a defender off.
      const y = Math.max(ballLocal.y + 0.1, 0.8);
      if (ballLocal.x >= 0) {
        want.set(ballLocal.x, y, ballLocal.z);
        other.set(-0.34, 1.12, 0.3);
      } else {
        other.set(ballLocal.x, y, ballLocal.z);
        want.set(0.34, 1.12, 0.3);
      }
      grip = 45;
    } else if (p.act === Act.Shoot) {
      // The follow-through: the shooting hand stays up until the feet are down.
      want.set(0.08, 2.18, 0.34);
      other.set(-0.13, 2.02, 0.2);
      grip = 30;
    } else if (p.act === Act.Up) {
      // Hands up, the higher one on the ball's side.
      if (ballLocal.x >= 0) {
        want.set(0.22, 2.1, 0.22);
        other.set(-0.34, 1.7, 0.26);
      } else {
        want.set(0.34, 1.7, 0.26);
        other.set(-0.22, 2.1, 0.22);
      }
      grip = 22;
    } else if (p.act === Act.Jump) {
      const tilt = Math.max(-0.3, Math.min(0.3, ballLocal.x * 0.3));
      want.set(0.15 + tilt, 2.3, 0.14);
      other.set(-0.15 + tilt, 2.3, 0.14);
      grip = 30;
    } else if (p.act === Act.Reach) {
      if (ballLocal.x >= 0) {
        want.copy(ballLocal);
        other.set(-0.3, 0.95, -0.25);
      } else {
        other.copy(ballLocal);
        want.set(0.3, 0.95, -0.25);
      }
      grip = 60;
    } else if (p.act === Act.Stun) {
      const wobble = 0.16 * Math.sin((s.tick + alpha) * 0.14);
      want.set(0.56, 1.3 + wobble, -0.08);
      other.set(-0.56, 1.3 - wobble, -0.08);
    } else if (catching) {
      // Out in front until the ball is close, then onto it.
      if (ballLocal.x * ballLocal.x + ballLocal.z * ballLocal.z < 1.2) {
        want.set(ballLocal.x + 0.11, ballLocal.y, ballLocal.z);
        other.set(ballLocal.x - 0.11, ballLocal.y, ballLocal.z);
        grip = 40;
      } else {
        want.set(0.16, 1.28, 0.4);
        other.set(-0.16, 1.28, 0.4);
      }
    } else if (guarding) {
      want.set(0.52, 1.02, 0.22);
      other.set(-0.52, 1.02, 0.22);
    } else {
      const swing = Math.sin(pose.stride) * go;
      want.set(0.27, 1.0 + 0.05 * go, 0.08 - 0.26 * swing);
      other.set(-0.27, 1.0 + 0.05 * go, 0.08 + 0.26 * swing);
    }
    const hold = pose.fresh ? 1 : 1 - Math.exp(-grip * dt);
    pose.right.lerp(want, hold);
    pose.left.lerp(other, hold);
    pose.fresh = false;
    this.arm(Part.RightUpper, Part.RightFore, HANDS, SHOULDER, pose.right, ELBOW_RIGHT);
    this.arm(Part.LeftUpper, Part.LeftFore, HANDS + 1, -SHOULDER, pose.left, ELBOW_LEFT);

    // Legs: planted, or stepping the way the body is going.
    const tuck = smoothstep(0, 0.12, jump) * 0.06;
    for (let k = 0; k < 2; k++) {
      const side = k === 0 ? 1 : -1;
      const phase = pose.stride + (k === 0 ? 0 : Math.PI);
      const swing = Math.sin(phase) * go;
      a.set(side * HIP_HALF, hipY - 0.04, 0);
      b.set(
        side * wide + 0.3 * swing * sideways,
        0.07 + tuck + go * 0.16 * Math.max(0, Math.cos(phase)),
        side * 0.04 + tuck + 0.32 * swing * forwards,
      );
      solve(a, b, THIGH, SHIN, KNEE, j);
      wantCopy.copy(b);
      this.capsule(k === 0 ? Part.RightThigh : Part.LeftThigh, a, j, 0.088, 0.088);
      this.capsule(k === 0 ? Part.RightShin : Part.LeftShin, j, wantCopy, 0.056, 0.056);
      wantCopy.y -= 0.02;
      wantCopy.z += 0.07;
      this.blob(FEET + k, wantCopy, 0.058, 0.05, 0.125);
    }
  }
}
