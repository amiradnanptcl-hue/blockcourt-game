// The cup of a championship is handed over at the middle of the hall: who stands where, when it goes
// up, and what goes off with it. What it looks like is another matter, and was looked at.
import { describe, expect, it } from "vitest";
import type { Clubs } from "../../src/levels/matchUp";
import { captains } from "../../src/render/people";
import { Podium } from "../../src/render/podium";
import { EventType } from "../../src/sim/events";
import { BallMode, MatchPhase } from "../../src/sim/match/state";
import { TEAM_IDS } from "../../src/sim/match/teams";

const CLUBS: Clubs = ["cobras", "flamingos"];

function begun(clubs: Clubs = CLUBS): Podium {
  const p = new Podium(5);
  p.bring(clubs, [14, 9]);
  return p;
}

describe("the cup is handed over", () => {
  it("to the captain of whoever won it, in front of his own team, and the others are not in the picture", () => {
    for (const club of TEAM_IDS) {
      const clubs: Clubs = [club, club === "dragons" ? "rhinos" : "dragons"];
      const { state: s, hero } = begun(clubs);
      expect(hero).toBe(captains(clubs, 5)[0]);
      const captain = s.players[hero];
      expect(captain).toMatchObject({ x: 0, z: 0 });
      for (let i = 0; i < 5; i++) {
        const p = s.players[i];
        if (!p || i === hero) continue;
        expect(p.z).toBeLessThan(-0.4);
        // Near enough to be one picture on a phone held upright, and far enough not to stand in each other.
        expect(Math.abs(p.x)).toBeLessThan(1.35);
        for (let j = 0; j < 5; j++) {
          const q = s.players[j];
          if (q && j !== i) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(0.72);
        }
      }
      for (let i = 5; i < 10; i++) expect(s.players[i]?.z).toBeGreaterThan(8);
    }
  });

  it("shows the score of the final, the clocks have run out, and nobody has a ball", () => {
    const { state: s } = begun();
    expect([...s.score]).toEqual([14, 9]);
    expect([s.clock, s.shotClock]).toEqual([0, 0]);
    expect(s.ballMode).toBe(BallMode.Dead);
    expect(s.holder).toBe(-1);
  });

  it("holds it at his chest, then up it goes in one heave, and it stays up", () => {
    const p = begun();
    const up: number[] = [];
    for (let i = 0; i < 1200; i++) {
      p.step();
      up.push(p.up(1));
    }
    const first = up.findIndex((v) => v > 0.02) / 120;
    const there = up.findIndex((v) => v > 0.95) / 120;
    expect(first).toBeGreaterThan(0.5);
    expect(first).toBeLessThan(1.4);
    expect(there - first).toBeGreaterThan(0.25);
    expect(there - first).toBeLessThan(0.8);
    // He shakes it at the hall a little, and never lets it down.
    const after = up.slice(Math.ceil(there * 120) + 20);
    expect(Math.min(...after)).toBeGreaterThan(0.86);
    expect(Math.max(...after)).toBeLessThan(1.06);
    for (let i = 1; i < up.length; i++) expect(Math.abs((up[i] ?? 0) - (up[i - 1] ?? 0))).toBeLessThan(0.05);
  });

  it("is won all over again as it goes up: that is when the hall and the paper go off, once", () => {
    const p = begun();
    const s = p.state;
    expect(s.phase).not.toBe(MatchPhase.Over);
    let over = 0;
    let at = 0;
    for (let i = 0; i < 1200; i++) {
      p.step();
      for (let k = 0; k < p.events.count; k++) if (p.events.items[k]?.type === EventType.Over) over++;
      p.events.count = 0;
      if (!at && s.phase === MatchPhase.Over) at = i;
    }
    expect(over).toBe(1);
    expect(s.winner).toBe(0);
    expect(at / 120).toBeGreaterThan(0.6);
    expect(at / 120).toBeLessThan(1.7);
  });

  it("begins again from the beginning the next time", () => {
    const p = begun();
    for (let i = 0; i < 900; i++) p.step();
    p.bring(["ninjas", "frost"], [20, 18]);
    expect(p.up(1)).toBe(0);
    expect(p.state.phase).not.toBe(MatchPhase.Over);
    expect(p.state.score[1]).toBe(18);
  });

  it("is up from the start for somebody who has asked for less motion", () => {
    const p = new Podium(5);
    p.bring(CLUBS, [14, 9], true);
    expect(p.up(1)).toBe(1);
    for (let i = 0; i < 300; i++) p.step();
    expect(p.up(1)).toBe(1);
  });
});
