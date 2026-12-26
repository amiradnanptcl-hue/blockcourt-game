// Game actions, stamped with the simulation tick they apply to.
// This log is what the server will replay to confirm a score.

export const Action = {
  ShootDown: 1,
  ShootUp: 2,
} as const;
export type Action = (typeof Action)[keyof typeof Action];

const FORMAT_VERSION = 2;
/** Longest delay, in ticks, that an action may claim between the finger moving and the game hearing. */
export const MAX_LAG = 15;

export class InputLog {
  readonly ticks: number[] = [];
  readonly codes: number[] = [];
  /** How many ticks before `ticks[i]` the finger really moved. */
  readonly lags: number[] = [];

  get length(): number {
    return this.ticks.length;
  }

  push(tick: number, code: Action, lag = 0): void {
    const n = this.ticks.length;
    if (!Number.isInteger(tick) || tick < 0) throw new Error(`Bad tick ${tick}`);
    if (!Number.isInteger(lag) || lag < 0 || lag > MAX_LAG) throw new Error(`Bad lag ${lag}`);
    if (n > 0 && tick < (this.ticks[n - 1] ?? 0)) throw new Error("Input ticks must not go backwards");
    this.ticks.push(tick);
    this.codes.push(code);
    this.lags.push(lag);
  }
}

/** Compact form for submitRun: version byte, then per input a varint tick delta and one byte of lag and code. */
export function encodeInputs(log: InputLog): Uint8Array {
  const out: number[] = [FORMAT_VERSION];
  let prev = 0;
  for (let i = 0; i < log.length; i++) {
    const tick = log.ticks[i] ?? 0;
    let delta = tick - prev;
    prev = tick;
    while (delta >= 0x80) {
      out.push((delta & 0x7f) | 0x80);
      delta = Math.floor(delta / 0x80);
    }
    out.push(delta);
    out.push(((log.lags[i] ?? 0) << 4) | (log.codes[i] ?? 0));
  }
  return Uint8Array.from(out);
}

export function decodeInputs(bytes: Uint8Array): InputLog {
  if (bytes[0] !== FORMAT_VERSION) throw new Error("Unknown input format");
  const log = new InputLog();
  let i = 1;
  let tick = 0;
  while (i < bytes.length) {
    let delta = 0;
    let scale = 1;
    for (;;) {
      const b = bytes[i++];
      if (b === undefined) throw new Error("Truncated input log");
      delta += (b & 0x7f) * scale;
      if ((b & 0x80) === 0) break;
      scale *= 0x80;
    }
    const packed = bytes[i++];
    if (packed === undefined) throw new Error("Truncated input log");
    tick += delta;
    log.push(tick, (packed & 0x0f) as Action, packed >> 4);
  }
  return log;
}
