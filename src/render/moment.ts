// What there is to time for a player, for the meter beside them: a shot of their own, or a ball that is
// on its way up to them at the ring. All in steps of the simulation, and all straight from its clocks.
import { timing } from "../sim/finish";
import { Act, BallMode, type MatchState } from "../sim/match/state";
import { LOB_IDEAL, Trick } from "../sim/match/tricks";

export interface Moment {
  on: boolean;
  /** How far it has come, the best moment to let go or to tap, and when it is too late for either. */
  at: number;
  ideal: number;
  auto: number;
}

/** Fills `out` for player `i`, `alpha` of the way from the step before to this one. */
export function moment(s: MatchState, i: number, alpha: number, out: Moment): Moment {
  const p = s.players[i];
  out.on = false;
  if (!p || p.act !== Act.Shoot || s.sentT >= 0) return out;
  const has = s.ballMode === BallMode.Held && s.holder === i;
  if (!has && !(s.lob && s.ballMode === BallMode.Pass && s.passTo === i)) return out;
  const clock = timing(p.kind);
  out.on = true;
  // Tapped for it already: the needle stays where that was.
  out.at = p.tapped >= 0 ? p.tapped : p.t - 1 + alpha;
  out.ideal = p.trick === Trick.Lob ? LOB_IDEAL : clock.ideal;
  out.auto = clock.auto;
  return out;
}
