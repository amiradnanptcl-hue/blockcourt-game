// How the picture of an online match keeps time.
//
// Both phones draw the present by the server's clock. But a phone can only run so far past
// what is final, and on a long or uneven line the word on that comes too late: the picture
// would stand still until it is there, and then jump, dozens of times a second. So the phone
// notes how late the word is at worst, and keeps just that much behind the clock. Then
// the picture runs evenly. While the line leaves room it is not behind at all.
import { SIM_HZ } from "../sim/constants";

/** The picture is hurried on or held back by no more than this part of its pace, which nobody sees. */
const STEER = 0.04;
/** Room to keep between the picture and where it would have to stand still, in steps. */
const KEEP = 1;
/** Word that comes later than this, in steps, is a break in the line and nothing to get used to. */
const MOST = 14;
/** Further than this from where it should be, in steps, the picture goes there at once. */
const FAR = 10;
/** The line is judged anew this often, in steps, and the picture then comes this much nearer to the clock, if it can. */
const LOOK_EVERY = 3 * SIM_HZ;
const NEARER = 1.5;

export class Pace {
  /** Where the picture is, in steps: the whole part has been run, and the fraction is how far it is towards the next. */
  at = -Infinity;
  /** How far behind the server's clock it is meant to be, in steps. */
  back = 0;

  private last = 0;
  /** Where the picture had to stop, as of the last frame, and how far behind the clock it would have had to be not to come near that. */
  private top = 0;
  private late = 0;
  /** The most of those since the line was last judged, and when that was. */
  private worst = -Infinity;
  private looked = 0;

  /** `now` is this phone's clock in milliseconds, `clock` the server's in steps, and `top` what the picture has to stay short of. */
  next(now: number, clock: number, top: number): number {
    const gone = ((now - this.last) * SIM_HZ) / 1000;
    this.last = now;

    if (top !== this.top) {
      // Word has come. How late it was shows in the frame before.
      if (this.late <= MOST) {
        if (this.late > this.back) this.back = this.late;
        if (this.late > this.worst) this.worst = this.late;
      }
      this.top = top;
    }
    this.late = clock - top + KEEP;

    if (clock - this.looked > LOOK_EVERY || clock < this.looked) {
      const spare = this.back - this.worst;
      if (spare > 0) this.back = Math.max(0, this.back - Math.min(spare, NEARER));
      this.worst = -Infinity;
      this.looked = clock;
    }

    const off = clock - this.back - (this.at + gone);
    if (Math.abs(off) > FAR) this.at = clock - this.back;
    else this.at += gone + Math.max(-STEER * gone, Math.min(off, STEER * gone));
    if (this.at >= top) this.at = top - 0.001;
    return this.at;
  }
}
