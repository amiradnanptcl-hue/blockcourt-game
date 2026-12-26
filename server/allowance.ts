/** So much may be done at once, and so much each second for as long as it goes on. */
export class Allowance {
  private left: number;

  constructor(
    private readonly most: number,
    private readonly each: number,
    private at: number,
  ) {
    this.left = most;
  }

  /** Whether it may be done once more now. If so, it counts as done. */
  take(now: number): boolean {
    if (!this.some(now)) return false;
    this.left--;
    return true;
  }

  /** The same, without doing it. */
  some(now: number): boolean {
    this.fill(now);
    return this.left >= 1;
  }

  /** As much may be done as if nothing ever had been. */
  whole(now: number): boolean {
    this.fill(now);
    return this.left === this.most;
  }

  private fill(now: number): void {
    // A clock that is put right may go back.
    this.left = Math.min(this.most, this.left + (Math.max(0, now - this.at) * this.each) / 1000);
    this.at = now;
  }
}
