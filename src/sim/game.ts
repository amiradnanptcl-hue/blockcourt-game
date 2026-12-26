import { createEvents, type SimEvents } from "./events";
import { hashState } from "./hash";
import { Action, InputLog, MAX_LAG } from "./input";
import type { LevelRules } from "./rules";
import { createState, type GameState } from "./state";
import { applyAction, stepWorld } from "./step";

/**
 * The whole game, advanced one fixed step at a time. Live play records inputs as they
 * arrive; replay feeds a recorded log back in. Both go through the same step().
 */
export class Game {
  readonly state: GameState;
  readonly log: InputLog;
  /** Read and cleared by whoever draws and plays sound. Ignored in a replay. */
  readonly events: SimEvents = createEvents();
  private readonly replaying: boolean;
  private cursor = 0;

  constructor(
    seed: number,
    readonly rules: LevelRules,
    replayLog?: InputLog,
  ) {
    this.state = createState(seed, rules);
    this.replaying = replayLog !== undefined;
    this.log = replayLog ?? new InputLog();
  }

  press(lag = 0): void {
    this.act(Action.ShootDown, this.state.tick - lag);
  }

  release(lag = 0): void {
    this.act(Action.ShootUp, this.state.tick - lag);
  }

  /**
   * Live input that really happened at `tick`. The present and the near future land exactly
   * there; the recent past applies on the next step and carries its lag with it.
   */
  act(code: Action, tick: number): void {
    if (this.replaying) return;
    const n = this.log.length;
    const earliest = n > 0 ? Math.max(this.state.tick, this.log.ticks[n - 1] ?? 0) : this.state.tick;
    const at = Math.max(earliest, Math.round(tick));
    this.log.push(at, code, Math.min(MAX_LAG, Math.max(0, at - Math.round(tick))));
  }

  step(): void {
    const s = this.state;
    const log = this.log;
    while (this.cursor < log.length && log.ticks[this.cursor] === s.tick) {
      applyAction(s, log.codes[this.cursor] ?? 0, log.lags[this.cursor] ?? 0, this.events);
      this.cursor++;
    }
    stepWorld(s, this.rules, this.events);
  }
}

export interface RunResult {
  score: number;
  hash: string;
  ticks: number;
}

/** What the server will do: rebuild a run from its seed, level and inputs alone. */
export function replay(seed: number, rules: LevelRules, log: InputLog, ticks: number): RunResult {
  const game = new Game(seed, rules, log);
  for (let i = 0; i < ticks; i++) game.step();
  return { score: game.state.score, hash: hashState(game.state), ticks };
}
