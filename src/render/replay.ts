// Instant replays. The match keeps every input, so the last few seconds can be played again from a
// state saved a little earlier: it is the same play, to the last bounce, and not a film of it. While
// one is shown the match itself waits, which only a match against the computer can do.
//
// No Three.js in here: this decides what is shown and when. The director (director.ts) decides from
// where, and the page draws the wipe that covers each change of picture.
import { SIM_HZ } from "../sim/constants";
import { EventType, type SimEvent } from "../sim/events";
import { dunks, finishes, Kind } from "../sim/finish";
import { attackSign, HOOP_Z } from "../sim/match/court";
import { Match } from "../sim/match/match";
import { MatchPhase, type MatchState } from "../sim/match/state";

/** Steps between two saves, and how many are kept. Together they reach back three seconds at the least. */
const KEEP_EVERY = 60;
const KEPT = 7;

/** The last few seconds of a match, ready to be played again. */
export class Tape {
  private readonly saves: MatchState[] = [];
  private next = 0;
  /** The save a replay will start from, put by so that the match can go on for as long as it likes. */
  private readonly marked: MatchState;
  private readonly again: Match;

  constructor(private readonly match: Match) {
    for (let i = 0; i < KEPT; i++) this.saves.push(match.snapshot());
    this.marked = match.snapshot();
    // It reads the same record as the match does, and never writes to it.
    this.again = new Match(match.seed, match.rules, match.record);
  }

  /** Call after every step of the match. */
  keep(): void {
    if (this.match.state.tick % KEEP_EVERY !== 0) return;
    const into = this.saves[this.next];
    if (into) this.match.save(into);
    this.next = (this.next + 1) % KEPT;
  }

  /** Puts by what it takes to start again at the step `from`. False if that is too long ago. */
  mark(from: number): boolean {
    let best: MatchState | null = null;
    for (const save of this.saves) if (save.tick <= from && (!best || save.tick > best.tick)) best = save;
    if (!best || from - best.tick > KEEP_EVERY) return false;
    this.again.restore(best);
    this.again.save(this.marked);
    return true;
  }

  /** Goes to the step `to`, which is not before the one that was marked. */
  rewind(to: number): void {
    this.again.restore(this.marked);
    while (this.again.state.tick < to) this.step();
    this.again.events.count = 0;
  }

  step(): void {
    this.again.events.count = 0;
    this.again.step();
  }

  get state(): MatchState {
    return this.again.state;
  }

  get events(): Match["events"] {
    return this.again.events;
  }
}

/** What a replay is of: something at the ring, a block, or a shot from further out. */
export const Roll = { None: 0, Ring: 1, Block: 2, Far: 3 } as const;
export type Roll = (typeof Roll)[keyof typeof Roll];

export interface Highlight {
  kind: Roll;
  /** The step it went in, or was blocked, and the step the shot was let go. */
  at: number;
  let: number;
  /** Whose it was, where it went in or was blocked, and where on the floor the shot came from. */
  by: number;
  x: number;
  y: number;
  z: number;
  fromX: number;
  fromZ: number;
}

/** When one may be shown: at the next stop, at half time, or once the match is over. */
const When = { Stop: 0, Half: 1, End: 2 } as const;

/** Steps shown before and after, for each kind. A long shot is counted from when it was let go. */
const BEFORE: readonly number[] = [0, 165, 120, 95];
const AFTER: readonly number[] = [0, 72, 62, 66];
/** The steps shown slowest, counted from the moment itself. */
const SLOW_FROM: readonly number[] = [0, -30, -16, -22];
const SLOW_TO: readonly number[] = [0, 24, 20, 12];
/** Let go nearer the middle of the ring than this, in metres, a shot is one at the ring, whatever kind it is. */
const AT_RING = 1.9;
/** A long shot is slow around letting go as well, and quicker than the rest while it is in the air. */
const LET_GO = 14;
/** A shot that bounced about on the ring first is shown from no further back than this. */
const FURTHEST = 330;
/** Steps it takes to slow down or pick up. */
const EASE = 14;
/** Shares of real speed. */
const QUICK = 0.62;
const SLOW = 0.28;
const FLIGHT = 0.95;

/** Everybody gets this long to enjoy it as it happened, in steps, before it is shown again. */
const CHEER = 90;
/** Something this long ago is old news. */
const STALE = 10 * SIM_HZ;
/** Steps between two replays. The one that settles it is always shown. */
const GAP = 25 * SIM_HZ;
/** The last seconds of a match are not broken into. A basket in them may be the one that wins it. */
const LATE = 8 * SIM_HZ;

