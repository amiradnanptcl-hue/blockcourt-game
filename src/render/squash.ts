// The give in the ball. A ball that comes down at six metres a second is a couple of centimetres
// flatter for a moment, and round again before it is out of the way. At full speed that is one
// picture, felt more than seen. A replay goes slowly enough to show it.
import { Matrix4, Quaternion, Vector3 } from "three";

/** How much flatter the ball is for each metre a second it is hit at, as a share of its height, and at the most. */
const GIVE = 0.016;
const MOST = 0.15;
/** A hit softer than this, in metres a second, is a touch. */
const TOUCH = 1.2;
/** How long it is out of shape, in seconds. */
const FOR = 0.055;
/** How much wider it gets for how much flatter. */
const BULGE = 0.42;

export class Squash {
  private readonly way = new Vector3(0, 1, 0);
  private much = 0;
  private t = FOR;

  get on(): boolean {
    return this.much > 0 && this.t < FOR;
  }

  /** The ball is hit along (x, y, z), one long, at `speed`. */
  hit(x: number, y: number, z: number, speed: number): void {
    if (speed < TOUCH) return;
    this.way.set(x, y, z);
    this.much = Math.min(MOST, GIVE * speed);
    this.t = 0;
  }

  reset(): void {
    this.t = FOR;
  }

  update(dt: number): void {
    this.t += dt;
  }

  /** Writes the shape of a ball that has turned by `turn`: the turn first, and then the give, which is the way of the hit and not of the ball. */
  shape(out: Matrix4, turn: Quaternion): void {
    out.makeRotationFromQuaternion(turn);
    if (!this.on) return;
    const left = Math.cos((this.t / FOR) * (Math.PI / 2));
    const flat = this.much * left * left;
    const wide = 1 + flat * BULGE;
    const less = 1 - flat - wide;
    const { x, y, z } = this.way;
    const e = out.elements;
    for (let c = 0; c < 12; c += 4) {
      const a = e[c] as number;
      const b = e[c + 1] as number;
      const d = e[c + 2] as number;
      const along = less * (a * x + b * y + d * z);
      e[c] = a * wide + along * x;
      e[c + 1] = b * wide + along * y;
      e[c + 2] = d * wide + along * z;
    }
  }
}
