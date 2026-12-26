// Every event about a player says which. The latest thing told in the state cannot be relied on for
// that: a basket scored through a foul has the foul written over it before the step is out.
import { describe, expect, it } from "vitest";
import { EventType, type SimEvent } from "../../src/sim/events";
import { attackSign } from "../../src/sim/match/court";
import { Match } from "../../src/sim/match/match";
import { MatchPhase, type MatchState } from "../../src/sim/match/state";
import { FIVE_WATCH } from "./rules";

function watch(seed: number, saw: (e: SimEvent, s: MatchState) => void): void {
  const m = new Match(seed, FIVE_WATCH);
  for (let i = 0; i < 40000 && m.state.phase !== MatchPhase.Over; i++) {
    m.step();
    for (let k = 0; k < m.events.count; k++) saw(m.events.items[k]!, m.state);
    m.events.count = 0;
  }
}

describe("whose doing an event was", () => {
  it("is a player of the side that attacks that basket, for every basket, fouled or not", () => {
    let baskets = 0;
    let fouled = 0;
    for (const seed of [1, 2, 3]) {
      watch(seed, (e, s) => {
        if (e.type !== EventType.Score) return;
        baskets++;
        const p = s.players[e.by];
        expect(p, `seed ${seed}, step ${s.tick}`).toBeDefined();
        expect(attackSign(p!.team)).toBe(Math.sign(e.z));
        if (e.by !== s.last.by) fouled++;
      });
    }
    expect(baskets).toBeGreaterThan(30);
    // The case this is here for did come up.
    expect(fouled).toBeGreaterThan(2);
  });

  it("is told for everything a player does", () => {
    const theirs = [
      EventType.Release, EventType.Takeoff, EventType.Leap, EventType.Reach, EventType.Fake, EventType.Cross, EventType.Grab,
      EventType.Block, EventType.Steal, EventType.Pass, EventType.Catch, EventType.Pickup, EventType.Foul, EventType.BallReady, EventType.Dribble,
    ] as const;
    const seen = new Set<number>();
    for (const seed of [1, 2, 3, 4]) {
      watch(seed, (e, s) => {
        if (!(theirs as readonly number[]).includes(e.type)) return;
        seen.add(e.type);
        const p = s.players[e.by];
        expect(p, `type ${e.type}, step ${s.tick}`).toBeDefined();
        // Whoever fouls gives the other side the ball.
        if (e.type === EventType.Foul && e.strength >= 0) expect(p!.team).toBe(1 - s.last.team);
        if (e.type === EventType.Block || e.type === EventType.Steal) expect(p!.team).not.toBe(s.players[(e.by + s.size) % s.players.length]!.team);
      });
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([...theirs].sort((a, b) => a - b));
  });
});
