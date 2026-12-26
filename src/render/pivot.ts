// A turn as a body makes it: it gathers speed, loses it again in time, and stops where it meant to.
// Something that closes on its mark by a share of what is left sets off at its fastest, which on a
// person looks like a jump from one picture to the next.

/** The longest step it is worked out in, in seconds, so that a slow phone turns people the same way. */
const STEP = 1 / 120;
/** Close to the mark it goes at so many times what is left a second. */
const CLOSE = 18;
/** It slows down at this share of what it could, which leaves something for a mark that moves. */
const BRAKE = 0.8;
/** Further round than this the short way may change sides. A turn that has begun carries on the way it is going. */
const FAR = 2.4;

/** An angle brought into the half turn either side of none. */
export function wrap(a: number): number {
  const b = (a + Math.PI) % (2 * Math.PI);
  return b < 0 ? b + Math.PI : b - Math.PI;
}

export class Pivot {
  /** Where it is, in radians, and how fast it is turning, in radians a second. */
  angle = 0;
  rate = 0;

  set(angle: number): void {
    this.angle = angle;
    this.rate = 0;
  }

  /** Turns towards `want` for `dt` seconds, at `most` radians a second or slower, changing its speed by at most `push` a second. `round` lets it carry on past the far side. */
  turn(want: number, most: number, push: number, dt: number, round = true): void {
    for (let left = dt; left > 1e-6; left -= STEP) {
      const h = Math.min(left, STEP);
      let off = wrap(want - this.angle);
      if (round && Math.abs(off) > FAR && off * this.rate < 0 && Math.abs(this.rate) > 1) off += off < 0 ? 2 * Math.PI : -2 * Math.PI;
      const far = Math.abs(off);
      const speed = Math.min(most, far * CLOSE, Math.sqrt(2 * BRAKE * push * far));
      const short = (off < 0 ? -speed : speed) - this.rate;
      this.rate += Math.max(-push * h, Math.min(push * h, short));
      this.angle += this.rate * h;
    }
  }
}
