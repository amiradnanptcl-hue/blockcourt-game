import { DynamicDrawUsage, Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from "three";
import type { BallPaint } from "../goals/looks";
import { BALLS, type GameState } from "../sim/state";
import { ballMaterial, ballShape, markMask } from "./ballSkin";

const ONE = new Vector3(1, 1, 1);
const HIDDEN = new Matrix4().makeScale(0, 0, 0);
const m = new Matrix4();
const pos = new Vector3();
const axis = new Vector3();
const turn = new Quaternion();

/** Every ball in one draw call: thrown, still bouncing, and in the hands. */
export class Balls {
  readonly group = new Group();
  private readonly skin = ballMaterial(markMask());
  private readonly mesh: InstancedMesh;
  private readonly spin: Quaternion[] = [];
  private readonly heldSpin = new Quaternion();

  constructor() {
    this.mesh = new InstancedMesh(ballShape(), this.skin, BALLS + 1);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    for (let i = 0; i < BALLS; i++) this.spin.push(new Quaternion());
    for (let i = 0; i <= BALLS; i++) this.mesh.setMatrixAt(i, HIDDEN);
    this.group.add(this.mesh);
  }

  /** All of them look like this from now on. */
  wear(paint: BallPaint): void {
    this.skin.wear(paint);
  }

  update(s: GameState, alpha: number, dt: number, held: Vector3 | null): void {
    for (let i = 0; i < BALLS; i++) {
      const b = s.balls[i];
      const q = this.spin[i];
      if (!b?.live || !q) {
        this.mesh.setMatrixAt(i, HIDDEN);
        continue;
      }
      pos.set(b.px + (b.x - b.px) * alpha, b.py + (b.y - b.py) * alpha, b.pz + (b.z - b.pz) * alpha);
      axis.set(b.wx, b.wy, b.wz);
      const speed = axis.length();
      if (speed > 1e-4) q.premultiply(turn.setFromAxisAngle(axis.multiplyScalar(1 / speed), speed * dt)).normalize();
      this.mesh.setMatrixAt(i, m.compose(pos, q, ONE));
    }
    this.mesh.setMatrixAt(BALLS, held ? m.compose(held, this.heldSpin, ONE) : HIDDEN);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
