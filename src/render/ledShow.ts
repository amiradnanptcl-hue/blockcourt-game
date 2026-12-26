// What the screens round the court show, and when: the brand most of the time, a call to the
// crowd in between, the scoring team's colours the moment a basket counts, red for the last
// seconds. Only the running order is here. arenaScreens.ts draws it.

/**
 * The strips, from the top. The first five are public/models/arena_led.webp, and tools/art/arena_paint.py
 * paints them in this order. The rest are the two teams' own, painted when it is known who plays
 * (clubStrips.ts): the person's side and the other, and then either of them after a three.
 */
export const Strip = { Brand: 0, Noise: 1, Defence: 2, Ribbon: 3, Late: 4, Ours: 5, Theirs: 6, OurThree: 7, TheirThree: 8 } as const;
/** From a team's own strip to the one it has after a three. */
const TO_THREE = Strip.OurThree - Strip.Ours;

/** Seconds a change from one strip to the next takes. */
const WIPE = 0.45;
const BRAND_FOR = 7;
const CALL_FOR = 5;
const COLOURS_FOR = 1.5;
const THREE_FOR = 2.2;
const FLASH = 2;
/** Once it is won, the winners' colours are up for this long between each showing of the brand. */
const WINNERS_FOR = 4;
const CALLS: readonly number[] = [Strip.Noise, Strip.Defence];

export class LedShow {
  /** The strip that is up, the one it is turning into, and how far it has got, 0 to 1. */
  now: number = Strip.Brand;
  next: number = Strip.Brand;
  wipe = 0;
  /** How bright they are: 1 as a rule, more just after a basket. */
  glow = 1;
  private left = BRAND_FOR;
  private call = 0;
  /** The strip that says it was a three, to follow the scorers' own, or -1. */
  private three = -1;
  private cheering = false;
  /** The strip in the winners' colours, or -1 while there is still a match on. */
  private winners = -1;

  update(dt: number, late: boolean): void {
    this.glow = 1 + (this.glow - 1) * Math.exp(-1.6 * dt);
    if (this.next !== this.now) {
      this.wipe = Math.min(1, this.wipe + dt / WIPE);
      if (this.wipe === 1) {
        this.now = this.next;
        this.wipe = 0;
      }
      return;
    }
    this.left -= dt;
    if (this.cheering ? this.left > 0 : late ? this.now === Strip.Late : this.now !== Strip.Late && this.left > 0) return;
    if (this.three >= 0) {
      this.turn(this.three, THREE_FOR);
      this.three = -1;
      return;
    }
    this.cheering = false;
    if (this.winners >= 0) {
      if (this.now === this.winners) this.turn(Strip.Brand, BRAND_FOR);
      else this.turn(this.winners, WINNERS_FOR);
      return;
    }
    if (late) this.turn(Strip.Late, 0);
    else if (this.now === Strip.Brand) {
      this.turn(CALLS[this.call % CALLS.length] ?? Strip.Noise, CALL_FOR);
      this.call++;
    } else this.turn(Strip.Brand, BRAND_FOR);
  }

  /** A basket: `strip` is the one of the team that scored. */
  scored(strip: number, three: boolean): void {
    this.now = this.next;
    this.cheering = true;
    this.three = three ? strip + TO_THREE : -1;
    this.glow = FLASH;
    this.turn(strip, COLOURS_FOR);
  }

  /** It is over: `strip` is the one of the team that won. */
  won(strip: number): void {
    this.now = this.next;
    this.winners = strip;
    this.cheering = true;
    this.three = -1;
    this.glow = FLASH;
    this.turn(strip, WINNERS_FOR);
  }

  /** Another match. */
  reset(): void {
    this.winners = -1;
    this.cheering = false;
    this.three = -1;
    this.now = Strip.Brand;
    this.glow = 1;
    this.turn(Strip.Brand, BRAND_FOR);
  }

  private turn(to: number, hold: number): void {
    this.next = to;
    this.left = hold;
    this.wipe = 0;
  }
}
