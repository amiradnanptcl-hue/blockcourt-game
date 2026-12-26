import { describe, expect, it } from "vitest";
import { EASY, HARD } from "../../src/levels/oneOnOne";
import { EventType } from "../../src/sim/events";
import { hashState } from "../../src/sim/hash";
import { HOOP_Z } from "../../src/sim/match/court";
import { think } from "../../src/sim/match/cpu";
import type { MatchRules, Skill } from "../../src/sim/match/rules";
import { Act, BallMode, MatchPhase } from "../../src/sim/match/state";
import { IDEAL_TICK } from "../../src/sim/shot";
import { Court } from "./harness";
import { STEADY } from "./rules";

const against = (skill: Skill): MatchRules => ({ halfSeconds: 90, shotClockSeconds: 12, teamSize: 1, skills: [null, skill], mates: [skill, skill], guide: 0 });
/** Keeps its distance, never reaches, never jumps. */
const QUIET: Skill = { ...STEADY, stealRate: 0, blockRate: 0, fakeBite: 0, positionError: 0, react: 8, pace: 1 };

/** The computer in slot 1 with the ball under its own basket, and the person out of the way. */
function computerHasBall(skill: Skill, seed: number): Court {
  const c = Court.live(against(skill), seed);
  c.place(0, -7, 11);
  c.place(1, 0, -9);
  c.give(1);
  return c;
}

/** The person in slot 0 standing with the ball five metres from its basket. */
function personHasBall(skill: Skill, seed = 1): Court {
  const c = Court.live(against(skill), seed);
  c.placeFromHoop(0, 5);
  c.give(0);
  c.place(1, 2, -HOOP_Z + 1);
  return c;
}

const hoopSide = (c: Court): number => {
  const h = c.player(0);
  const d = c.player(1);
  const hx = -h.x;
  const hz = -HOOP_Z - h.z;
  const rx = d.x - h.x;
  const rz = d.z - h.z;
  return (hx * rx + hz * rz) / (Math.hypot(hx, hz) * Math.hypot(rx, rz));
};
const gap = (c: Court): number => Math.hypot(c.player(1).x - c.player(0).x, c.player(1).z - c.player(0).z);

describe("the computer", () => {
  it("only speaks through its command: thinking changes nothing but its own mind and the generator", () => {
    const c = Court.live(against(STEADY), 3);
    c.step(40);
    const before = structuredClone(c.s);
    const command = think(c.s, STEADY, 1);
    expect(Number.isInteger(command)).toBe(true);
    const after = structuredClone(c.s);
    after.brains = before.brains;
    after.rng = before.rng;
    expect(after).toEqual(before);
  });

  it("is the same every time for the same seed, and different for another", () => {
    const run = (seed: number): string => {
      const c = new Court(against(STEADY), seed);
      c.stick(0, 0, -7);
      c.step(4000);
      return hashState(c.s);
    };
    expect(run(11)).toBe(run(11));
    expect(run(11)).not.toBe(run(12));
  });
});

describe("the computer with the ball", () => {
  it("brings it up the court and shoots from inside its range, well within the shot clock", () => {
    let makes = 0;
    const tries = 16;
    for (let seed = 1; seed <= tries; seed++) {
      const c = computerHasBall({ ...STEADY, aimSpread: 16 }, seed);
      // The person stands in the lane and does nothing, so the shot has to come from range.
      c.place(0, 0, HOOP_Z - 1.5);
      const steps = c.until(() => c.s.ballMode === BallMode.Shot, 12 * 120);
      expect(steps).toBeLessThan(10 * 120);
      const p = c.player(1);
      expect(Math.hypot(p.x, HOOP_Z - p.z)).toBeLessThan(STEADY.shotRange + 0.3);
      c.until(() => c.s.ballMode !== BallMode.Shot, 900);
      if (c.s.score[1]! > 0) makes++;
    }
    // Open shots from a loose shooter: it should make a fair share, and miss some too.
    expect(makes).toBeGreaterThanOrEqual(4);
    expect(makes).toBeLessThan(tries);
  });

  it("gets a shot away when the shot clock is nearly out, even from too far", () => {
    const c = computerHasBall(STEADY, 5);
    c.place(1, 0, -1);
    c.s.shotClock = 170;
    c.until(() => c.s.ballMode === BallMode.Shot || c.s.phase !== MatchPhase.Live, 400);
    expect(c.s.ballMode).toBe(BallMode.Shot);
  });

  it("does not shoot with a defender in its face when it has time", () => {
    const c = computerHasBall({ ...STEADY, openNeed: 2.2 }, 2);
    c.placeFromHoop(1, 5);
    // The person stands a metre in front of it with hands up, and stays there.
    c.place(0, 0, HOOP_Z - 4);
    c.press(0);
    c.step(120);
    expect(c.s.stats[1]!.shots).toBe(0);
  });
});

