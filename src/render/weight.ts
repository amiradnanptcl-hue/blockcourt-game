// The spring in a player's legs. A body that stops, turns on its heel or comes down from a jump goes on
// for a moment the way it was going, and the knees take that up: the hips go down and come up again. It
// leans into it too, and that takes a moment as well. The clips know nothing of it, because each was
// captured at one speed and on one level.
//
// It is for the eye only. The match has long decided where everybody is.

/** How fast the legs give and come back, in radians a second, and how soon it dies away: people land without bouncing. */
const SPRING = 15;
const DAMP = 0.8;
/** How far the hips go down for each m/s the body is still behind its own change of speed, and at most, in metres. */
const GIVE = 0.036;
const GIVE_MOST = 0.12;
/** How much of the speed somebody comes down with goes into the spring. It is stiffer than legs are in a landing, so a little more than all of it. */
const LANDING = 1.2;
const GRAVITY = 9.81;
/** Feet higher than this are off the floor, in metres. */
const OFF = 0.03;
/** How fast a body tips over, in radians a second, and how soon it dies away: hardly past where it is going. */
const TIP = 21;
const TIP_DAMP = 0.9;
/** The springs are worked out in steps no longer than this, in seconds, however seldom a phone draws. */
const STEP = 1 / 60;

export class Weight {
  /** How far down the hips are, in metres, on an athlete of full size. */
  down = 0;
  /** How far over the body leans, in radians, as the axis it does it about. */
  x = 0;
  z = 0;
  private rate = 0;
  private rx = 0;
  private rz = 0;
  /** How high the feet have been since they left the floor. */
  private top = 0;

  reset(): void {
    this.down = 0;
    this.rate = 0;
    this.top = 0;
    this.x = this.z = this.rx = this.rz = 0;
  }

  /** Leans the body towards this, given as the axis times the angle. */
  lean(x: number, z: number, dt: number): void {
    for (let left = dt; left > 1e-6; left -= STEP) {
      const h = Math.min(left, STEP);
      this.rx += ((x - this.x) * TIP * TIP - 2 * TIP_DAMP * TIP * this.rx) * h;
      this.rz += ((z - this.z) * TIP * TIP - 2 * TIP_DAMP * TIP * this.rz) * h;
      this.x += this.rx * h;
      this.z += this.rz * h;
    }
  }

  /**
   * `short` is how far the body is behind its own change of speed, in m/s. `feet` is how high the feet are off
   * the floor. `stance` is how far down the hips are kept in any case, for somebody who stands ready.
   */
  update(short: number, feet: number, stance: number, dt: number): number {
    const up = feet > OFF;
    if (up) this.top = Math.max(this.top, feet);
    else if (this.top > 0) {
      this.rate += LANDING * Math.sqrt(2 * GRAVITY * this.top);
      this.top = 0;
    }
    const wanted = up ? 0 : Math.min(GIVE_MOST, short * GIVE) + stance;
    for (let left = dt; left > 1e-6; left -= STEP) {
      const h = Math.min(left, STEP);
      this.rate += ((wanted - this.down) * SPRING * SPRING - 2 * DAMP * SPRING * this.rate) * h;
      this.down += this.rate * h;
      // Legs push the body up, and never pull the floor.
      if (this.down < 0) {
        this.down = 0;
        this.rate = Math.max(0, this.rate);
      }
    }
    return this.down;
  }
}
