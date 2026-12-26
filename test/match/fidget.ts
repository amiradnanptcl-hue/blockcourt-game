// Thumbs for tests: every kind of input, in a fixed order for a given seed.
import { packCommand } from "../../src/sim/match/command";
import { createRng, nextFloat, type RngState } from "../../src/sim/rng";

/** Thumbs that wander, shoot, tap and swipe with no plan: every kind of input, in a fixed order. */
export class Fidget {
  private readonly rng: RngState;
  private mx = 0;
  private mz = 0;
  private held = false;
  /** Set when the button changes, and left alone until it changes again, as real thumbs would. */
  private lag = 0;
  private next = 0;

  constructor(seed: number) {
    this.rng = createRng(seed);
  }

  at(tick: number): number {
    let swipe = 0;
    if (tick >= this.next) {
      const r = nextFloat(this.rng);
      if (r < 0.45) {
        this.mx = Math.floor(nextFloat(this.rng) * 15) - 7;
        this.mz = Math.floor(nextFloat(this.rng) * 15) - 7;
      } else if (r < 0.8) {
        this.held = !this.held;
        this.lag = Math.floor(nextFloat(this.rng) * 3);
      } else swipe = r < 0.9 ? -1 : 1;
      this.next = tick + 2 + Math.floor(nextFloat(this.rng) * (this.held ? 80 : 50));
    }
    return packCommand(this.mx, this.mz, this.held, swipe, this.lag);
  }
}