describe("the computer defending", () => {
  it("gets between the ball and its basket, at its guarding distance", () => {
    const c = personHasBall(QUIET);
    c.place(1, -5, -9);
    c.step(360);
    expect(hoopSide(c)).toBeGreaterThan(0.9);
    expect(gap(c)).toBeGreaterThan(QUIET.guardGap - 0.4);
    expect(gap(c)).toBeLessThan(QUIET.guardGap + 0.4);
  });

  it("stays in front of a handler who moves", () => {
    const c = personHasBall(QUIET);
    c.step(240);
    let inFront = 0;
    let samples = 0;
    for (let leg = 0; leg < 4; leg++) {
      c.stick(0, leg % 2 === 0 ? 7 : -7, 0);
      for (let k = 0; k < 4; k++) {
        c.step(30);
        samples++;
        if (hoopSide(c) > 0.6) inFront++;
      }
    }
    expect(inFront / samples).toBeGreaterThan(0.8);
  });

  it("gets a hand to a shot taken in its face, if it is the blocking kind", () => {
    const c = personHasBall({ ...QUIET, guardGap: 0.9, blockRate: 1 });
    c.step(300);
    c.shoot(0, IDEAL_TICK);
    c.step(20);
    expect(c.saw(EventType.Block)).toBe(true);
  });

  it("stays on the floor until the ball is gone, if it is not", () => {
    const c = personHasBall({ ...QUIET, guardGap: 0.9 });
    c.step(300);
    c.press(0);
    c.step(IDEAL_TICK);
    expect(c.player(1).act).toBe(Act.Up);
    expect(c.saw(EventType.Leap)).toBe(false);
    c.release(0);
    c.step();
    expect(c.s.last.contest).toBeGreaterThan(0.8);
    c.until(() => c.s.ballMode !== BallMode.Shot, 900);
    expect(c.saw(EventType.Block)).toBe(false);
    expect(c.s.score).toEqual([2, 0]);
  });

  it("leaves the floor for a pump fake if it is the biting kind", () => {
    const c = personHasBall({ ...QUIET, guardGap: 1, blockRate: 1, fakeBite: 1 });
    c.step(300);
    c.shoot(0, 30);
    c.step(10);
    expect(c.saw(EventType.Fake)).toBe(true);
    expect(c.saw(EventType.Leap)).toBe(true);
  });

  it("keeps its feet through a pump fake if it is not, and is ready again afterwards", () => {
    const c = personHasBall({ ...QUIET, guardGap: 1, blockRate: 1, fakeBite: 0 });
    c.step(300);
    c.shoot(0, 30);
    c.step(60);
    expect(c.saw(EventType.Leap)).toBe(false);
    expect(c.saw(EventType.Reach)).toBe(false);
    expect(c.player(1).act).toBe(Act.Free);
    expect(c.s.holder).toBe(0);
  });

  it("takes a ball left within its reach, if it is the stealing kind", () => {
    const c = personHasBall({ ...QUIET, guardGap: 0.8, stealRate: 1 });
    // Running at a defender who stands that close puts the ball in its hands.
    c.step(240);
    c.stick(0, 0, -7);
    c.until(() => c.s.holder === 1, 600);
    expect(c.s.stats[1]!.steals).toBe(1);
  });

  it("times its reach for the ball coming down to the floor: with sure timing the first one lands", () => {
    for (let seed = 1; seed <= 16; seed++) {
      const c = personHasBall({ ...QUIET, guardGap: 0.8, stealRate: 1, aimSpread: 0 }, seed);
      c.step(240);
      c.stick(0, 0, -7);
      c.until(() => c.saw(EventType.Reach), 900);
      c.step(8);
      expect(c.s.holder, `seed ${seed}`).toBe(1);
    }
  });

  it("mistimes some of them when its timing is loose, and is left off balance", () => {
    let missed = 0;
    for (let seed = 1; seed <= 16; seed++) {
      const c = personHasBall({ ...QUIET, guardGap: 0.8, stealRate: 1, aimSpread: 17 }, seed);
      c.step(240);
      c.stick(0, 0, -7);
      c.until(() => c.saw(EventType.Reach), 900);
      c.step(8);
      if (c.s.holder === 0) {
        missed++;
        expect(c.player(1).act).toBe(Act.Stun);
      }
    }
    expect(missed).toBeGreaterThan(1);
    expect(missed).toBeLessThan(12);
  });

  it("never reaches if it is not", () => {
    const c = personHasBall({ ...QUIET, guardGap: 0.8 });
    c.step(240);
    c.stick(0, 0, -7);
    c.step(360);
    expect(c.saw(EventType.Reach)).toBe(false);
    expect(c.s.holder).toBe(0);
  });

  it("runs down a loose ball", () => {
    const c = personHasBall(QUIET);
    c.place(0, -7, 11);
    c.place(1, 4, -6);
    c.s.holder = -1;
    c.s.ballMode = BallMode.Loose;
    c.s.ball.done = true;
    c.s.ball.x = 0;
    c.s.ball.y = 0.12;
    c.s.ball.z = 0;
    c.until(() => c.s.holder === 1, 480);
    expect(c.s.offence).toBe(1);
  });
});

