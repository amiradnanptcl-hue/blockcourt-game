// How the computer moves its feet in defence. Somebody who misjudges where to stand is out of
// place for a while. They do not dart to a new spot five times a second.
import { describe, expect, it } from "vitest";
import { fiveASide } from "../../src/levels/fiveASide";
import { AWAY } from "../../src/sim/match/command";
import { attackSign, HOOP_Z } from "../../src/sim/match/court";
import { Match } from "../../src/sim/match/match";
import { BallMode, MatchPhase } from "../../src/sim/match/state";

interface Feet {
  /** Times a minute that a defender on the move turns back on itself inside a tenth of a second. */
  turns: number;
  /** The usual distance, in metres, between the one on the ball and the line from the ball to the basket. */
  off: number;
}

/** Follows every defender through the live play of a few matches, with the computer on both sides. */
function follow(level: number, seeds: readonly number[]): Feet {
  const rules = (fiveASide[level] as (typeof fiveASide)[number]).rules;
  let turns = 0;
  let looks = 0;
  let off = 0;
  let stood = 0;
  for (const seed of seeds) {
    const m = new Match(seed, rules);
    m.setCommand(0, AWAY);
    const s = m.state;
    const before = s.players.map(() => ({ x: 0, z: 0 }));
    let live = false;
    while (s.tick < 9000) {
      for (let i = 0; i < 12; i++) m.step();
      m.events.count = 0;
      const on = live && s.phase === MatchPhase.Live;
      live = s.phase === MatchPhase.Live;
      s.players.forEach((p, i) => {
        const was = before[i] as { x: number; z: number };
        if (on && p.team !== s.offence) {
          looks++;
          const v = Math.hypot(p.vx, p.vz);
          const w = Math.hypot(was.x, was.z);
          if (v > 0.6 && w > 0.6 && p.vx * was.x + p.vz * was.z < 0) turns++;
        }
        was.x = p.vx;
        was.z = p.vz;
      });
      const h = s.players[s.holder];
      if (!on || s.ballMode !== BallMode.Held || !h) continue;
      const hx = -h.x;
      const hz = attackSign(h.team) * HOOP_Z - h.z;
      const d = Math.hypot(hx, hz);
      if (d > 8 || Math.hypot(h.vx, h.vz) > 1) continue;
      let least = 9;
      for (const q of s.players) {
        if (q.team === h.team) continue;
        const along = Math.min(1, Math.max(0, ((q.x - h.x) * hx + (q.z - h.z) * hz) / (d * d)));
        least = Math.min(least, Math.hypot(q.x - h.x - hx * along, q.z - h.z - hz * along));
      }
      off += least;
      stood++;
    }
  }
  return { turns: turns / (looks / 600), off: off / stood };
}

describe("the computer in defence", () => {
  it("does not dither: it seldom turns back on itself", () => {
    for (const level of [0, 1, 2]) expect(follow(level, [35, 12, 7, 19]).turns, `level ${level}`).toBeLessThan(14);
  });

  it("still misjudges where to stand, and by more on Easy than on Hard", () => {
    const easy = follow(0, [35, 12, 7, 19]).off;
    const hard = follow(2, [35, 12, 7, 19]).off;
    expect(easy).toBeGreaterThan(hard);
    expect(hard).toBeGreaterThan(0.05);
    expect(easy).toBeLessThan(0.7);
  });
});
