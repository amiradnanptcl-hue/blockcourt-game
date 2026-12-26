// How a defender moves its feet over four long matches. It takes a while, so it has a file to itself and runs beside the others.
import { describe, expect, it } from "vitest";
import { fiveASide } from "../../src/levels/fiveASide";
import { BallPath } from "../../src/render/ballPath";
import { AWAY } from "../../src/sim/match/command";
import { Match } from "../../src/sim/match/match";
import { MatchPhase } from "../../src/sim/match/state";
import { castOf, loadAthlete } from "./model";

const model = await loadAthlete();

describe("a defender on the move", () => {
  it("keeps its feet: it does not change its way of moving at every flicker of speed", () => {
    let pictures = 0;
    let changes = 0;
    let short = 0;
    for (const seed of [35, 12, 7, 19]) {
      const m = new Match(seed, (fiveASide[1] as (typeof fiveASide)[number]).rules);
      m.setCommand(0, AWAY);
      const cast = castOf(model, 5);
      const path = new BallPath();
      const bodies = (cast as unknown as { bodies: { way: number }[] }).bodies;
      const way = new Array<number>(10).fill(0);
      const since = new Array<number>(10).fill(0);
      const slowest = new Array<number>(10).fill(0);
      while (m.state.tick < 6000) {
        m.step();
        m.step();
        m.events.count = 0;
        cast.update(m.state, 1, 1 / 60, path.update(m.state, 1, 1 / 60));
        const live = m.state.phase === MatchPhase.Live;
        for (let i = 0; i < 10; i++) {
          const p = m.state.players[i] as { x: number; z: number; px: number; pz: number; team: number };
          const now = bodies[i]?.way ?? 0;
          const defends = live && p.team !== m.state.offence;
          if (defends) pictures++;
          since[i] = (since[i] as number) + 1;
          // How fast it really goes: somebody who has run into another player is stopped, whatever they want.
          slowest[i] = Math.min(slowest[i] as number, Math.hypot(p.x - p.px, p.z - p.pz) * 120);
          if (now === way[i]) continue;
          if (defends) {
            changes++;
            // One that stopped in between has every right to set off some other way.
            if ((since[i] as number) < 9 && (slowest[i] as number) > 0.7) short++;
          }
          way[i] = now;
          since[i] = 0;
          slowest[i] = 99;
        }
      }
    }
    // A change a second at most, near enough, and hardly any of them taken back within 0.15 s.
    expect(changes / (pictures / 3600)).toBeLessThan(75);
    expect(short / changes, `${short} of ${changes}`).toBeLessThan(0.02);
  });
});
