// How the computer plays in a team: with the ball, without it, and in defence. Most of
// these watch whole matches between two computer teams, so they take a few seconds.
import { describe, expect, it } from "vitest";
import { EASY, HARD } from "../../src/levels/oneOnOne";
import { attackSign, HOOP_Z } from "../../src/sim/match/court";
import type { MatchRules, Skill } from "../../src/sim/match/rules";
import { Act, BallMode, matchupOf, MatchPhase, teamOf } from "../../src/sim/match/state";
import { Court } from "./harness";
import { FIVE, FIVE_STILL, FIVE_WATCH, STEADY, THREE_WATCH } from "./rules";

const FIVE_HANDS: MatchRules = { ...FIVE_STILL, mates: [STEADY, STEADY] };

function toHoop(c: Court, i: number): number {
  const p = c.player(i);
  return Math.hypot(p.x, attackSign(p.team) * HOOP_Z - p.z);
}

/** Plays a whole match and calls `look` at every step of live play with the ball in hand in a set attack. */
function watch(rules: MatchRules, seed: number, look?: (c: Court) => void): Court {
  const c = new Court(rules, seed);
  let steps = 0;
  while (c.s.phase !== MatchPhase.Over && steps++ < 120 * 400) {
    c.step();
    const s = c.s;
    if (look && s.phase === MatchPhase.Live && s.ballMode === BallMode.Held && toHoop(c, s.holder) < 9 && s.tick - s.heldSince > 60) look(c);
  }
  return c;
}

const against = (a: Skill, b: Skill): MatchRules => ({ ...FIVE_WATCH, skills: [a, b], mates: [a, b] });

describe("two computer teams of five", () => {
  it("play a whole match in which both shoot, score, pass and rebound", () => {
    const points = [0, 0];
    const shots = [0, 0];
    const passes = [0, 0];
    let rebounds = 0;
    for (const seed of [1, 2, 3]) {
      const s = watch(FIVE_WATCH, seed).s;
      expect(s.phase).toBe(MatchPhase.Over);
      for (const t of [0, 1]) {
        points[t]! += s.score[t]!;
        shots[t]! += s.stats[t]!.shots;
        passes[t]! += s.stats[t]!.passes;
        rebounds += s.stats[t]!.rebounds;
      }
      for (const p of s.players) expect([p.x, p.z, p.vx, p.vz, p.fx, p.fz].every(Number.isFinite)).toBe(true);
    }
    for (const t of [0, 1]) {
      expect(points[t]!).toBeGreaterThan(12);
      expect(shots[t]!).toBeGreaterThan(15);
      expect(passes[t]!).toBeGreaterThan(20);
    }
    expect(rebounds).toBeGreaterThan(4);
  });

  it("do not throw the ball away: most passes arrive", () => {
    const s = watch(FIVE_WATCH, 3).s;
    const passes = s.stats[0]!.passes + s.stats[1]!.passes;
    const steals = s.stats[0]!.steals + s.stats[1]!.steals;
    expect(steals).toBeLessThan(passes * 0.35);
  });

  it("play three a side as well", () => {
    const s = watch(THREE_WATCH, 4).s;
    expect(s.players.length).toBe(6);
    expect(s.phase).toBe(MatchPhase.Over);
    expect(s.stats[0]!.shots + s.stats[1]!.shots).toBeGreaterThan(10);
    expect(s.stats[0]!.passes + s.stats[1]!.passes).toBeGreaterThan(10);
  });

  it("the better team wins more often, from either end", () => {
    let hard = 0;
    for (let seed = 1; seed <= 3; seed++) {
      if (watch(against(HARD, EASY), seed).s.winner === 0) hard++;
      if (watch(against(EASY, HARD), seed).s.winner === 1) hard++;
    }
    expect(hard).toBeGreaterThanOrEqual(4);
  });
});

