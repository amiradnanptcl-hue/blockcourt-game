// How the computer goes at the basket: what a person sees when it has the ball.
import { describe, expect, it } from "vitest";
import { fiveASide, TEAM_EASY } from "../../src/levels/fiveASide";
import { MEDIUM } from "../../src/levels/oneOnOne";
import { EventType } from "../../src/sim/events";
import { dunks, finishes } from "../../src/sim/finish";
import { attackSign, HOOP_Z } from "../../src/sim/match/court";
import type { MatchRules, Skill } from "../../src/sim/match/rules";
import { pointsFrom } from "../../src/sim/rules";
import { Act, BallMode, MatchPhase, Play } from "../../src/sim/match/state";
import { Court } from "./harness";
import { FIVE_WATCH, STEADY } from "./rules";

const ONE: MatchRules = { halfSeconds: 90, shotClockSeconds: 12, teamSize: 1, skills: [null, STEADY], mates: [STEADY, STEADY], guide: 0 };
const five = (a: Skill, b: Skill): MatchRules => ({ ...FIVE_WATCH, skills: [a, b], mates: [a, b] });
/** The computer's next look at the play is so far off that whatever it does, it does without one. */
const NEVER = 6000;

describe("the computer going at the basket", () => {
  it("takes a dunk the moment it is on, and does not wait for its next look", () => {
    const c = Court.live(ONE, 4);
    c.place(0, -7, -11);
    c.placeFromHoop(1, 5.5);
    c.give(1);
    c.step(2);
    const brain = c.s.brains[1]!;
    brain.until = c.s.tick + NEVER;
    brain.tx = 0;
    brain.tz = HOOP_Z - 0.5;
    c.until(() => c.player(1).act === Act.Shoot, 240);
    expect(dunks(c.player(1).kind)).toBe(true);
  });

  it("knows what it will do with the ball as it arrives", () => {
    const c = Court.live(ONE, 4);
    // Open for a jump shot, but not so open that it would sooner run in.
    c.placeFromHoop(1, 5.5);
    c.place(0, 0, HOOP_Z - 3);
    c.s.brains[1]!.until = c.s.tick + NEVER;
    c.give(1);
    c.step(4);
    expect(c.player(1).act).toBe(Act.Shoot);
  });

  it("does not change hands with the ball still on its way into them", () => {
    const early = new Set<number>();
    for (let seed = 1; seed <= 4; seed++) {
      const c = new Court(five({ ...STEADY, drive: 1 }, { ...STEADY, drive: 1 }), seed);
      while (c.s.phase !== MatchPhase.Over) {
        const settling = c.s.catchT > 1;
        c.step();
        for (let e = 0; e < c.ev.count; e++) if (settling && c.ev.items[e]?.type === EventType.Cross) early.add(c.s.tick);
      }
    }
    expect(early.size).toBe(0);
  });

  it("does not stand about under the basket with the ball", () => {
    let long = 0;
    const matches = 8;
    for (let seed = 1; seed <= matches; seed++) {
      const c = new Court(five(TEAM_EASY, TEAM_EASY), seed);
      let who = -1;
      let spell = 0;
      while (c.s.phase !== MatchPhase.Over) {
        c.step();
        const s = c.s;
        const p = s.phase === MatchPhase.Live && s.ballMode === BallMode.Held ? s.players[s.holder] : undefined;
        const inside = p !== undefined && p.act === Act.Free && Math.hypot(p.x, attackSign(p.team) * HOOP_Z - p.z) < 3;
        spell = inside && who === s.holder ? spell + 1 : 0;
        who = inside ? s.holder : -1;
        if (spell === 240) long++;
      }
    }
    // Two seconds is an age there. It used to happen once or twice in every match.
    expect(long / matches).toBeLessThan(0.7);
  });

  it("brings the ball up the floor, and seldom throws it the length of it", () => {
    for (const { name, rules } of fiveASide) {
      const skill = rules.skills[1]!;
      let restarts = 0;
      let long = 0;
      for (let seed = 1; seed <= 4; seed++) {
        const c = new Court({ ...rules, skills: [skill, skill], mates: [skill, skill] }, seed);
        let was: number = c.s.phase;
        /** The team that has just brought the ball in and has not passed it yet, or -1. */
        let fresh = -1;
        while (c.s.phase !== MatchPhase.Over) {
          c.step();
          const s = c.s;
          if (was === MatchPhase.Reset && s.phase === MatchPhase.Live) {
            restarts++;
            fresh = s.offence;
          }
          was = s.phase;
          if (fresh >= 0 && s.offence !== fresh) fresh = -1;
          for (let e = 0; e < c.ev.count && fresh >= 0; e++) {
            if (c.ev.items[e]?.type !== EventType.Pass) continue;
            if (c.ev.items[e]!.strength > 10) long++;
            fresh = -1;
          }
        }
      }
      expect(restarts, name).toBeGreaterThan(30);
      // It was three of every four, always to the same player, thirteen metres off.
      expect(long / restarts, name).toBeLessThan(0.2);
    }
  });

  describe("free behind the line", () => {
    /** The computer catches the ball out on the wing, its defender `gap` metres nearer the basket. Whether it shoots from there. */
    const shoots = (three: number, gap: number): boolean => {
      const c = Court.live({ ...ONE, skills: [null, { ...STEADY, three }] }, 4);
      c.placeFromHoop(1, 7.4);
      c.place(0, 0, HOOP_Z - 7.4 + gap);
      c.give(1);
      c.step(3);
      const p = c.player(1);
      return p.act === Act.Shoot && !finishes(p.kind);
    };

    it("lets it fly, if it has a mind to", () => {
      expect(shoots(1, 3)).toBe(true);
      expect(shoots(0, 3)).toBe(false);
    });

    it("but not with a defender there", () => {
      expect(shoots(1, 1.6)).toBe(false);
    });

    it("so every level takes some threes, and none lives on them", () => {
      for (const { name, rules } of fiveASide) {
        const skill = rules.skills[1]!;
        let all = 0;
        let threes = 0;
        for (let seed = 1; seed <= 6; seed++) {
          const c = new Court({ ...rules, skills: [skill, skill], mates: [skill, skill] }, seed);
          while (c.s.phase !== MatchPhase.Over) {
            c.step();
            for (let e = 0; e < c.ev.count; e++) {
              if (c.ev.items[e]?.type !== EventType.Release || c.s.last.kind !== Play.Release || c.s.phase !== MatchPhase.Live) continue;
              all++;
              const by = c.player(c.s.ballMode === BallMode.Held ? c.s.holder : c.s.shooter);
              if (pointsFrom(by.x, HOOP_Z - Math.abs(by.z)) === 3) threes++;
            }
          }
        }
        expect(all, name).toBeGreaterThan(50);
        // About 14% on Medium and Hard. It was 3% on Medium, and the wings never shot from where they stand.
        expect(threes / all, name).toBeGreaterThan(0.08);
        expect(threes / all, name).toBeLessThan(0.45);
      }
    });
  });

  it("with a mind for the basket it settles for far fewer jump shots", () => {
    const jumpers = [0, 0];
    const all = [0, 0];
    const a = { ...MEDIUM, drive: 1 };
    const b = { ...MEDIUM, drive: 0 };
    for (let seed = 1; seed <= 24; seed++) {
      const c = new Court({ ...ONE, skills: [a, b], mates: [a, b] }, seed);
      while (c.s.phase !== MatchPhase.Over) {
        c.step();
        for (let e = 0; e < c.ev.count; e++) {
          if (c.ev.items[e]?.type !== EventType.Release || c.s.last.kind !== Play.Release || c.s.phase !== MatchPhase.Live) continue;
          const by = c.player(c.s.ballMode === BallMode.Held ? c.s.holder : c.s.shooter);
          all[by.team]!++;
          if (!finishes(by.kind)) jumpers[by.team]!++;
        }
      }
    }
    expect(all[0]).toBeGreaterThan(100);
    // Over 64 matches it was 28% of its shots against 64%.
    expect(jumpers[0]! / all[0]!).toBeLessThan((jumpers[1]! / all[1]!) * 0.6);
  });
});