/** Seconds the wipe takes to cover the picture, and as long again to leave it, and how long it stays between. */
const WIPE = 0.36;
const HOLD = 0.14;

const Stage = { Off: 0, Leave: 1, Show: 2, Return: 3, Land: 4 } as const;
type Stage = (typeof Stage)[keyof typeof Stage];

const smooth = (t: number): number => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

export class Replay {
  /** What it is of. */
  readonly play: Highlight = { kind: Roll.None, at: 0, let: 0, by: 0, x: 0, y: 0, z: 0, fromX: 0, fromZ: 0 };
  /** How far the wipe has come: at 0 there is none, at 1 it covers everything, and at 2 it has gone off the other side. */
  cover = 0;
  /** Whether the picture has just been changed, one way or the other. */
  cut = false;
  /** How far past its last step the replay is, 0 to 1, and how fast it goes, as a share of real speed. */
  alpha = 0;
  rate = QUICK;

  private stage: Stage = Stage.Off;
  private match: Match | null = null;
  private tape: Tape | null = null;
  private me = 0;
  private when: number = When.Stop;
  private let = 0;
  private letX = 0;
  private letZ = 0;
  private last = -GAP;
  private from = 0;
  private to = 0;
  private held = 0;
  private leaving = false;

  /** Keeps an eye on this match from now on, or on none. `me` is the person's team. */
  follow(match: Match | null, me: number): void {
    this.end();
    this.match = match;
    this.tape = match ? new Tape(match) : null;
    this.me = me;
    this.last = -GAP;
  }

  get on(): boolean {
    return this.stage !== Stage.Off;
  }

  /** It has been decided on, and the wipe that brings it has not covered the match yet. */
  get coming(): boolean {
    return this.stage === Stage.Leave;
  }

  /** The picture is the replay's, and the match waits. */
  get showing(): boolean {
    return this.stage === Stage.Show || this.stage === Stage.Return;
  }

  get state(): MatchState {
    if (!this.tape) throw new Error("There is no match to show again");
    return this.tape.state;
  }

  /** Call after every step of the match, before its events are cleared. */
  watch(): void {
    const { match, tape } = this;
    if (!match || !tape) return;
    tape.keep();
    const { state: s, events } = match;
    for (let i = 0; i < events.count; i++) {
      const e = events.items[i];
      if (!e) continue;
      if (e.type === EventType.Release) {
        const p = s.players[e.by];
        this.let = s.tick;
        this.letX = p?.x ?? 0;
        this.letZ = p?.z ?? 0;
      } else if (e.type === EventType.Score) this.scored(e, s);
      else if (e.type === EventType.Block && s.last.team === this.me && !this.busy(s)) this.note(Roll.Block, e, s, When.Stop);
    }
  }

  private scored(e: SimEvent, s: MatchState): void {
    const { team } = s.last;
    const kind = s.players[e.by]?.kind ?? Kind.Jumper;
    // From the ring it went into, wherever on the floor that leaves the shooter.
    const roll = finishes(kind) || Math.hypot(this.letX, attackSign(team) * HOOP_Z - this.letZ) < AT_RING ? Roll.Ring : Roll.Far;
    const ours = s.score[team] ?? 0;
    const theirs = s.score[1 - team] ?? 0;
    if (s.half === 3 || (s.half === 2 && s.clock <= LATE)) {
      // The last one to take the lead is the one that wins it. A free throw is not much to look at.
      if (ours > theirs && ours - e.strength <= theirs && e.strength > 1) this.note(roll, e, s, When.End);
      else if (this.when === When.End && ours - e.strength <= theirs) this.play.kind = Roll.None;
      return;
    }
    if (e.strength <= 1) return;
    if (s.clock <= 0) this.note(roll, e, s, When.Half);
    else if (team === this.me && dunks(kind) && !this.busy(s)) this.note(roll, e, s, When.Stop);
  }

  /** Too soon after the last one, or no time for one. */
  private busy(s: MatchState): boolean {
    return s.tick - this.last < GAP || s.half === 3 || (s.half === 2 && s.clock <= LATE);
  }

  private note(kind: Roll, e: SimEvent, s: MatchState, when: number): void {
    const p = this.play;
    p.at = s.tick;
    p.let = this.let;
    p.by = e.by;
    p.x = e.x;
    p.y = e.y;
    p.z = e.z;
    p.fromX = this.letX;
    p.fromZ = this.letZ;
    this.when = when;
    this.from = Math.max((kind === Roll.Far ? p.let : p.at) - (BEFORE[kind] ?? 0), p.at - FURTHEST);
    this.to = p.at + (AFTER[kind] ?? 0);
    p.kind = this.tape?.mark(this.from) === true ? kind : Roll.None;
  }

