// Something loose on a moving body: the hem of a pair of shorts, the front of a vest, the ends of
// braids. It is a weight on a spring that follows the place it is sewn to. When the body sets off it
// is left behind, and when the body stops it swings past. One weight stands for the whole hem, and
// the shader fades the swing out towards where the cloth is held (shirt.ts).
import { Vector3 } from "three";

/** Longer than this between two frames is a stall, not a movement, and the swing is worked out in steps no longer than the second. */
const LONGEST = 0.1;
const STEP = 1 / 60;

export class Sway {
  /** How far it hangs from where it would hang if everything stood still, in metres, the world's way round. */
  readonly off = new Vector3();
  private readonly at = new Vector3();
  private readonly speed = new Vector3();
  private readonly was = new Vector3();
  private fresh = true;
  private readonly pull: number;
  private readonly drag: number;

  /** `beat` is how many times a second it swings, `settle` how soon it stops (1 is at once, 0 never) and `reach` the furthest it goes, in metres. */
  constructor(
    beat: number,
    settle: number,
    private readonly reach: number,
  ) {
    const w = 2 * Math.PI * beat;
    this.pull = w * w;
    this.drag = 2 * settle * w;
  }

  /** Hangs still from wherever it is next told to follow. */
  reset(): void {
    this.fresh = true;
  }

  /** Follows its place on the body, which has got to `anchor` after `dt` seconds. */
  follow(anchor: Vector3, dt: number): void {
    if (this.fresh || dt > LONGEST) {
      this.fresh = false;
      this.at.copy(anchor);
      this.was.copy(anchor);
      this.speed.set(0, 0, 0);
      this.off.set(0, 0, 0);
      return;
    }
    if (dt <= 0) return;
    const { at, speed, was, off } = this;
    const steps = Math.ceil(dt / STEP - 1e-6);
    const h = dt / steps;
    for (let i = 1; i <= steps; i++) {
      // Between two frames its place on the body moves in a straight line.
      const t = i / steps;
      const x = was.x + (anchor.x - was.x) * t;
      const y = was.y + (anchor.y - was.y) * t;
      const z = was.z + (anchor.z - was.z) * t;
      speed.x += (this.pull * (x - at.x) - this.drag * speed.x) * h;
      speed.y += (this.pull * (y - at.y) - this.drag * speed.y) * h;
      speed.z += (this.pull * (z - at.z) - this.drag * speed.z) * h;
      at.addScaledVector(speed, h);
      off.set(at.x - x, at.y - y, at.z - z);
      const far = off.length();
      if (far > this.reach) {
        off.multiplyScalar(this.reach / far);
        at.set(x + off.x, y + off.y, z + off.z);
      }
    }
    was.copy(anchor);
  }
}
