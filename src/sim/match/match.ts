// A match in progress: its state, the record of every person's inputs, and the means to
// save it, put it back, and play it again from the record alone.
import { createEvents, type SimEvents } from "../events";
import { hashState } from "../hash";
import { InputRecord, NEUTRAL } from "./command";
import { copyInto } from "./copy";
import type { MatchRules } from "./rules";
import { createMatch, type MatchState } from "./state";
import { stepMatch } from "./step";

export class Match {
  readonly state: MatchState;
  /** Filled by each step. Whoever reads them clears the count. */
  readonly events: SimEvents = createEvents();
  readonly record: InputRecord;
  private readonly commands: number[] = [];

  constructor(
    readonly seed: number,
    readonly rules: MatchRules,
    record?: InputRecord,
  ) {
    this.state = createMatch(seed, rules);
    this.record = record ?? new InputRecord(rules.skills.length);
    this.record.rewind();
    for (let i = 0; i < rules.skills.length; i++) this.commands.push(NEUTRAL);
  }

  /** From this step on, this is what the person in `slot` is doing. The computer's slots take no orders. */
  setCommand(slot: number, command: number): void {
    if (this.rules.skills[slot] === null) this.record.set(slot, this.state.tick, command);
  }

  /** A command for a step that may already have passed. Restore to that step and run again. */
  amend(slot: number, tick: number, command: number): void {
    if (this.rules.skills[slot] === null) this.record.amend(slot, tick, command);
  }

  step(): void {
    for (let slot = 0; slot < this.commands.length; slot++) this.commands[slot] = this.record.read(slot, this.state.tick);
    stepMatch(this.state, this.rules, this.commands, this.events);
  }

  /**
   * One step on commands handed straight to it, with nothing put in the record. This is for a
   * phone running ahead of what is final, on its guess at what the other person is doing.
   */
  stepWith(commands: readonly number[]): void {
    stepMatch(this.state, this.rules, commands, this.events);
  }

  /** A blank state of the right shape to save into. Make it once, outside the frame loop. */
  snapshot(): MatchState {
    const s = createMatch(this.seed, this.rules);
    copyInto(s, this.state);
    return s;
  }

  save(into: MatchState): void {
    copyInto(into, this.state);
  }

  restore(from: MatchState): void {
    copyInto(this.state, from);
  }
}

export interface MatchResult {
  score: number[];
  winner: number;
  ticks: number;
  hash: string;
}

/** Plays a whole match again from its seed and its record. This is how a result is checked. */
export function replayMatch(seed: number, rules: MatchRules, record: InputRecord, ticks: number): MatchResult {
  const m = new Match(seed, rules, record);
  for (let i = 0; i < ticks; i++) {
    m.events.count = 0;
    m.step();
  }
  return { score: [...m.state.score], winner: m.state.winner, ticks: m.state.tick, hash: hashState(m.state) };
}
