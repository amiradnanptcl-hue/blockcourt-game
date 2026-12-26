// The server's part in one match. It passes each person's inputs to both phones, says which
// step each one counts at, says how far the inputs are final, and marks a phone that has gone
// quiet as away so that the computer plays for its person. It never runs the match: what
// happens on the court is worked out by the phones, and by a replay of this record afterwards.
//
// No network in here. Whoever owns the connections hands frames in and is handed frames out.
import { SIM_HZ } from "../src/sim/constants";
import { AWAY, carried, commandHeld, encodeRecord, heardLate, InputRecord, NEUTRAL } from "../src/sim/match/command";
import { AWAY_AFTER_MS, FUTURE, GRACE, HASH_EVERY, LATE_LIMIT } from "../src/sim/match/online";
import { createFrame, FRAME_BYTES, Kind, readFrame, recordFrame, writeLate, writeSeal, writeServerInput } from "../src/sim/match/wire";

/** More than a match has of them. Past this a phone's hashes are no longer kept to compare. */
const MOST_HASHES = 1024;

/**
 * The phones are asked to say how far they have got every so many steps: ten times a second. A phone may run so far ahead of
 * what is final that it never has to wait for the next word, on a quick line or on a long one. More words would only let
 * both know a little sooner what is certain, and each is work for the server, has its price on some, and wakes a phone's radio.
 */
const EVERY = 12;

/**
 * What one phone is to be told. What it has to know now goes at once, in a message of its own.
 * What can wait goes with that, or with the next word on how far the inputs are final.
 */
class Mail {
  /** The last step that the phone has been told is final. */
  sealed = -1;
  /** There is something in here that it has to know now. */
  urgent = false;
  private readonly bytes = new Uint8Array(16 * FRAME_BYTES);
  private readonly view = new DataView(this.bytes.buffer);
  private length = 0;

  constructor(private readonly send: (message: Uint8Array) => void) {}

  input(slot: number, seq: number, tick: number, command: number): void {
    this.room();
    this.length += writeServerInput(this.view, slot, seq, tick, command, this.length);
  }

  late(seq: number): void {
    this.room();
    this.length += writeLate(this.view, seq, this.length);
  }

  /** Sends what there is, and with it how far the inputs are final. */
  post(sealed: number): void {
    if (sealed > this.sealed) {
      this.length += writeSeal(this.view, sealed, EVERY, this.length);
      this.sealed = sealed;
    }
    this.flush();
  }

  /** The phone has started again from nothing: it is sent the whole record, and nothing that was meant for it before. */
  restart(record: Uint8Array): void {
    this.length = 0;
    this.urgent = false;
    this.sealed = -1;
    this.send(record);
  }

  /** There is always room for one more frame and a seal. */
  private room(): void {
    if (this.length + 2 * FRAME_BYTES > this.bytes.length) this.flush();
  }

  private flush(): void {
    this.urgent = false;
    if (this.length === 0) return;
    const n = this.length;
    this.length = 0;
    this.send(this.bytes.subarray(0, n));
  }
}

export class Relay {
  /** Every input of the match, each at the step it counts at. */
  readonly record = new InputRecord(2);
  /** The last step whose inputs are final. Nothing is ever put at or before it. */
  sealed = -1;
  /** By slot: whether the computer is standing in for the person. */
  readonly away = [false, false];
  /** The two phones disagreed about the state of the match. */
  voided = false;
  /** How many hashes the two phones have agreed on. */
  agreed = 0;

  /** By slot: the step before which the phone has no more to say. */
  private readonly at = [0, 0];
  /** By slot: when the phone was last heard from in the present. */
  private readonly heard: number[];
  /** By slot: the step of its newest entry in the record. */
  private readonly newest = [-1, -1];
  /** By slot: the last thing the phone said its thumbs were doing, and the count it gave it. */
  private readonly said = [NEUTRAL, NEUTRAL];
  private readonly saidSeq = [0, 0];
  /** By slot: something it said came too late to act out, and the record does not yet show where its thumbs are. */
  private readonly owed = [false, false];
  private readonly hashes: [Map<number, number>, Map<number, number>] = [new Map(), new Map()];
  private readonly frame = createFrame();
  private readonly mail: readonly [Mail, Mail];

  /**
   * `t0` is the time, in milliseconds, of step 0. `send` is given messages for the phone in a
   * slot. The bytes are only good until it returns: the buffer is used again.
   */
  constructor(readonly t0: number, send: (slot: number, message: Uint8Array) => void) {
    this.heard = [t0, t0];
    this.mail = [new Mail((message) => send(0, message)), new Mail((message) => send(1, message))];
  }

  /** The step the match's clock is at. */
  clock(now: number): number {
    return Math.floor(((now - this.t0) * SIM_HZ) / 1000);
  }

