// A phone's side of an online match.
//
// It keeps the match twice. `sure` is the match as far as every input is final: the server
// has said so, and both phones hold exactly this. `shown` is what the phone draws: `sure`
// run on to the present with the person's own inputs, which apply at once, and with the
// other person assumed to have carried on as before. When their real input arrives, or one
// of the person's own is found to count at a later step than it was shown at, `shown` goes
// back to `sure` and is run forward again. It is never more than MAX_REWIND steps ahead.
//
// No network and no clock in here: frames are handed in and out, and the caller says what
// step the present is. Nothing is created while a match runs.
//
// Once the final whistle is certain, no input counts any more, and there is nothing left to say or to hear. The phone then
// runs on alone until the ball lies still and everybody stands.
import { SIM_HZ } from "../sim/constants";
import type { SimEvent } from "../sim/events";
import { hashState } from "../sim/hash";
import { AWAY, carried, decodeRecord, InputRecord, NEUTRAL } from "../sim/match/command";
import { Match } from "../sim/match/match";
import { HASH_EVERY, MAX_REWIND } from "../sim/match/online";
import type { MatchRules } from "../sim/match/rules";
import { MatchPhase, type MatchState } from "../sim/match/state";
import { createFrame, type Frame, FRAME_BYTES, Kind, nextFrame, writeAt, writeClientInput, writeHash } from "../sim/match/wire";

export interface SessionHooks {
  /** Something happened in a step this phone is showing for the first time. It may yet be taken back. */
  shown(e: SimEvent, s: MatchState): void;
  /** Something happened in a step that is final. Both phones are told the same things, once each. */
  sure(e: SimEvent, s: MatchState): void;
  /** A step has been shown for the first time: once for each, after its events. */
  stepped?(s: MatchState): void;
  /** What has been shown is about to be run again from what is final. Then the same step once more, as it turns out to be. */
  before?(s: MatchState): void;
  after?(s: MatchState): void;
}

/** Inputs sent and not yet answered. More than this and the line is as good as gone. */
const WAITING = 64;
/** The most steps of catching up in one go, so that a phone coming back does not hang while it does. */
const CATCH_UP = 1500;
/** So many steps after the final whistle nothing moves any more, however late a phone comes to see it. */
const REST = 10 * SIM_HZ;

export class Session {
  /** The match as far as every input is final. */
  readonly sure: Match;
  /** The match as this phone shows it. */
  readonly shown: Match;
  /** The last step whose inputs are final, as far as this phone has been told. */
  sealed = -1;
  /** Far behind the present, as a phone is when it comes back: it is running through what it missed. */
  catching = false;
  /** The final whistle has gone, for certain. */
  over = false;
  /** The step count and the state's hash at that whistle: what this phone reports as the result. */
  overTick = 0;
  overHash = "";
  /** The server said something that cannot be so. The connection is not to be trusted: start again from the record. */
  broken = false;

  private readonly other: number;
  /** Every input the server has passed on, at the step it counts at. `sure` reads the first, `shown` the second. */
  private readonly final = new InputRecord(2);
  private readonly ahead = new InputRecord(2);
  /** The first step this phone has not yet shown. */
  private fresh = 0;
  /** `shown` rests on a guess that has turned out wrong. */
  private dirty = false;
  /** The step before which the server knows that this phone has no more to say, and how many steps apart it wants to hear. */
  private told = 0;
  private every = 1;
  private seq = 0;
  private lastSent = NEUTRAL;
  private sentYet = false;
  // The person's own inputs that the server has not answered, oldest first, in a ring.
  private readonly waitSeq = new Uint32Array(WAITING);
  private readonly waitTick = new Int32Array(WAITING);
  private readonly waitCommand = new Uint16Array(WAITING);
  private head = 0;
  private count = 0;
  private readonly commands = [NEUTRAL, NEUTRAL];
  private readonly frame = createFrame();
  private readonly out = new Uint8Array(FRAME_BYTES);
  private readonly view = new DataView(this.out.buffer);

