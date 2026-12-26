// A hand that shows what to do in the Demo: where its fingertip is, how far off the glass it is, and how
// much of it can be seen. Numbers only, so that it can be tested. src/ui/tourHud.ts draws it.

/** How fast it goes to where it is wanted, in shares of the way a second: gliding, and while it is down on something that moves. */
const GLIDE = 9;
const HELD = 32;
/** Where it comes from the first time, in CSS pixels from where it is going. */
const FROM_SIDE = 70;
const FROM_BELOW = 110;
const SHOW_S = 0.14;
const HIDE_S = 0.2;
/** Down on the glass and up again, in shares of the way a second. */
const PRESS = 34;
const RISE = 12;
/** A tap is down for this long. A flick goes this far in this time, and is back a little later. */
const TAP_S = 0.12;
const FLICK_PX = 74;
const FLICK_S = 0.16;
const BACK = 9;
/** How often it nods while it waits, and how much. */
const NODS = 1.5;
const NOD = 0.45;

export class Finger {
  /** Where the fingertip is, in CSS pixels. */
  x = 0;
  y = 0;
  /** 0 not there, 1 there. */
  seen = 0;
  /** How far it is off the glass: 0 pressed down, 1 above it. */
  lift = 1;
  /** How far a flick has taken it: to the right, and down. */
  slide = 0;
  drop = 0;
  /** Goes up each time it comes down on the glass, for the ring that spreads from there. */
  touches = 0;
  private high = 1;
  private down = false;
  private tapT = 0;
  private flickT = -1;
  private wayX = 0;
  private wayY = 0;
  private time = 0;

  /** `side` is the side of the screen it reaches in from: 1 the right, -1 the left. */
  constructor(
    readonly side: 1 | -1,
    private readonly calm = false,
  ) {}

  tap(): void {
    this.tapT = TAP_S;
  }

  /** Down, a little way across the glass, and up: 1 is to the right, or down the screen. */
  flick(x: number, y = 0): void {
    this.wayX = x;
    this.wayY = y;
    this.flickT = 0;
  }

  /** Goes on by `dt` seconds. `at` is what it is to be at, or null for nothing; `press` says that it is down on it. */
  update(dt: number, at: { readonly x: number; readonly y: number } | null, press: boolean): void {
    this.time += dt;
    if (at) {
      if (this.calm) {
        this.x = at.x;
        this.y = at.y;
      } else {
        if (this.seen === 0) {
          this.x = at.x + this.side * FROM_SIDE;
          this.y = at.y + FROM_BELOW;
        }
        const k = 1 - Math.exp(-dt * (press ? HELD : GLIDE));
        this.x += (at.x - this.x) * k;
        this.y += (at.y - this.y) * k;
      }
    }
    this.seen = at ? Math.min(1, this.seen + dt / SHOW_S) : Math.max(0, this.seen - dt / HIDE_S);

    const flicking = this.flickT >= 0;
    const down = at !== null && (press || this.tapT > 0 || flicking);
    if (down && !this.down) this.touches++;
    this.down = down;
    this.high += ((down ? 0 : 1) - this.high) * (1 - Math.exp(-dt * (down ? PRESS : RISE)));
    this.tapT = Math.max(0, this.tapT - dt);

    if (flicking) {
      this.flickT += dt;
      // Slow off the mark, then fast: a flick, not a drag.
      const share = Math.min(1, this.flickT / FLICK_S);
      const far = FLICK_PX * share * share;
      this.slide = this.wayX * far;
      this.drop = this.wayY * far;
      if (share === 1) this.flickT = -1;
    } else {
      const k = 1 - Math.exp(-dt * BACK);
      this.slide -= this.slide * k;
      this.drop -= this.drop * k;
    }

    const nod = this.calm ? 0 : NOD * (0.5 - 0.5 * Math.cos(this.time * NODS * Math.PI * 2));
    this.lift = this.high * (1 - nod);
  }
}