describe("a team with the ball", () => {
  it("spreads out: nobody stands on top of whoever has it", () => {
    let looks = 0;
    let crowded = 0;
    watch(FIVE_WATCH, 5, (c) => {
      const s = c.s;
      const holder = c.player(s.holder);
      const first = teamOf(s, s.holder) * s.size;
      looks++;
      for (let k = first; k < first + s.size; k++) {
        const p = c.player(k);
        // A run to the basket goes past the ball. Standing next to it does not count as one.
        if (k !== s.holder && s.brains[k]!.cutT === 0 && Math.hypot(p.x - holder.x, p.z - holder.z) < 2) crowded++;
      }
    });
    expect(looks).toBeGreaterThan(1000);
    expect(crowded / looks).toBeLessThan(0.15);
  });

  it("the one who gave a pass runs to the basket once it is caught", () => {
    const c = Court.live(FIVE_HANDS);
    c.place(0, 0, -2);
    c.place(1, -5, -4);
    c.place(2, 5, -4);
    c.place(3, -3, -8);
    c.place(4, 3, -8);
    c.give(0);
    c.step();
    const before = toHoop(c, 0);
    c.stick(0, 7, 0);
    c.throw(0);
    c.stick(0, 0, 0);
    c.until(() => c.s.ballMode === BallMode.Held, 200);
    expect(c.s.holder).toBe(2);
    expect(c.s.brains[0]!.cutT).toBeGreaterThan(0);
    c.step(150);
    expect(toHoop(c, 0)).toBeLessThan(before - 3);
  });

  it("sends somebody to the basket without the ball now and then", () => {
    let near = 0;
    watch(FIVE_WATCH, 6, (c) => {
      const s = c.s;
      const first = teamOf(s, s.holder) * s.size;
      for (let k = first; k < first + s.size; k++) if (k !== s.holder && s.brains[k]!.cutT > 0 && toHoop(c, k) < 4) near++;
    });
    expect(near).toBeGreaterThan(100);
  });
});

describe("a team without the ball", () => {
  it("keeps each defender between its own player and the basket", () => {
    let looks = 0;
    let goalSide = 0;
    watch(FIVE_WATCH, 7, (c) => {
      const s = c.s;
      const first = (1 - teamOf(s, s.holder)) * s.size;
      const sign = attackSign(teamOf(s, s.holder));
      for (let k = first; k < first + s.size; k++) {
        const man = c.player(matchupOf(s, k));
        const p = c.player(k);
        looks++;
        if (Math.hypot(p.x, sign * HOOP_Z - p.z) < Math.hypot(man.x, sign * HOOP_Z - man.z) + 0.3) goalSide++;
      }
    });
    expect(looks).toBeGreaterThan(5000);
    expect(goalSide / looks).toBeGreaterThan(0.8);
  });

  it("sends the nearest defender across when the ball gets past the one guarding it", () => {
    const c = Court.live(FIVE);
    const s = c.s;
    // Team 0 attacks towards -z. Its ball handler is 5 m out with its defender left behind it.
    c.place(0, 0, -HOOP_Z + 5);
    c.place(5, 0, -HOOP_Z + 8);
    c.player(5).act = Act.Stun;
    c.player(5).stun = 300;
    c.place(1, -5.3, -HOOP_Z + 5.4);
    c.place(6, -4.2, -HOOP_Z + 4.6);
    c.place(2, 5.3, -HOOP_Z + 5.4);
    c.place(7, 4.2, -HOOP_Z + 4.6);
    c.place(3, -6.8, -HOOP_Z + 1);
    c.place(8, -5.6, -HOOP_Z + 0.9);
    c.place(4, 2.7, -HOOP_Z + 1.4);
    c.place(9, 2, -HOOP_Z + 0.9);
    c.give(0);
    c.step(50);
    const helpers = [6, 7, 8, 9].filter((k) => s.brains[k]!.helpOn === 0);
    expect(helpers.length).toBe(1);
    const helper = helpers[0]!;
    const before = Math.hypot(c.player(helper).x - c.player(0).x, c.player(helper).z - c.player(0).z);
    c.step(80);
    const after = Math.hypot(c.player(helper).x - c.player(0).x, c.player(helper).z - c.player(0).z);
    expect(after).toBeLessThan(before - 1);
    expect(after).toBeLessThan(2.2);
  });

  it("leaves its players alone again once the ball is passed on", () => {
    const c = Court.live(FIVE);
    const s = c.s;
    c.place(0, 0, -HOOP_Z + 5);
    c.place(5, 0, -HOOP_Z + 8);
    c.player(5).act = Act.Stun;
    c.player(5).stun = 300;
    c.give(0);
    c.step(50);
    expect(s.brains.some((b) => b.helpOn === 0)).toBe(true);
    c.stick(0, -7, 0);
    c.throw(0);
    c.stick(0, 0, 0);
    c.until(() => s.ballMode === BallMode.Held, 300);
    c.step(40);
    expect(s.brains.some((b) => b.helpOn === 0)).toBe(false);
  });
});