  /**
   * `me` is the slot this phone's person plays in. `send` is given frames for the server:
   * the bytes are only good until it returns, as the buffer is used again.
   */
  constructor(
    seed: number,
    rules: MatchRules,
    readonly me: number,
    private readonly send: (frame: Uint8Array) => void,
    private readonly hooks: SessionHooks,
  ) {
    this.other = 1 - me;
    this.sure = new Match(seed, rules, this.final);
    this.shown = new Match(seed, rules);
  }

  /** The picture has to stay short of this, in steps: no phone runs further ahead of what is final, until all of it is. */
  get top(): number {
    return this.over ? this.overTick + REST : this.sealed + MAX_REWIND + 2;
  }

  /** What to draw. */
  get state(): MatchState {
    return this.shown.state;
  }

  /** A message from the server: frames, to be taken in the order they are in. */
  receive(bytes: Uint8Array): void {
    if (this.over) return;
    for (let at = 0; at < bytes.length; ) {
      const next = nextFrame(bytes, at, this.frame);
      if (next === -1) return;
      this.take(this.frame, bytes.subarray(at, next));
      at = next;
    }
  }

  private take(f: Frame, bytes: Uint8Array): void {
    switch (f.kind) {
      case Kind.ServerInput:
        // The server never changes a step it has called final.
        if (f.tick < this.sure.state.tick) {
          this.broken = true;
          return;
        }
        this.final.amend(f.slot, f.tick, f.command);
        this.ahead.amend(f.slot, f.tick, f.command);
        if (f.slot === this.me && f.seq > 0) {
          // My own, back from the server. If it counts where I showed it, nothing changes.
          if (!this.answered(f.seq, f.tick, f.command)) this.dirty = true;
        } else if (f.tick < this.shown.state.tick) this.dirty = true;
        return;
      case Kind.Late:
        this.answered(f.seq, -1, 0);
        this.dirty = true;
        return;
      case Kind.Seal:
        if (f.tick > this.sealed) this.sealed = f.tick;
        this.every = f.every;
        return;
      case Kind.Record:
        this.load(bytes.subarray(1));
        return;
      default:
        return;
    }
  }

  /**
   * Runs the match on to step `target`, the present, or as near to it as the rewind limit
   * allows. `thumbs` is asked once for each step shown for the first time.
   */
  advance(target: number, thumbs: (tick: number) => number): void {
    const sure = this.sure;
    const shown = this.shown;

    // Everything that has become final, each step once.
    let budget = CATCH_UP;
    while (!this.over && sure.state.tick <= this.sealed && budget > 0) {
      budget--;
      sure.step();
      const events = sure.events;
      for (let k = 0; k < events.count; k++) {
        const e = events.items[k];
        if (e) this.hooks.sure(e, sure.state);
      }
      events.count = 0;
      const tick = sure.state.tick;
      if (tick % HASH_EVERY === 0) this.send(this.out.subarray(0, writeHash(this.view, tick, parseInt(hashState(sure.state), 16))));
      if (!this.over && sure.state.phase === MatchPhase.Over) {
        this.over = true;
        this.overTick = tick;
        this.overHash = hashState(sure.state);
      }
    }
    this.catching = !this.over && sure.state.tick <= this.sealed;

    // Back to what is final, where a guess was wrong or the phone has fallen behind it.
    let again = -1;
    if (this.dirty || this.catching || sure.state.tick > shown.state.tick) {
      if (!this.catching && sure.state.tick <= shown.state.tick) {
        again = shown.state.tick;
        this.hooks.before?.(shown.state);
      }
      shown.restore(sure.state);
      this.dirty = false;
      if (shown.state.tick > this.fresh) this.fresh = shown.state.tick;
      if (shown.state.tick === again) this.hooks.after?.(shown.state);
    }
    // Still running through what it missed: the present can wait, and so can its person.
    if (this.catching) return;

    // Forward again to the present. Steps shown before are run without a sound.
    let limit = this.top - 1;
    if (target < limit) limit = target;
    while (shown.state.tick < limit) {
      const tick = shown.state.tick;
      const first = tick >= this.fresh;
      if (first) {
        this.fresh = tick + 1;
        if (!this.over) this.offer(tick, thumbs(tick) & ~AWAY);
      }
      this.commands[this.me] = this.mine(tick);
      this.commands[this.other] = this.ahead.read(this.other, tick);
      shown.stepWith(this.commands);
      const events = shown.events;
      if (first) {
        for (let k = 0; k < events.count; k++) {
          const e = events.items[k];
          if (e) this.hooks.shown(e, shown.state);
        }
        this.hooks.stepped?.(shown.state);
      }
      events.count = 0;
      if (shown.state.tick === again) this.hooks.after?.(shown.state);
    }

    // Tell the server how far this phone has got, so it can call those steps final. Both phones do so at the same steps:
    // the one is of no use without the other.
    if (!this.over && Math.floor(this.fresh / this.every) > Math.floor(this.told / this.every)) {
      this.told = this.fresh;
      this.send(this.out.subarray(0, writeAt(this.view, this.fresh)));
    }
  }

