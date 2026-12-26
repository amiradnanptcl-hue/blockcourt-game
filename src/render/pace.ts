import { RIM_HEIGHT } from "../sim/constants";
import { type GameState, Mode, Phase } from "../sim/state";

const SLOW = 0.4;
const FROM_ABOVE_RIM = 0.8;

/**
 * How fast to play the simulation: 1, or slow motion for the last fall of a shot that wins at
 * the buzzer. It changes when steps run, never what they do, so scores are unaffected.
 */
export function paceFor(s: GameState, target: number): number {
  if (s.phase !== Phase.Live || s.timeLeft > 0 || s.player.mode !== Mode.Follow) return 1;
  if (s.score >= target || s.score + s.last.points < target) return 1;
  const b = s.balls[s.current];
  if (!b || b.done || b.vy >= 0 || b.y > RIM_HEIGHT + FROM_ABOVE_RIM || b.touchedRim) return 1;
  return SLOW;
}
