// Where the ball is drawn. In the air that is exactly where the match has it. In a hand the match's
// path has corners that no hand makes: a catch brings the ball in at one speed and stops it dead, a
// throw sends it off at full speed at once, and a body that turns takes the ball round with it in a
// step. Each corner is taken up here. The drawn ball carries on as it was going, and is brought onto
// the hand's own path in about a tenth of a second. Between corners there is nothing to bring back,
// so a dribble is drawn where it is played: on the floor when it is on the floor, and in the hand
// when it is in the hand.
import { Vector3 } from "three";
import { BALL_RADIUS, DT, GRAVITY } from "../sim/constants";
import { BallMode, MatchPhase, type MatchState } from "../sim/match/state";

/** How hard the drawn ball is pulled back onto its path, per second. */
const PULL = 30;
/** The hardest a hand moves a ball it carries, in metres a second for each second. A change of speed beyond that is a corner. */
const CARRIED = 60;
/** Nearer the floor than this, in metres and in seconds of a fast ball's fall, a change of speed is a bounce. */
const NEAR_FLOOR = 0.05;
const FALL = 7;
/** A throw is under way for this long after the match lets go of the ball, in seconds: a picture can fall in the middle of it. */
const LET_GO = 0.035;
/** Further than this from one picture to the next, in metres, and the ball has been put somewhere else. */
const PUT = 1.5;

export class BallPath {
  private readonly at = new Vector3();
  /** Where the hand or the air had the ball in the last picture, and how fast it was taking it. */
  private readonly path = new Vector3();
  private readonly speed = new Vector3();
  /** From there to the drawn ball, and how fast that changes. */
  private readonly off = new Vector3();
  private readonly drift = new Vector3();
  /** The step at which the match has the ball all the way in the hand, and how long that takes it. */
  private home = -1;
  private taking = 0;
  /** Seconds since it was last in a hand. */
  private gone = 9;
  private fresh = true;

  /** The picture is about to be of another moment. */
  reset(): void {
    this.fresh = true;
  }

  /** The share of its way to the hand that a ball being taken still has to go, `left` steps before it is there. */
  private short(left: number): number {
    return left > 0 && left <= this.taking ? left / this.taking : 0;
  }

  /** Where to draw the ball `dt` seconds after the last picture. The vector is used again. */
  update(s: MatchState, alpha: number, dt: number): Vector3 {
    const { at, path, speed, off, drift } = this;
    if (!this.fresh && dt <= 0) return at;
    const b = s.ball;
    let x = b.px + (b.x - b.px) * alpha;
    let y = b.py + (b.y - b.py) * alpha;
    let z = b.pz + (b.z - b.pz) * alpha;
    const held = s.ballMode === BallMode.Held;
    this.gone = held ? 0 : this.gone + dt;

    // A hand is taking it. The match moves it there along a line of its own, which is left out:
    // what is followed is the hand.
    let taken = false;
    if (!held || s.phase === MatchPhase.Reset) this.home = -1;
    else if (s.catchT > 0 && s.catchT < s.catchN) {
      const home = s.tick + s.catchT;
      taken = home !== this.home;
      this.home = home;
      this.taking = s.catchN;
    }
    if (this.home >= s.tick) {
      const left = this.home - s.tick;
      const share = this.short(left + 1) * (1 - alpha) + this.short(left) * alpha;
      x -= s.gapX * share;
      y -= s.gapY * share + (GRAVITY * DT * DT * share * (1 - share) * this.taking * this.taking) / 2;
      z -= s.gapZ * share;
    }

    const mx = x - path.x;
    const my = y - path.y;
    const mz = z - path.z;
    if (this.fresh || mx * mx + my * my + mz * mz > PUT * PUT) {
      speed.set(b.vx, held ? 0 : b.vy, b.vz);
      off.set(0, 0, 0);
      drift.set(0, 0, 0);
    } else if (taken) {
      // From here it is the hand's, wherever the hand is. It keeps the speed it came with.
      const holder = s.players[s.holder];
      drift.add(speed);
      off.set(at.x + drift.x * dt - x, at.y + drift.y * dt - y, at.z + drift.z * dt - z);
      speed.set(holder?.vx ?? 0, 0, holder?.vz ?? 0);
      drift.sub(speed);
    } else {
      // What is left of the last corner dies away without a swing.
      const fade = Math.exp(-PULL * dt);
      const bx = drift.x + PULL * off.x;
      const by = drift.y + PULL * off.y;
      const bz = drift.z + PULL * off.z;
      off.set((off.x + bx * dt) * fade, (off.y + by * dt) * fade, (off.z + bz * dt) * fade);
      drift.set((drift.x - PULL * bx * dt) * fade, (drift.y - PULL * by * dt) * fade, (drift.z - PULL * bz * dt) * fade);

      const kx = mx / dt - speed.x;
      const ky = my / dt - speed.y;
      const kz = mz / dt - speed.z;
      speed.set(mx / dt, my / dt, mz / dt);
      const kick = Math.sqrt(kx * kx + ky * ky + kz * kz);
      // In a dribble the floor turns the ball round, as hard as it likes. A ball that has just been let go was thrown.
      const bounced = held && Math.min(y, path.y) < BALL_RADIUS + NEAR_FLOOR + FALL * dt;
      if (this.gone < LET_GO && !bounced && kick > CARRIED * dt) {
        const share = 1 - (CARRIED * dt) / kick;
        drift.x -= kx * share;
        drift.y -= ky * share;
        drift.z -= kz * share;
        off.x -= kx * share * dt;
        off.y -= ky * share * dt;
        off.z -= kz * share * dt;
      }
    }
    path.set(x, y, z);
    this.fresh = false;
    at.set(x + off.x, Math.max(BALL_RADIUS, y + off.y), z + off.z);
    return at;
  }
}
