// The ring is hinged at the board on a spring. It shakes when the ball hits it, bends under a
// player who hangs on it, and springs back when they let go. The stand behind it is steel, and long:
// it dips with them, and swings when they let go. Looks only: what the ball does off the ring is the
// simulation's.

/** How fast it shakes, in radians a second, and how fast that dies away. */
const SHAKE = 62;
const DIES = 7;
/** How far the ball can shake it, in radians, and how much of that a metre a second is worth. */
const SHAKE_MOST = 0.055;
const SHAKE_PER = 0.012;
/** How far it bends under a player's weight, and how fast it gets there. */
const BENT = 0.12;
const BENDS = 30;
/** How fast a stand swings on its foot, in radians a second, and how fast that dies away. */
const SWINGS = 21;
const CALMS = 2.2;
/** The longest step it is worked out in, in seconds: a spring this stiff goes wrong in longer ones. */
const STEP = 1 / 480;

export class RingSpring {
  /** How far the front of the ring is down, in radians. */
  angle = 0;
  private speed = 0;
  /** Seconds for which there is still a player on it. */
  private held = 0;

  /** The ball hit it with this speed, in metres a second. */
  hit(speed: number): void {
    this.speed += Math.min(SHAKE_MOST, speed * SHAKE_PER) * SHAKE;
  }

  /** A player hangs on it for so many seconds. */
  hang(seconds: number): void {
    this.held = seconds;
  }

  update(dt: number): void {
    if (this.held <= 0 && Math.abs(this.angle) < 0.0005 && Math.abs(this.speed) < 0.03) {
      this.angle = this.speed = 0;
      return;
    }
    // A long pause is not worth catching up on.
    for (let left = Math.min(dt, 0.25); left > 1e-6; left -= STEP) {
      const h = Math.min(STEP, left);
      const on = this.held > 0;
      this.held -= h;
      const pull = on ? -BENDS * BENDS * (this.angle - BENT) - 2 * BENDS * this.speed : -SHAKE * SHAKE * this.angle - 2 * DIES * this.speed;
      this.speed += pull * h;
      this.angle += this.speed * h;
    }
  }
}

export class StandSpring {
  /** How far it is tipped towards the court, in radians. */
  angle = 0;
  private speed = 0;
  /** Seconds for which there is still a player on it. */
  private held = 0;

  /** `dips` is how far it would tip under a player's weight if they hung on it for good. They come down on it at once, so it goes further. */
  constructor(private readonly dips: number) {}

  /** A player hangs on it for so many seconds. */
  hang(seconds: number): void {
    this.held = seconds;
  }

  update(dt: number): void {
    if (this.held <= 0 && Math.abs(this.angle) < 0.0002 && Math.abs(this.speed) < 0.004) {
      this.angle = this.speed = 0;
      return;
    }
    for (let left = Math.min(dt, 0.25); left > 1e-6; left -= STEP) {
      const h = Math.min(STEP, left);
      const to = this.held > 0 ? this.dips : 0;
      this.held -= h;
      this.speed += (-SWINGS * SWINGS * (this.angle - to) - 2 * CALMS * this.speed) * h;
      this.angle += this.speed * h;
    }
  }
}
