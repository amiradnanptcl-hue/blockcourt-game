// What one person's thumbs are doing at one step, packed into a single number. This is all
// that will ever travel between phones, and what a server replays to confirm a result.
//
// The stick is in court directions, not screen directions: each phone turns its own screen
// round before it packs a command, so both sides of a match speak the same language.

/** Stick steps each way. Seven is flat out. */
export const STICK_MAX = 7;
/** Longest delay, in steps, a button change may claim between the finger and the game. */
export const MAX_LAG = 15;

/**
 * In place of a swipe: the second button, pressed this step. With the ball it is a pass, the
 * way the stick points. Without it, it changes which team-mate the person steers.
 */
export const PASS = 2;

/** What a flick stands for: to the side, down the screen, or up it. One made on the way up to the ring is a flourish. */
export const Move = { Cross: 0, Back: 1, Spin: 2 } as const;
export type Move = (typeof Move)[keyof typeof Move];

/**
 * `mx`, `mz`: stick, -7 to 7 on each axis. `held`: the action button is down.
 * `swipe`: a flick this step, towards -x (-1) or +x (1), or `PASS`. `lag`: how many steps
 * ago the button really changed, for judging a release. With a flick it is the `Move` instead:
 * the button and a flick never change at the same step.
 */
export function packCommand(mx: number, mz: number, held: boolean, swipe: number, lag: number): number {
  const flick = swipe < 0 ? 1 : swipe === PASS ? 3 : swipe > 0 ? 2 : 0;
  return (mx + STICK_MAX) | ((mz + STICK_MAX) << 4) | (held ? 1 << 8 : 0) | (flick << 9) | (lag << 11);
}

export const NEUTRAL = packCommand(0, 0, false, 0, 0);

const FLICK = 3 << 9;
const LAG = 15 << 11;

/** Whether the command has a flick in it, and not a pass or nothing. */
function flicked(c: number): boolean {
  const s = (c >> 9) & 3;
  return s === 1 || s === 2;
}

/**
 * What a command leaves behind for the steps after its own: the stick and the button. A swipe
 * or a pass is something that happens at one step, so it is not carried on. Without this, a
 * phone that dropped out straight after a pass would go on passing at every step.
 */
export function carried(c: number): number {
  return c & ~(flicked(c) ? FLICK | LAG : FLICK);
}

/** The same command with the stick somewhere else. */
export function withStick(c: number, mx: number, mz: number): number {
  return (c & ~255) | (mx + STICK_MAX) | ((mz + STICK_MAX) << 4);
}

export function commandMx(c: number): number {
  return (c & 15) - STICK_MAX;
}
export function commandMz(c: number): number {
  return ((c >> 4) & 15) - STICK_MAX;
}
export function commandHeld(c: number): boolean {
  return (c & (1 << 8)) !== 0;
}
export function commandSwipe(c: number): number {
  const s = (c >> 9) & 3;
  return s === 1 ? -1 : s === 2 ? 1 : 0;
}
export function commandPass(c: number): boolean {
  return ((c >> 9) & 3) === 3;
}
export function commandLag(c: number): number {
  return flicked(c) ? 0 : (c >> 11) & 15;
}
/** Which move a flick stands for. Without a flick it means nothing, and is 0. */
export function commandMove(c: number): number {
  return flicked(c) ? (c >> 11) & 15 : Move.Cross;
}

/** The same command, heard so many steps after it was given: a release is judged by when the thumb moved, and not by how long that took to get here. */
export function heardLate(c: number, steps: number): number {
  if (flicked(c)) return c;
  const lag = commandLag(c) + steps;
  return (c & ~LAG) | ((lag > MAX_LAG ? MAX_LAG : lag) << 11);
}

/**
 * The person in this slot is not there: their phone has gone quiet. Only the match server
 * sets this, never a phone. While it is set the computer plays their player like any other
 * and the rest of the command counts for nothing. It is part of the record, so every phone
 * and every replay hands over to the computer, and back, at the same step.
 */
export const AWAY = 1 << 15;

export function commandAway(c: number): boolean {
  return (c & AWAY) !== 0;
}

/**
 * Every person's commands for a whole match. Only the changes are kept: the stick and the
 * button stay as they were until the next entry, and a swipe or a pass counts at its own step.
 */
export class InputRecord {
  private readonly ticks: number[][] = [];
  private readonly commands: number[][] = [];
  private readonly cursor: number[] = [];

  constructor(readonly slots: number) {
    for (let i = 0; i < slots; i++) {
      this.ticks.push([]);
      this.commands.push([]);
      this.cursor.push(0);
    }
  }

