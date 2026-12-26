// Feet that stand still while they are down.
//
// The match carries a body over the floor at whatever speed the play asks for, and the clips under it
// were each captured at one. Wherever the two do not agree, setting off, stopping, sliding across in
// front of somebody, both feet used to skate. So a foot that is down is left on its spot, and the leg
// is bent to it, until the clip picks it up or the body has gone too far from it. Then it takes a step:
// off the floor, and down again a little ahead of where the clip has it.
//
// It is for the eye only. Nothing here says where anybody is.

/** A foot goes no further than this from where the clip has it before it takes a step, in metres, and in no case further than the second. */
const MOST = 0.17;
const HARD = 0.32;
/** A step takes this long, in seconds, for somebody hardly moving and for somebody about to run, and lifts the foot so high, in metres. */
const STEP = 0.18;
const STEP_FAST = 0.13;
const LIFT = 0.045;
/** Two feet this close to being as far out as one another, in metres: the one in front goes first. */
const EVEN = 0.02;
/** It comes down ahead of where the clip has it by as far as the body goes in so many seconds, and at most so many metres. */
const LEAD = 0.085;
const LEAD_MOST = 0.13;
/** How fast it closes on that, as a share of what is left a second, and how fast it is picked up and put down. */
const CLOSE = 16;
const PICK = 40;
/** The clip has a foot standing when it goes slower than so many m/s and a share of the body's own speed, and on its way when it goes so much faster than the body. */
const CALM = 0.25;
const CALM_SHARE = 0.45;
const BUSY = 0.35;
/** Lower than this it is on the floor, higher than the second the clip has picked it up, and from higher than the third nobody can put it down, in metres. */
const LOW = 0.03;
const HIGH = 0.04;
const LEAPS = 0.1;
/** Below this speed, in m/s, one foot stays down until the other is. Above it people run, and both are off the floor for a moment. */
const RUNS = 2.3;
/** Somebody who has stood still for so many seconds puts a foot right that is further out than so many metres. */
const SETTLED = 0.3;
const RIGHT = 0.055;
/** Nobody goes this fast, in m/s: the body has been put somewhere else. */
const JUMP = 25;

class Foot {
  /** How far from where the clip has it, and how much higher, in metres. */
  ox = 0;
  oz = 0;
  lift = 0;
  /** Whether it stands, on which spot, and how long it has stood or been on its way, in seconds. */
  down = false;
  x = 0;
  z = 0;
  stood = 0;
  gone = 0;
  /** Whether it is taking a step of its own, and not one of the clip's. */
  own = false;
  /** Where the clip had it a picture ago, where it was drawn, and how fast the clip moves it. */
  ax = 0;
  az = 0;
  dx = 0;
  dz = 0;
  pace = 0;

  /** Puts it where the clip has it. */
  set(x: number, y: number, z: number): void {
    this.ox = this.oz = this.lift = this.pace = 0;
    this.stood = this.gone = 1;
    this.down = y < LOW;
    this.own = false;
    this.x = this.ax = this.dx = x;
    this.z = this.az = this.dz = z;
  }
}

export class Footing {
  readonly l = new Foot();
  readonly r = new Foot();
  private fresh = true;

  reset(): void {
    this.fresh = true;
  }

  /**
   * Where the clips have the two feet, in the world, with `y` how high over the floor they are, how fast the body
   * goes, and whether it is off the floor. Then `l` and `r` say how far from there each is to be drawn.
   */
  update(lx: number, ly: number, lz: number, rx: number, ry: number, rz: number, vx: number, vz: number, air: boolean, dt: number): void {
    const { l, r } = this;
    const far = Math.max(Math.hypot(lx - l.ax, lz - l.az), Math.hypot(rx - r.ax, rz - r.az));
    if (this.fresh || far > JUMP * Math.max(dt, 1 / 60)) {
      this.fresh = false;
      l.set(lx, ly, lz);
      r.set(rx, ry, rz);
      return;
    }
    // The next to step is the one that is further out. From a standstill it is the one in front, so that the legs do not cross.
    const left = Math.hypot(l.x - lx, l.z - lz);
    const right = Math.hypot(r.x - rx, r.z - rz);
    const first = Math.abs(left - right) < EVEN ? (lx - rx) * vx + (lz - rz) * vz >= 0 : left > right;
    const out = Math.max(left, right);
    if (first) {
      this.move(l, r, lx, ly, lz, vx, vz, out, air, dt);
      this.move(r, l, rx, ry, rz, vx, vz, 0, air, dt);
    } else {
      this.move(r, l, rx, ry, rz, vx, vz, out, air, dt);
      this.move(l, r, lx, ly, lz, vx, vz, 0, air, dt);
    }
  }

