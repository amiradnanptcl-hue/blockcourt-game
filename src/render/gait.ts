// Getting about on foot at any speed, from three captured loops: a walk, a jog and a run.
//
// A speed between two of them is a mix of the two either side. All three are kept in step, the
// left foot coming down at the same moment of the stride in each, so a mix is still a stride and
// not two people overlaid. The stride is then played at the pace that covers exactly the ground
// the player covers, so the feet keep up with the floor at every speed.
import type { ClipInfo, Hand } from "./athlete";

/** Below a walk the stride shortens by this power of the speed, and the steps slow by the rest. */
const SHORTEN = 0.6;

/**
 * When in a loop a foot comes down, in seconds. A foot that is still down as the loop comes
 * round came down before the end, not at the start.
 */
export function strike(clip: ClipInfo, foot: Hand): number {
  const down = clip.feet[foot];
  const first = down[0];
  const last = down[down.length - 1];
  if (!first || !last) throw new Error(`The ${foot === "l" ? "left" : "right"} foot never comes down in this clip`);
  const wraps = down.length > 1 && first[0] <= 1e-3 && last[1] >= clip.duration - 1e-3;
  return wraps ? last[0] : first[0];
}

export class Gait {
  /** How much of the walk, the jog and the run. Short of 1 in all, the rest is for a stance. */
  readonly weights = new Float32Array(3);
  /** Strides a second. */
  rate = 0;
  /** Which way the mix carries the body, in radians off straight ahead, towards its left. */
  yaw = 0;

  /** For each clip: its speed, the ground one lap covers, its length, when its left foot comes down, and its drift. */
  private readonly speeds: number[];
  private readonly strides: number[];
  private readonly lengths: number[];
  private readonly starts: number[];
  private readonly yaws: number[];

  constructor(walk: ClipInfo, jog: ClipInfo, run: ClipInfo) {
    const clips = [walk, jog, run];
    this.speeds = clips.map((c) => {
      if (c.kind !== "loop" || !c.velocity) throw new Error("A gait is made of loops that say how fast they go");
      return Math.hypot(c.velocity[0], c.velocity[1]);
    });
    const [slow, middle, fast] = this.speeds as [number, number, number];
    if (!(slow > 0 && middle > slow && fast > middle)) throw new Error("A gait wants a walk, a jog and a run, each quicker than the last");
    this.lengths = clips.map((c) => c.duration);
    this.strides = this.speeds.map((speed, n) => speed * (this.lengths[n] as number));
    this.starts = clips.map((c) => strike(c, "l"));
    this.yaws = clips.map((c) => Math.atan2((c.velocity as [number, number])[0], (c.velocity as [number, number])[1]));
  }

  /** Sets the mix for a player going at `speed`, in m/s, whose body is `k` times the athlete's size. */
  mix(speed: number, k: number): void {
    const w = this.weights;
    w.fill(0);
    this.rate = 0;
    this.yaw = 0;
    if (!(speed > 0)) return;
    const v = speed / k;
    const s = this.speeds as [number, number, number];
    if (v <= s[0]) w[0] = v >= s[0] ? 1 : (v / s[0]) ** SHORTEN;
    else if (v >= s[2]) w[2] = 1;
    else {
      const n = v < s[1] ? 0 : 1;
      const u = (v - (s[n] as number)) / ((s[n + 1] as number) - (s[n] as number));
      w[n] = 1 - u;
      w[n + 1] = u;
    }
    let stride = 0;
    let yaw = 0;
    let total = 0;
    for (let n = 0; n < 3; n++) {
      const share = w[n] as number;
      stride += share * (this.strides[n] as number);
      yaw += share * (this.yaws[n] as number);
      total += share;
    }
    this.rate = v / stride;
    this.yaw = yaw / total;
  }

  /** Seconds into clip `n` (0 the walk, 1 the jog, 2 the run) at `phase` strides. The left foot comes down at each whole stride. */
  time(n: number, phase: number): number {
    const length = this.lengths[n] as number;
    const at = (this.starts[n] as number) + (phase - Math.floor(phase)) * length;
    return at >= length ? at - length : at;
  }
}