  /** Whether there is one to show, and this is the time for it. */
  ready(): boolean {
    const { match, play } = this;
    if (!match || this.on || play.kind === Roll.None) return false;
    const { phase, tick, winner, players } = match.state;
    const ago = tick - play.at;
    if (ago < CHEER) return false;
    if (this.when === When.End) return phase === MatchPhase.Over && winner === players[play.by]?.team;
    // Half time has room for anything that has not been seen yet, however long ago it was.
    if (phase === MatchPhase.Break) return true;
    return this.when === When.Stop && (phase === MatchPhase.Reset || phase === MatchPhase.FreeThrow) && ago < STALE;
  }

  /** Starts it, if there is one. The match goes on until the wipe has covered it. */
  roll(): boolean {
    if (!this.match || !this.ready()) return false;
    this.stage = Stage.Leave;
    this.cover = 0;
    this.leaving = false;
    this.last = this.match.state.tick;
    return true;
  }

  /**
   * Shows the whole play to `visit`, a few steps at a time, so that a camera can be found for it.
   * For when the picture has just been changed and is still covered: it takes a moment.
   */
  scout(visit: (s: MatchState) => void): void {
    const { tape } = this;
    if (!tape) return;
    while (tape.state.tick < this.to) {
      if ((tape.state.tick - this.from) % 8 === 0) visit(tape.state);
      tape.step();
    }
    tape.rewind(this.from);
  }

  /** Enough of it: back to the match by the next wipe. It has to have been seen first, or a thumb still busy with the play would end it. */
  skip(): void {
    if (this.stage === Stage.Show && this.cover === 0) this.leaving = true;
  }

  /** Back to the match at once. */
  end(): void {
    this.stage = Stage.Off;
    this.cover = 0;
    this.cut = false;
    this.play.kind = Roll.None;
  }

  /** Every drawn frame. `seen` is told of each thing that happens in the replay. */
  update(dt: number, seen: (e: SimEvent, s: MatchState) => void): void {
    this.cut = false;
    if (this.stage === Stage.Off || !this.tape) return;
    if (this.stage === Stage.Leave || this.stage === Stage.Return) {
      this.cover = Math.min(1, this.cover + dt / WIPE);
      if (this.cover === 1) this.change();
    } else if (this.cover > 0) {
      this.held += dt;
      if (this.held > HOLD) this.cover += dt / WIPE;
      if (this.cover >= 2) this.cover = 0;
      if (this.stage === Stage.Land && this.cover === 0) this.end();
    }
    if (!this.showing) return;
    if (!this.cut) this.run(dt, seen);
    // The next wipe is on its way before the play is quite over, so that the picture never stands still.
    const soon = this.to - this.rate * WIPE * SIM_HZ;
    if (this.stage === Stage.Show && this.cover === 0 && (this.leaving || this.state.tick >= soon)) this.stage = Stage.Return;
  }

  /** The wipe covers everything: whatever is under it can be changed. */
  private change(): void {
    this.held = 0;
    this.cut = true;
    if (this.stage === Stage.Return) {
      this.stage = Stage.Land;
      return;
    }
    this.stage = Stage.Show;
    this.tape?.rewind(this.from);
    this.alpha = 0;
    this.rate = this.pace(this.from);
  }

  private run(dt: number, seen: (e: SimEvent, s: MatchState) => void): void {
    const { tape } = this;
    if (!tape) return;
    this.rate = this.pace(tape.state.tick + this.alpha);
    this.alpha += dt * SIM_HZ * this.rate;
    while (this.alpha >= 1) {
      this.alpha -= 1;
      tape.step();
      const { events, state } = tape;
      for (let i = 0; i < events.count; i++) {
        const e = events.items[i];
        if (e) seen(e, state);
      }
    }
  }

  /** How fast it goes at a step of the match, as a share of real speed. */
  private pace(tick: number): number {
    const { kind, at } = this.play;
    let slow = around(tick - at, SLOW_FROM[kind] ?? 0, SLOW_TO[kind] ?? 0);
    let base = QUICK;
    if (kind === Roll.Far) {
      slow = Math.max(slow, around(tick - this.play.let, -LET_GO, LET_GO));
      if (tick > this.play.let && tick < at) base = FLIGHT;
    }
    return base + (SLOW - base) * slow;
  }
}

/** 1 between the two, and nothing a little way outside them. */
function around(t: number, from: number, to: number): number {
  return smooth((t - from + EASE) / EASE) * (1 - smooth((t - to) / EASE));
}