  /** `most` is how far out the further of the two is, for the one whose turn it is to step, and 0 for the other. */
  private move(f: Foot, other: Foot, x: number, y: number, z: number, vx: number, vz: number, most: number, air: boolean, dt: number): void {
    const body = Math.hypot(vx, vz);
    const step = STEP + (STEP_FAST - STEP) * Math.min(1, body / RUNS);
    if (dt > 0) f.pace += (Math.hypot(x - f.ax, z - f.az) / dt - f.pace) * (1 - Math.exp(-45 * dt));
    f.ax = x;
    f.az = z;
    if (f.down) {
      f.stood += dt;
      f.ox = f.x - x;
      f.oz = f.z - z;
      const out = Math.hypot(f.ox, f.oz);
      const steady = body > RUNS || (other.down && other.stood > 0);
      // The clip moves it on, or it has to step of its own accord: while the other can still wait for it to come down.
      const picked = f.pace > BUSY + body && (f.stood > 0.07 || body > RUNS);
      const own = most > 0 && (most > MOST || most + body * (step + dt) > HARD * 0.94 || (body < 0.15 && out > RIGHT && f.stood > SETTLED && other.stood > 0.12));
      if (air || ((y > HIGH || picked || own) && steady)) {
        f.down = false;
        f.gone = 0;
        f.own = own && !picked;
      } else if (out > HARD) {
        // It cannot be held any longer, and the other is not down to stand on.
        f.ox *= HARD / out;
        f.oz *= HARD / out;
        f.x = x + f.ox;
        f.z = z + f.oz;
      }
    }
    if (!f.down) {
      f.gone += dt;
      // A step of its own that the clip then takes up is the clip's.
      if (y > HIGH && f.pace > BUSY + body) f.own = false;
      const lead = air || !f.own || body < 0.15 ? 0 : Math.min(LEAD, LEAD_MOST / body);
      const close = 1 - Math.exp(-CLOSE * dt);
      f.ox += (vx * lead - f.ox) * close;
      f.oz += (vz * lead - f.oz) * close;
      const stands = !f.own && f.pace < CALM + CALM_SHARE * body && f.gone > 0.05;
      // At a slow pace somebody has a foot on the floor, even if the clips have both off it.
      const needed = body < RUNS && !other.down && y < LEAPS;
      const swings = f.pace > BUSY + body;
      if (!air && (y < LOW ? stands || (f.gone > step && (needed || !swings)) : needed && f.gone > step)) {
        f.down = true;
        f.stood = 0;
        f.x = x + f.ox;
        f.z = z + f.oz;
      }
    }
    // What stands is on the floor, and what is on its way over it is off it.
    let up = f.down ? Math.min(0, LOW / 2 - y) : 0;
    if (!f.down && !air && dt > 0) {
      const pace = Math.hypot(x + f.ox - f.dx, z + f.oz - f.dz) / dt;
      up = Math.max(0, LIFT * Math.sin(Math.PI * Math.min(1, (f.gone + 0.03) / (step + 0.03))) * Math.min(1, pace / 0.8) - y);
    }
    f.lift += (up - f.lift) * (1 - Math.exp(-PICK * dt));
    if (Math.abs(f.lift) < 1e-4) f.lift = 0;
    f.dx = x + f.ox;
    f.dz = z + f.oz;
  }
}