describe("two computers", () => {
  const finite = (c: Court): boolean =>
    [c.s.ball.x, c.s.ball.y, c.s.ball.z, ...c.s.players.flatMap((p) => [p.x, p.z, p.vx, p.vz, p.fx, p.fz])].every(Number.isFinite);

  function play(skills: readonly [Skill, Skill], seed: number): Court {
    const c = new Court({ halfSeconds: 90, shotClockSeconds: 12, teamSize: 1, skills, mates: skills, guide: 0 }, seed);
    c.until(() => c.s.phase === MatchPhase.Over, 120 * 400);
    return c;
  }

  it("play a whole match to a result, with shots, makes and misses on both sides", () => {
    const shots = [0, 0];
    const makes = [0, 0];
    for (let seed = 1; seed <= 6; seed++) {
      const c = play([HARD, EASY], seed);
      expect(finite(c)).toBe(true);
      expect(c.s.winner).toBeGreaterThanOrEqual(0);
      for (const team of [0, 1]) {
        const st = c.s.stats[team]!;
        // Both sides get to play. The harder one once needed only five shots to win.
        expect(st.shots, `seed ${seed} team ${team}`).toBeGreaterThan(3);
        shots[team]! += st.shots;
        makes[team]! += st.makes;
      }
      expect(c.s.score[0]! + c.s.score[1]!).toBeGreaterThan(10);
    }
    for (const team of [0, 1]) {
      expect(makes[team]).toBeGreaterThan(0);
      expect(makes[team]).toBeLessThan(shots[team]!);
    }
  });

  it("the harder one wins most matches, whichever end it plays from", () => {
    let hardWins = 0;
    const matches = 16;
    for (let seed = 1; seed <= matches / 2; seed++) {
      if (play([HARD, EASY], seed).s.winner === 0) hardWins++;
      if (play([EASY, HARD], seed).s.winner === 1) hardWins++;
    }
    expect(hardWins).toBeGreaterThanOrEqual(12);
  });

  it("neither end of the court is favoured", () => {
    let first = 0;
    const matches = 30;
    for (let seed = 1; seed <= matches; seed++) if (play([STEADY, STEADY], seed).s.winner === 0) first++;
    expect(first).toBeGreaterThan(matches * 0.25);
    expect(first).toBeLessThan(matches * 0.75);
  });
});