  count(slot: number): number {
    return this.ticks[slot]?.length ?? 0;
  }

  /** From `tick` on, this is what `slot` is doing. */
  set(slot: number, tick: number, command: number): void {
    const ticks = this.ticks[slot];
    const commands = this.commands[slot];
    if (!ticks || !commands) throw new Error(`No slot ${slot}`);
    const n = ticks.length;
    const lastTick = n > 0 ? (ticks[n - 1] ?? 0) : -1;
    if (!Number.isInteger(tick) || tick < lastTick) throw new Error("Commands must not go back in time");
    if (tick === lastTick) {
      commands[n - 1] = command;
      return;
    }
    // Nothing new: the same stick and button as before, and no swipe to count again.
    if (carried(n > 0 ? (commands[n - 1] ?? NEUTRAL) : NEUTRAL) === command) return;
    ticks.push(tick);
    commands.push(command);
  }

  /**
   * Slots in a command for a step that may already have passed, as happens when another
   * phone's input arrives late. The match is then rewound and run again from that step.
   */
  amend(slot: number, tick: number, command: number): void {
    const ticks = this.ticks[slot];
    const commands = this.commands[slot];
    if (!ticks || !commands) throw new Error(`No slot ${slot}`);
    let at = ticks.length;
    while (at > 0 && (ticks[at - 1] ?? 0) >= tick) at--;
    if (ticks[at] === tick) commands[at] = command;
    else {
      ticks.splice(at, 0, tick);
      commands.splice(at, 0, command);
    }
  }

  /**
   * What `slot` is doing at `tick`. Quickest asked in step order, or a few steps back, as a
   * rewind does: it looks from where it last looked.
   */
  read(slot: number, tick: number): number {
    const ticks = this.ticks[slot];
    const commands = this.commands[slot];
    if (!ticks || !commands) return NEUTRAL;
    let c = this.cursor[slot] ?? 0;
    if (c > ticks.length) c = ticks.length;
    while (c > 0 && (ticks[c - 1] ?? 0) > tick) c--;
    while (c < ticks.length && (ticks[c] ?? 0) <= tick) c++;
    this.cursor[slot] = c;
    if (c === 0) return NEUTRAL;
    const command = commands[c - 1] ?? NEUTRAL;
    return ticks[c - 1] === tick ? command : carried(command);
  }

  rewind(): void {
    this.cursor.fill(0);
  }

  /** For packing: the changes of one slot. */
  entries(slot: number): { ticks: readonly number[]; commands: readonly number[] } {
    return { ticks: this.ticks[slot] ?? [], commands: this.commands[slot] ?? [] };
  }
}

// 4: a swipe or a pass counts at its own step only. 5: lay-ups, dunks and a defender's stance.
// 6: a press gives what was on offer when the thumb came down.
const FORMAT_VERSION = 7;

function writeVarint(out: number[], value: number): void {
  let v = value;
  while (v >= 0x80) {
    out.push((v & 0x7f) | 0x80);
    v = Math.floor(v / 0x80);
  }
  out.push(v);
}

/** Version, slots, then for each slot its count and each change as a step gap and two bytes. */
export function encodeRecord(r: InputRecord): Uint8Array {
  const out: number[] = [FORMAT_VERSION, r.slots];
  for (let slot = 0; slot < r.slots; slot++) {
    const { ticks, commands } = r.entries(slot);
    writeVarint(out, ticks.length);
    let prev = 0;
    for (let i = 0; i < ticks.length; i++) {
      const tick = ticks[i] ?? 0;
      const command = commands[i] ?? NEUTRAL;
      writeVarint(out, tick - prev);
      prev = tick;
      out.push(command & 0xff, command >> 8);
    }
  }
  return Uint8Array.from(out);
}

export function decodeRecord(bytes: Uint8Array): InputRecord {
  if (bytes[0] !== FORMAT_VERSION) throw new Error("Unknown record format");
  let i = 2;
  const next = (): number => {
    const b = bytes[i++];
    if (b === undefined) throw new Error("The record is cut short");
    return b;
  };
  const varint = (): number => {
    let value = 0;
    let scale = 1;
    for (;;) {
      const b = next();
      value += (b & 0x7f) * scale;
      if ((b & 0x80) === 0) return value;
      scale *= 0x80;
    }
  };
  const r = new InputRecord(bytes[1] ?? 0);
  for (let slot = 0; slot < r.slots; slot++) {
    const n = varint();
    let tick = 0;
    for (let k = 0; k < n; k++) {
      tick += varint();
      const low = next();
      r.set(slot, tick, low | (next() << 8));
    }
  }
  return r;
}
