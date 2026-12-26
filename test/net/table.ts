// Two phones and the server's relay at one table, joined by lines that take time, stall and
// drop, all on one clock so that a test can say exactly what happened when.
import { Relay } from "../../server/relay";
import { TICK_MS } from "../../server/serve";
import type { Link } from "../../src/net/link";
import { NetMatch } from "../../src/net/netMatch";
import type { Session } from "../../src/net/session";
import type { SimEvent } from "../../src/sim/events";
import type { MatchRules } from "../../src/sim/match/rules";
import type { MatchState } from "../../src/sim/match/state";
import { createFrame, type Frame, nextFrame } from "../../src/sim/match/wire";
import { NOTHING } from "../../src/sim/season/wear";

/** Every frame in a message, which has to be made up of whole ones. */
export function framesOf(message: Uint8Array): Frame[] {
  const frames: Frame[] = [];
  for (let at = 0; at < message.length; ) {
    const f = createFrame();
    at = nextFrame(message, at, f);
    if (at === -1) throw new Error(`Not a frame: ${message.join(" ")}`);
    frames.push(f);
  }
  return frames;
}

/** A phone's connection. Times are in milliseconds. */
export interface Line {
  /** How long a frame takes to reach the server, and to come back. */
  up: number;
  down: number;
  /** Nothing gets through, either way, until this time. Frames wait and then arrive in order, as on a real connection. */
  hold: number;
  /** The connection is gone: frames are lost. */
  cut: boolean;
}

interface Packet {
  due: number;
  slot: number;
  bytes: Uint8Array;
}

export type Thumbs = (tick: number) => number;

/** Each event as [the step after the one it happened in, its type]. */
export type Log = [number, number][];

export class Table {
  /** Milliseconds since step 0. */
  now = 0;
  readonly relay: Relay;
  /** The match as the page runs it, and the session inside each. */
  readonly games: NetMatch[] = [];
  readonly phones: Session[] = [];
  readonly lines: Line[] = [
    { up: 30, down: 30, hold: 0, cut: false },
    { up: 30, down: 30, hold: 0, cut: false },
  ];
  /** How long a drawn frame takes on both phones, in milliseconds: 16 for sixty a second, 8 for a hundred and twenty. */
  frame = 16;
  /** A phone that is not awake draws no frames: it is in a pocket, or its page is hidden. */
  readonly awake = [true, true];
  readonly shown: Log[] = [[], []];
  readonly sure: Log[] = [[], []];
  /** By phone: the step count after each step it showed for the first time. */
  readonly stepped: number[][] = [[], []];
  /** By phone: the most steps it has been ahead of what is final, and the most it has been behind the clock. */
  readonly lead = [0, 0];
  readonly behind = [0, 0];
  /** By phone: frames in which the picture moved on by a quarter too little or too much. */
  readonly uneven = [0, 0];
  /** Messages sent, by the phones and by the server, and those of them that the server has had to take in. */
  sent = 0;
  heard = 0;
  /** By phone: the messages it has sent. */
  readonly spoke = [0, 0];
  private readonly toServer: Packet[] = [];
  private readonly toPhone: Packet[] = [];
  private readonly lastUp = [0, 0];
  private readonly lastDown = [0, 0];

  constructor(
    readonly seed: number,
    readonly rules: MatchRules,
    readonly thumbs: Thumbs[],
    seeds: readonly number[] = [seed, seed],
  ) {
    this.relay = new Relay(0, (slot, bytes) => {
      this.sent++;
      const line = this.lines[slot]!;
      if (line.cut) return;
      const due = Math.max(Math.max(this.now, line.hold) + line.down, this.lastDown[slot]!);
      this.lastDown[slot] = due;
      this.toPhone.push({ due, slot, bytes: bytes.slice() });
    });
    for (const slot of [0, 1]) this.phone(slot, seeds[slot]!);
  }

  private phone(slot: number, seed: number): void {
    // The phone's clock is the server's, and has been from the start.
    const link = {
      rtt: 0,
      offset: 0,
      send: (bytes: Uint8Array) => {
        this.sent++;
        this.spoke[slot]!++;
        const line = this.lines[slot]!;
        if (line.cut) return;
        const due = Math.max(Math.max(this.now, line.hold) + line.up, this.lastUp[slot]!);
        this.lastUp[slot] = due;
        this.toServer.push({ due, slot, bytes: bytes.slice() });
      },
      say: () => {},
      drop: () => {},
    } as unknown as Link;
    const game = new NetMatch({ t: "start", seed, format: "five", slot, names: ["A", "B"], clubs: ["dragons", "frost"], wears: [NOTHING, NOTHING], t0: 0, resume: false }, link, {
      shown: (e: SimEvent, s: MatchState) => this.shown[slot]!.push([s.tick, e.type]),
      sure: (e: SimEvent, s: MatchState) => this.sure[slot]!.push([s.tick, e.type]),
      stepped: (s: MatchState) => this.stepped[slot]!.push(s.tick),
    });
    this.games[slot] = game;
    this.phones[slot] = game.session;
  }

  /** The step the clock is at. Both phones keep perfect time. */
  get target(): number {
    return Math.floor(this.now * 0.12);
  }

  /** The phone in `slot` opens a new connection and starts again from nothing. */
  rejoin(slot: number): void {
    const line = this.lines[slot]!;
    line.cut = false;
    line.hold = 0;
    this.lastUp[slot] = this.lastDown[slot] = this.now;
    // A new connection carries nothing that was on its way down the old one.
    let kept = 0;
    for (const p of this.toPhone) if (p.slot !== slot) this.toPhone[kept++] = p;
    this.toPhone.length = kept;
    kept = 0;
    for (const p of this.toServer) if (p.slot !== slot) this.toServer[kept++] = p;
    this.toServer.length = kept;
    this.awake[slot] = true;
    this.phone(slot, this.seed);
    this.relay.resume(slot);
  }

  private deliver(queue: Packet[], to: (p: Packet) => void): void {
    let kept = 0;
    for (const p of queue) {
      if (p.due <= this.now) to(p);
      else queue[kept++] = p;
    }
    queue.length = kept;
  }

  /** Runs for `ms` milliseconds: a frame on each phone every so often, and the relay's own clock as the server runs it. */
  run(ms: number, each?: () => void): void {
    const end = this.now + ms;
    while (this.now < end) {
      this.now++;
      this.deliver(this.toServer, (p) => {
        this.heard++;
        this.relay.receive(p.slot, p.bytes, this.now);
      });
      this.deliver(this.toPhone, (p) => {
        if (this.awake[p.slot]) this.phones[p.slot]!.receive(p.bytes);
      });
      if (this.now % TICK_MS === 0) this.relay.tick(this.now);
      for (let slot = 0; slot < 2; slot++) {
        if (!this.awake[slot] || (this.now + slot * 7) % this.frame !== 0) continue;
        const phone = this.phones[slot]!;
        const game = this.games[slot]!;
        const was = phone.state.tick + game.alpha;
        game.advance(this.now, this.thumbs[slot]!);
        if (Math.abs(phone.state.tick + game.alpha - was - this.frame * 0.12) > 0.25 * this.frame * 0.12) this.uneven[slot]!++;
        const lead = phone.state.tick - phone.sure.state.tick;
        if (lead > this.lead[slot]!) this.lead[slot] = lead;
        const behind = this.target - phone.state.tick;
        if (behind > this.behind[slot]!) this.behind[slot] = behind;
      }
      each?.();
    }
  }
}
