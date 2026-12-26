// The band that covers a change of scene in the Demo. It closes, the scene is changed while nothing of it
// can be seen, it stands for as long as there is something to read on it, and it opens again. Numbers
// only: `value` is what MatchHud.wipe draws.

const CLOSE_S = 0.32;
const OPEN_S = 0.32;

const State = { Idle: 0, Closing: 1, Standing: 2, Opening: 3 } as const;
type State = (typeof State)[keyof typeof State];

export class Curtain {
  /** 0 there is none, 1 it covers everything, and by 2 it has gone off the other side. */
  value = 0;
  private state: State = State.Idle;
  private stand = 0;
  private left = 0;

  /** With `calm` there is no band: the scene is simply another one. */
  constructor(private readonly calm = false) {}

  get busy(): boolean {
    return this.state !== State.Idle;
  }

  /** Nothing of the scene can be seen. */
  get covers(): boolean {
    return this.state === State.Standing;
  }

  /** Begins to close, to stand for so many seconds. */
  close(stand: number): void {
    if (this.busy) return;
    this.state = State.Closing;
    this.stand = stand;
  }

  drop(): void {
    this.state = State.Idle;
    this.value = 0;
  }

  /** Goes on by `dt` seconds. True for the one frame in which the scene is to be changed. */
  update(dt: number): boolean {
    if (this.state === State.Idle) return false;
    if (this.calm) {
      this.drop();
      return true;
    }
    if (this.state === State.Closing) {
      this.value = Math.min(1, this.value + dt / CLOSE_S);
      if (this.value < 1) return false;
      this.state = State.Standing;
      this.left = this.stand;
      return true;
    }
    if (this.state === State.Standing) {
      this.left -= dt;
      if (this.left > 0) return false;
      this.state = State.Opening;
    }
    this.value = Math.min(2, this.value + dt / OPEN_S);
    if (this.value === 2) this.drop();
    return false;
  }
}