  /** A frame from the phone in `slot`. False if it is none, or not one for a phone to send. */
  receive(slot: number, bytes: Uint8Array, now: number): boolean {
    const f = this.frame;
    if ((slot !== 0 && slot !== 1) || !readFrame(bytes, f)) return false;
    const soonest = this.clock(now) + FUTURE;
    const tick = f.tick < soonest ? f.tick : soonest;
    switch (f.kind) {
      case Kind.ClientInput: {
        // Only the server says who is away.
        const command = f.command & ~AWAY;
        const button = commandHeld(command) !== commandHeld(this.said[slot] ?? NEUTRAL);
        this.said[slot] = command;
        this.saidSeq[slot] = f.seq;
        const mail = this.mail[slot];
        const first = this.first(slot);
        const at = tick > first ? tick : first;
        // Too late to be acted out. Or there are more of them than steps, which no thumb can do: they are not followed into the future.
        if (tick + LATE_LIMIT < this.sealed + 1 || at > soonest + LATE_LIMIT) {
          this.owed[slot] = true;
          mail.late(f.seq);
          mail.urgent = true;
          this.tell(now);
          return true;
        }
        this.heard[slot] = now;
        this.stamp(slot, f.seq, at, button && at > tick ? heardLate(command, at - tick) : command);
        // Its own phone has shown it already. If that was at the step it counts at, there is no hurry to say so.
        if (at !== f.tick) mail.urgent = true;
        this.reached(slot, tick, now);
        return true;
      }
      case Kind.At: {
        if (tick + LATE_LIMIT < this.sealed + 1) return true;
        this.heard[slot] = now;
        // Back from being away, or from a stall: its thumbs are where it last said, less any swipe.
        if (this.away[slot] || this.owed[slot]) {
          this.stamp(slot, this.owed[slot] ? (this.saidSeq[slot] ?? 0) : 0, this.first(slot), carried(this.said[slot] ?? NEUTRAL));
          this.mail[slot].urgent = true;
        }
        this.reached(slot, tick, now);
        return true;
      }
      case Kind.Hash:
        this.compare(slot, f.tick, f.hash);
        return true;
      default:
        return false;
    }
  }

  /** Call this often. It makes steps final when their time has passed, and marks as away a phone gone quiet. */
  tick(now: number): void {
    if (now < this.t0) return;
    for (let slot = 0; slot < 2; slot++) {
      if (this.away[slot] || now - (this.heard[slot] ?? 0) < AWAY_AFTER_MS) continue;
      this.stamp(slot, 0, this.first(slot), NEUTRAL | AWAY);
      this.away[slot] = true;
      this.mail[slot === 0 ? 0 : 1].urgent = true;
    }
    this.seal(now);
  }

  /** The phone in `slot` is back on a new connection, and has nothing of the match: send it all of it. */
  resume(slot: number): void {
    this.owed[slot] = false;
    this.said[slot] = NEUTRAL;
    const mail = this.mail[slot === 0 ? 0 : 1];
    mail.restart(recordFrame(encodeRecord(this.record)));
    mail.post(this.sealed);
  }

  /** The first step an input from `slot` can still count at. */
  private first(slot: number): number {
    const next = (this.newest[slot] ?? -1) + 1;
    return next > this.sealed + 1 ? next : this.sealed + 1;
  }

  /** Puts an input in the record, for both phones to hear of: the other person's at once. Any that is not the away mark brings its person back. */
  private stamp(slot: number, seq: number, tick: number, command: number): void {
    this.record.amend(slot, tick, command);
    this.newest[slot] = tick;
    this.away[slot] = false;
    this.owed[slot] = false;
    for (const mail of this.mail) mail.input(slot, seq, tick, command);
    this.mail[slot === 0 ? 1 : 0].urgent = true;
  }

  private reached(slot: number, tick: number, now: number): void {
    if (tick > (this.at[slot] ?? 0)) this.at[slot] = tick;
    this.seal(now);
  }

  /**
   * A step is final once both phones have said all they have to say about it, or a moment
   * after its time, whichever comes first. The server speaks for a person who is away.
   */
  private seal(now: number): void {
    let to = this.clock(now) - GRACE;
    const a = this.away[0] ? Infinity : (this.at[0] ?? 0);
    const b = this.away[1] ? Infinity : (this.at[1] ?? 0);
    const both = (a < b ? a : b) - 1;
    if (both !== Infinity && both > to) to = both;
    if (to > this.sealed) this.sealed = to;
    this.tell(now);
  }

  /**
   * Sends each phone what it has to know now. How far the inputs are final is only of use to a
   * phone when it is about to run too far ahead of that, so it is said at the same steps that the phones speak at,
   * and whenever the last word is older than the server ever lets a step wait: on a long line that is at every step.
   */
  private tell(now: number): void {
    const due = Math.floor((this.sealed + 1) / EVERY);
    const oldest = this.clock(now) - GRACE - 1;
    for (const mail of this.mail) {
      if (mail.urgent || due > Math.floor((mail.sealed + 1) / EVERY) || (mail.sealed < oldest && mail.sealed < this.sealed)) mail.post(this.sealed);
    }
  }

  private compare(slot: number, tick: number, hash: number): void {
    if (tick <= 0 || tick % HASH_EVERY !== 0 || tick > this.sealed + 1) return;
    const mine = this.hashes[slot === 0 ? 0 : 1];
    const theirs = this.hashes[slot === 0 ? 1 : 0];
    const other = theirs.get(tick);
    if (other === undefined) {
      if (mine.size < MOST_HASHES) mine.set(tick, hash);
      return;
    }
    theirs.delete(tick);
    if (other === hash) this.agreed++;
    else this.voided = true;
  }
}
