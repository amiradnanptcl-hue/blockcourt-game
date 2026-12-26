// The proof's basketballs, all in one draw call. Whoever has a ball writes where it is into
// its slot; `sync` sends the lot to the graphics chip.
import { DynamicDrawUsage, InstancedMesh, Matrix4, Quaternion, Vector3 } from "three";
import { ballMaterial, ballShape, markMask } from "../render/ballSkin";

export interface BallSlot {
  readonly at: Vector3;
  readonly turn: Quaternion;
  shown: boolean;
}

const ONE = new Vector3(1, 1, 1);
const HIDDEN = new Matrix4().makeScale(0, 0, 0);
const m = new Matrix4();

export class BallSet {
  readonly mesh: InstancedMesh;
  readonly slots: BallSlot[] = [];

  constructor(count: number) {
    this.mesh = new InstancedMesh(ballShape(), ballMaterial(markMask()), count);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    for (let i = 0; i < count; i++) this.slots.push({ at: new Vector3(), turn: new Quaternion(), shown: false });
    this.sync();
  }

  sync(): void {
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]!;
      this.mesh.setMatrixAt(i, s.shown ? m.compose(s.at, s.turn, ONE) : HIDDEN);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
