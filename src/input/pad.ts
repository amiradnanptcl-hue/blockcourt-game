// What the thumbs are doing, turned into the one number a step of the match takes. Button
// changes carry the moment they really happened, so a shot is judged on the finger and never
// on when a frame came round. No DOM in here: the touch and key handlers feed it.
import { MAX_LAG, Move, packCommand, PASS, STICK_MAX } from "../sim/match/command";

const QUEUE = 8;

export class Pad {
  private mx = 0;
  private mz = 0;
  /** What the game has been told so far. */
  private held = false;
  /** Where the button will be once everything waiting has been told. */
  private want = false;
  private lag = 0;
  private pulse = 0;
  /** What the flick that is waiting stands for. */
  private move: number = Move.Cross;
  private readonly due = new Int32Array(QUEUE);
  private readonly to = new Uint8Array(QUEUE);
  private head = 0;
  private size = 0;

  get down(): boolean {
    return this.want;
  }

  /** Where the stick points, in the simulation's own units, for anything drawn from it. */
  get stickX(): number {
    return this.mx;
  }

  get stickZ(): number {
    return this.mz;
  }

  /** `x` and `z` are shares of flat out, in court directions. */
  setStick(x: number, z: number): void {
    this.mx = Math.max(-STICK_MAX, Math.min(STICK_MAX, Math.round(x * STICK_MAX))) + 0;
    this.mz = Math.max(-STICK_MAX, Math.min(STICK_MAX, Math.round(z * STICK_MAX))) + 0;
  }

  private push(due: number, held: boolean): void {
    if (this.size === QUEUE) return;
    const at = (this.head + this.size) % QUEUE;
    this.due[at] = due;
    this.to[at] = held ? 1 : 0;
    this.size++;
  }

  /** The button went down at step `at`, which need not be a whole number. */
  press(at: number): void {
    if (this.want) return;
    this.want = true;
    this.push(Math.round(at), true);
  }

  /** The button came up at step `at`. It is judged `early` steps sooner: what the eye saw. */
  release(at: number, early: number): void {
    if (!this.want) return;
    this.want = false;
    this.push(Math.round(at - early), false);
  }

  /** A flick, towards -x (-1) or +x (1), and which move it stands for. Sent with the next step. */
  swipe(dir: number, move: number = Move.Cross): void {
    this.pulse = dir < 0 ? -1 : 1;
    this.move = move;
  }

  /** The second button: a pass with the ball, a change of player without it. Sent with the next step. */
  pass(): void {
    this.pulse = PASS;
  }

  /** The command for the step about to run. At most one button change a step, and never a flick with it: the number has room for what one of the two has to say. */
  command(tick: number): number {
    let changed = false;
    if (this.size > 0 && (this.due[this.head] ?? 0) <= tick) {
      const late = tick - (this.due[this.head] ?? 0);
      this.held = this.to[this.head] === 1;
      this.lag = late > MAX_LAG ? MAX_LAG : late;
      this.head = (this.head + 1) % QUEUE;
      this.size--;
      changed = true;
    }
    const swipe = this.pulse;
    const flick = swipe === -1 || swipe === 1;
    if (flick && changed) return packCommand(this.mx, this.mz, this.held, 0, this.lag);
    this.pulse = 0;
    if (!flick) return packCommand(this.mx, this.mz, this.held, swipe, this.lag);
    // What the button had to say is long told, and nothing of a flick is carried on.
    this.lag = 0;
    return packCommand(this.mx, this.mz, this.held, swipe, this.move);
  }

  reset(): void {
    this.mx = this.mz = 0;
    this.held = this.want = false;
    this.lag = this.pulse = 0;
    this.head = this.size = 0;
  }
}
