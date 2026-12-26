import { level1 } from "../src/levels/level1";
import { Game } from "../src/sim/game";
import { createRng, nextFloat, type RngState } from "../src/sim/rng";
import { AUTO_RELEASE_TICK, IDEAL_TICK, TAKEOFF_TICK } from "../src/sim/shot";
import { Mode, Phase } from "../src/sim/state";

// Simulated players: each aims for the ideal release and misses it by a normal spread.
// These keep the difficulty where we want it when the physics or the windows are tuned.

const rules = level1.rules;

function normal(r: RngState): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += nextFloat(r);
  return sum - 6;
}

function playAs(spreadMs: number, seed: number): Game {
  const g = new Game(seed, rules);
  const r = createRng(seed);
  let pressAt = 40;
  let releaseAt = -1;
  while (g.state.phase !== Phase.Over) {
    const { tick, player } = g.state;
    if (tick === pressAt) {
      g.press();
      releaseAt =
        tick +
        (spreadMs === RANDOM
          ? TAKEOFF_TICK + Math.floor(nextFloat(r) * (AUTO_RELEASE_TICK - TAKEOFF_TICK))
          : Math.max(TAKEOFF_TICK, IDEAL_TICK + Math.round((normal(r) * spreadMs) / (1000 / 120))));
      pressAt = -1;
    } else if (tick === releaseAt) {
      g.release();
      releaseAt = -1;
    } else if (player.mode === Mode.Ready && pressAt < 0 && releaseAt < 0 && !player.held) {
      pressAt = tick + 24 + Math.floor(nextFloat(r) * 24); // 0.2 to 0.4 s to react
    }
    g.step();
  }
  return g;
}

type Crowd = ReturnType<typeof measure>;
const measured = new Map<number, Crowd>();

/** Results are shared between tests, as every run is repeatable. */
export function crowd(spreadMs: number): Crowd {
  let c = measured.get(spreadMs);
  if (!c) measured.set(spreadMs, (c = measure(spreadMs, 16)));
  return c;
}

function measure(spreadMs: number, players: number) {
  const scores: number[] = [];
  let makes = 0;
  let shots = 0;
  for (let i = 1; i <= players; i++) {
    const { state } = playAs(spreadMs, i * 7919);
    scores.push(state.score);
    makes += state.makes;
    shots += state.shots;
  }
  scores.sort((a, b) => a - b);
  return {
    median: scores[Math.floor(players / 2)] ?? 0,
    cleared: scores.filter((s) => s >= rules.target).length / players,
    accuracy: makes / shots,
    shots: shots / players,
  };
}

/** Lets go at any moment of the jump, with no aim at all. */
export const RANDOM = 0;