  /** Sends what the thumbs are doing at `tick`, if it is news. */
  private offer(tick: number, command: number): void {
    if (this.sentYet && command === carried(this.lastSent)) return;
    // Nothing has been answered for a long while. Keep it for the next step.
    if (this.count === WAITING) return;
    const at = (this.head + this.count) % WAITING;
    this.seq++;
    this.waitSeq[at] = this.seq;
    this.waitTick[at] = tick;
    this.waitCommand[at] = command;
    this.count++;
    this.lastSent = command;
    this.sentYet = true;
    // This says as well that there is no more to come for the steps before it.
    this.told = tick;
    this.send(this.out.subarray(0, writeClientInput(this.view, this.seq, tick, command)));
  }

  /** What this phone's person is doing at `tick`: what the server has passed on, and over it what it has yet to answer. */
  private mine(tick: number): number {
    let command = this.ahead.read(this.me, tick);
    for (let i = 0; i < this.count; i++) {
      const at = (this.head + i) % WAITING;
      const from = this.waitTick[at] ?? 0;
      if (from > tick) break;
      const c = this.waitCommand[at] ?? NEUTRAL;
      command = from === tick ? c : carried(c);
    }
    return command;
  }

  /**
   * The server has dealt with this phone's inputs up to `seq`. True if that was simply the
   * oldest one waiting, and it counts at the step and with the command it was shown at.
   */
  private answered(seq: number, tick: number, command: number): boolean {
    const exact = this.count > 0 && this.waitSeq[this.head] === seq && this.waitTick[this.head] === tick && this.waitCommand[this.head] === command;
    while (this.count > 0 && (this.waitSeq[this.head] ?? 0) <= seq) {
      this.head = (this.head + 1) % WAITING;
      this.count--;
    }
    return exact;
  }

  /** The whole record so far, for a phone that has come back with nothing of the match in hand. */
  private load(bytes: Uint8Array): void {
    if (this.sure.state.tick > 0) {
      this.broken = true;
      return;
    }
    let record: InputRecord;
    try {
      record = decodeRecord(bytes);
    } catch {
      this.broken = true;
      return;
    }
    for (let slot = 0; slot < 2 && slot < record.slots; slot++) {
      const { ticks, commands } = record.entries(slot);
      for (let i = 0; i < ticks.length; i++) {
        this.final.amend(slot, ticks[i] ?? 0, commands[i] ?? NEUTRAL);
        this.ahead.amend(slot, ticks[i] ?? 0, commands[i] ?? NEUTRAL);
      }
    }
  }
}
