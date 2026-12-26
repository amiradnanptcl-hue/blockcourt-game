// Help for a person's feet in defence. What a person sees is a moment old by the time a thumb has
// moved, and at this pace a moment is a stride. The computer's players have no such lag, so with
// no help somebody who reads the play perfectly well is still beaten to the basket.
//
// The stick stays in charge. At rest, their player guards as a team-mate would. Pushed, it is met
// part of the way by the pull of the right place to stand: between the ball and the basket, an
// arm's length off. A push that goes on pointing away from there is meant, and the pull lets go.
// It comes from the match alone, so both phones and the server work out the same answer.
import { commandMx, commandMz, STICK_MAX, withStick } from "./command";
import { attackSign, HOOP_Z } from "./court";
import { think } from "./cpu";
import type { MatchRules } from "./rules";
import { BallMode, MatchPhase, type MatchState } from "./state";

/** How far goal-side of the ball handler the right place is, and how many seconds of their run it looks ahead. */
const GUARD_OFF = 1.1;
const LEAD = 0.12;
/** The pull is at its full strength from this near, and gone from this far. */
const PULL_NEAR = 2;
const PULL_FAR = 3.5;
/** It eases off over this last stretch. */
const EASE = 0.5;
/** Nearer than this they are in place, whichever way the stick points. */
const IN_PLACE = 0.2;
/** Steps of pushing the other way before the pull has let go. It takes hold again this many times faster. */
const LET_GO = 90;
const TAKE_HOLD = 3;

/** What the thumbs of the person steering player `i` come to, with that help. Only the stick is ever changed. */
export function guided(s: MatchState, rules: MatchRules, i: number, cmd: number): number {
  const me = s.players[i];
  const brain = s.brains[i];
  const own = me ? rules.mates[me.team] : undefined;
  if (!me || !brain || !own || rules.guide <= 0 || s.phase !== MatchPhase.Live) return cmd;
  const holder = s.ballMode === BallMode.Held ? s.players[s.holder] : undefined;
  if (holder && holder.team === me.team) return cmd;

  const mx = commandMx(cmd);
  const mz = commandMz(cmd);
  if (mx === 0 && mz === 0) {
    brain.astray = 0;
    const c = think(s, own, i);
    return withStick(cmd, commandMx(c), commandMz(c));
  }
  if (!holder) return cmd;

  const hx = -holder.x;
  const hz = attackSign(holder.team) * HOOP_Z - holder.z;
  const d = Math.sqrt(hx * hx + hz * hz);
  const off = d > GUARD_OFF * 2 ? GUARD_OFF : d / 2;
  const wx = holder.x + (d > 1e-6 ? (hx / d) * off : 0) + holder.vx * LEAD - me.x;
  const wz = holder.z + (d > 1e-6 ? (hz / d) * off : 0) + holder.vz * LEAD - me.z;
  const w = Math.sqrt(wx * wx + wz * wz);

  const leaving = w > IN_PLACE && mx * wx + mz * wz < 0;
  brain.astray = leaving ? Math.min(brain.astray + 1, LET_GO) : Math.max(brain.astray - TAKE_HOLD, 0);
  const near = w < PULL_NEAR ? 1 : w > PULL_FAR ? 0 : (PULL_FAR - w) / (PULL_FAR - PULL_NEAR);
  const pull = rules.guide * near * (1 - brain.astray / LET_GO);
  const push = w < 1e-6 ? 0 : (pull * STICK_MAX * (w < EASE ? w / EASE : 1)) / w;
  let nx = mx * (1 - pull) + wx * push;
  let nz = mz * (1 - pull) + wz * push;
  const n = Math.sqrt(nx * nx + nz * nz);
  if (n > STICK_MAX) {
    nx = (nx / n) * STICK_MAX;
    nz = (nz / n) * STICK_MAX;
  }
  return withStick(cmd, Math.round(nx), Math.round(nz));
}
