import { describe, expect, it } from "vitest";
import { SIM_HZ } from "../../src/sim/constants";
import { EventType } from "../../src/sim/events";
import { HALF_LENGTH, HALF_WIDTH } from "../../src/sim/match/court";
import { Act, BallMode, MatchPhase, Play, Stop } from "../../src/sim/match/state";
import { IDEAL_TICK } from "../../src/sim/shot";
import { Fidget } from "./fidget";
import { Court } from "./harness";
import { FIVE, HANDS_ON } from "./rules";

const FULL_SHOT_CLOCK = HANDS_ON.shotClockSeconds * SIM_HZ;
const FULL_HALF = HANDS_ON.halfSeconds * SIM_HZ;

describe("the start", () => {
  it("holds both on their marks for a moment, then the ball is live", () => {
    const c = new Court();
    expect(c.s.phase).toBe(MatchPhase.Reset);
    const steps = c.until(() => c.s.phase === MatchPhase.Live, 600);
    expect(steps).toBeGreaterThan(60);
    expect(c.saw(EventType.BallReady)).toBe(true);
    expect(c.s.holder).toBe(0);
    // The opening wait is not taken off the clock.
    expect(c.s.clock).toBeGreaterThan(FULL_HALF - 3);
  });

  it("ignores a button held from before the ball is live", () => {
    const c = new Court();
    c.press(0);
    c.until(() => c.s.phase === MatchPhase.Live, 600);
    c.step(50);
    expect(c.player(0).act).toBe(Act.Free);
    c.release(0);
    c.step(2);
    expect(c.saw(EventType.Fake)).toBe(false);
    expect(c.s.holder).toBe(0);
  });
});

describe("the clocks", () => {
  it("the match clock runs down in play", () => {
    const c = Court.live();
    const before = c.s.clock;
    c.step(120);
    expect(c.s.clock).toBe(before - 120);
  });

  it("the shot clock runs while a team has the ball, and waits while a shot is in the air", () => {
    const c = Court.live();
    c.place(1, 6.5, 8);
    const before = c.s.shotClock;
    c.step(60);
    expect(c.s.shotClock).toBe(before - 60);
    c.placeFromHoop(0, 5);
    c.shoot(0, IDEAL_TICK);
    const atRelease = c.s.shotClock;
    c.step(40);
    expect(c.s.ballMode).toBe(BallMode.Shot);
    expect(c.s.shotClock).toBe(atRelease);
  });

  it("running out of shot clock gives the ball to the other team, where it was", () => {
    const c = Court.live();
    c.place(0, 2, 3);
    c.place(1, 5, -5);
    c.s.shotClock = 5;
    c.step(6);
    expect(c.s.phase).toBe(MatchPhase.Dead);
    expect(c.s.stop).toBe(Stop.ShotClock);
    expect(c.s.offence).toBe(1);
    expect(c.saw(EventType.Whistle)).toBe(true);
    expect(c.s.last.kind).toBe(Play.ShotClock);
    c.until(() => c.s.phase === MatchPhase.Live, 900);
    expect(c.s.holder).toBe(1);
    expect(c.s.shotClock).toBe(FULL_SHOT_CLOCK);
    expect(c.player(1).x).toBeCloseTo(2, 1);
    expect(c.player(1).z).toBeCloseTo(3, 1);
    // The defender starts between the ball and the basket it guards.
    expect(c.player(0).z).toBeGreaterThan(c.player(1).z + 1.5);
  });

  it("a shot that touches the rim gives a fresh shot clock, even to the shooting team", () => {
    let found = false;
    for (let late = 5; late <= 20 && !found; late++) {
      const c = Court.live();
      c.placeFromHoop(0, 5);
      c.place(1, 6.5, 8);
      c.give(0);
      c.s.shotClock = 400;
      c.shoot(0, IDEAL_TICK + late);
      c.until(() => c.s.ballMode !== BallMode.Shot, 900);
      if (c.s.ballMode !== BallMode.Loose || !c.s.rimSeen) continue;
      found = true;
      expect(c.s.shotClock).toBe(FULL_SHOT_CLOCK);
      // The shooter runs its own miss down.
      c.until(() => {
        const dx = c.s.ball.x - c.player(0).x;
        const dz = c.s.ball.z - c.player(0).z;
        const d = Math.hypot(dx, dz) || 1;
        c.stick(0, Math.round((7 * dx) / d), Math.round((7 * dz) / d));
        return c.s.holder === 0 || c.s.phase !== MatchPhase.Live;
      }, 1500);
      if (c.s.holder !== 0) continue;
      expect(c.s.offence).toBe(0);
      expect(c.s.shotClock).toBeGreaterThan(FULL_SHOT_CLOCK - 3);
      expect(c.s.stats[0]!.rebounds).toBe(1);
    }
    expect(found).toBe(true);
  });
});

describe("between plays", () => {
  it("the ball lies where it fell, off the seats if need be, and is tossed to whoever takes it", () => {
    let tosses = 0;
    for (const rules of [HANDS_ON, FIVE]) {
      for (let seed = 1; seed <= 3; seed++) {
        const c = new Court(rules, seed);
        const thumbs = [new Fidget(seed), new Fidget(seed + 50)];
        while (c.s.phase !== MatchPhase.Over && c.s.tick < 24000) {
          const before = c.s.ballMode;
          c.cmd[0] = thumbs[0]!.at(c.s.tick);
          c.cmd[1] = thumbs[1]!.at(c.s.tick);
          c.step();
          const b = c.s.ball;
          const speed = Math.hypot(b.x - b.px, b.y - b.py, b.z - b.pz) * SIM_HZ;
          expect(speed, `seed ${seed}, step ${c.s.tick}, phase ${c.s.phase}, mode ${c.s.ballMode}`).toBeLessThan(24);
          expect(Math.abs(b.x)).toBeLessThan(HALF_WIDTH + 3.5);
          expect(Math.abs(b.z)).toBeLessThan(HALF_LENGTH + 3.5);
          if (c.s.phase === MatchPhase.Reset && before === BallMode.Dead && c.s.ballMode === BallMode.Held) tosses++;
        }
      }
    }
    expect(tosses).toBeGreaterThan(30);
  });

  it("everyone makes their own way to their mark: never put there, never through anybody", () => {
    let walks = 0;
    for (const rules of [HANDS_ON, FIVE]) {
      for (let seed = 1; seed <= 3; seed++) {
        const c = new Court(rules, seed);
        const thumbs = [new Fidget(seed), new Fidget(seed + 50)];
        let walking = false;
        let closest = 9;
        while (c.s.phase !== MatchPhase.Over && c.s.tick < 24000) {
          c.cmd[0] = thumbs[0]!.at(c.s.tick);
          c.cmd[1] = thumbs[1]!.at(c.s.tick);
          c.step();
          const now = c.s.phase === MatchPhase.Reset;
          if (now || walking) {
            for (const p of c.s.players) {
              const speed = Math.hypot(p.x - p.px, p.z - p.pz) * SIM_HZ;
              expect(speed, `seed ${seed}, step ${c.s.tick}, phase ${c.s.phase}`).toBeLessThan(9);
            }
          }
          if (now) {
            for (const p of c.s.players) for (const q of c.s.players) if (p !== q) closest = Math.min(closest, Math.hypot(p.x - q.x, p.z - q.z));
          }
          if (walking && (c.s.phase === MatchPhase.Live || c.s.phase === MatchPhase.FreeThrow)) {
            walks++;
            for (const p of c.s.players) {
              // There, give or take a stride, or with so far to go that they are still running, if a little slower round somebody.
              const off = Math.hypot(p.x - p.markX, p.z - p.markZ);
              const flatOut = Math.hypot(p.vx, p.vz) > 4.5;
              expect(off < (c.s.phase === MatchPhase.FreeThrow ? 0.03 : 1.25) || flatOut, `seed ${seed}, step ${c.s.tick}: ${p.team}/${p.role} is ${off.toFixed(2)} m short`).toBe(true);
            }
            const taker = c.player(c.s.holder);
            expect(Math.hypot(taker.x - taker.markX, taker.z - taker.markZ)).toBeLessThan(0.2);
          }
          walking = now;
        }
        expect(closest).toBeGreaterThan(0.6);
      }
    }
    expect(walks).toBeGreaterThan(40);
  });

  it("nobody is sent to stand where somebody else is", () => {
    for (const rules of [HANDS_ON, FIVE]) {
      for (const [x, z] of [[0.1, 11.4], [-0.1, -11.4], [0, 10.4], [6.9, 11.4], [-6.9, -11.4], [0, 0]] as const) {
        for (const by of [0, 1]) {
          const c = Court.live(rules);
          c.give(by * rules.teamSize);
          c.place(by * rules.teamSize, x, z);
          c.s.shotClock = 1;
          c.until(() => c.s.phase === MatchPhase.Reset, 400);
          for (const p of c.s.players) {
            for (const q of c.s.players) {
              if (p !== q) expect(Math.hypot(p.markX - q.markX, p.markZ - q.markZ), `a ball at ${x}, ${z}`).toBeGreaterThan(0.8);
            }
          }
        }
      }
    }
  });

  it("the second half starts with the ball already in hand", () => {
    const c = Court.live();
    c.place(1, 4, 6);
    c.s.clock = 2;
    c.until(() => c.s.phase === MatchPhase.Break, 10);
    c.until(() => c.s.phase === MatchPhase.Reset, 900);
    expect(c.s.holder).toBe(1);
    expect(Math.hypot(c.s.ball.x - c.player(1).x, c.s.ball.z - c.player(1).z)).toBeLessThan(0.8);
  });
});

describe("after a basket", () => {
  it("the other team brings the ball in from under its own basket", () => {
    const c = Court.live();
    c.placeFromHoop(0, 5);
    c.place(1, 2, -8);
    c.give(0);
    c.shoot(0, IDEAL_TICK);
    c.until(() => c.s.phase === MatchPhase.Dead, 600);
    expect(c.s.stop).toBe(Stop.Basket);
    expect(c.s.offence).toBe(1);
    c.until(() => c.s.phase === MatchPhase.Reset, 600);
    const walk = c.until(() => c.s.phase === MatchPhase.Live, 900);
    expect(walk).toBeGreaterThan(60);
    expect(c.s.holder).toBe(1);
    // Team 1 defends the -z basket, so that is where it starts from.
    expect(c.player(1).z).toBeLessThan(-(HALF_LENGTH - 4));
    expect(Math.abs(c.player(0).z)).toBeLessThan(2);
    expect(c.s.shotClock).toBe(FULL_SHOT_CLOCK);
    // The team that scored keeps its run going; the ball is back in hand.
    expect(c.s.run[0]).toBe(1);
    expect(Math.hypot(c.s.ball.x - c.player(1).x, c.s.ball.z - c.player(1).z)).toBeLessThan(0.8);
  });
});

describe("out of bounds", () => {
  /** A ball rolling over the +x side line, last touched by `toucher`, with this much of the shot clock left. */
  function rollOut(toucher: number, left = 1000): Court {
    const c = Court.live();
    c.place(0, -3, 6);
    c.place(1, -3, -6);
    c.give(0);
    c.s.shotClock = left;
    c.s.holder = -1;
    c.s.ballMode = BallMode.Loose;
    c.s.lastTouch = toucher;
    const b = c.s.ball;
    b.x = 6.6;
    b.y = 0.4;
    b.z = 2;
    b.vx = 4;
    b.vy = 0;
    b.vz = 0;
    b.done = true;
    c.until(() => c.s.phase === MatchPhase.Dead, 600);
    return c;
  }

  it("goes to the team that did not touch it last, at that spot", () => {
    const c = rollOut(0);
    expect(c.s.stop).toBe(Stop.Out);
    expect(c.s.offence).toBe(1);
    expect(c.saw(EventType.Whistle)).toBe(true);
    expect(c.s.last.kind).toBe(Play.Out);
    c.until(() => c.s.phase === MatchPhase.Live, 900);
    expect(c.s.holder).toBe(1);
    expect(c.player(1).x).toBeGreaterThan(HALF_WIDTH - 1.2);
    expect(c.player(1).x).toBeLessThan(HALF_WIDTH);
    expect(c.player(1).z).toBeCloseTo(2, 0);
    expect(c.s.shotClock).toBe(FULL_SHOT_CLOCK);
  });

  it("stays with the team that had it if the other side knocked it out, on the same shot clock", () => {
    const c = rollOut(1);
    expect(c.s.offence).toBe(0);
    c.until(() => c.s.phase === MatchPhase.Live, 900);
    expect(c.s.holder).toBe(0);
    expect(c.s.shotClock).toBe(1000);
  });

  it("then has at least the time it takes to bring the ball the length of the court", () => {
    const c = rollOut(1, 200);
    expect(c.s.offence).toBe(0);
    c.until(() => c.s.phase === MatchPhase.Live, 900);
    expect(c.s.shotClock).toBe(8 * SIM_HZ);
  });
});

describe("halves", () => {
  it("half time comes when the clock runs out, then team 1 starts the second half", () => {
    const c = Court.live();
    c.s.clock = 3;
    c.step(4);
    expect(c.s.phase).toBe(MatchPhase.Break);
    expect(c.saw(EventType.Buzzer)).toBe(true);
    c.until(() => c.s.phase === MatchPhase.Live, 1500);
    expect(c.s.half).toBe(2);
    expect(c.s.clock).toBeGreaterThan(FULL_HALF - 3);
    expect(c.s.holder).toBe(1);
    expect(c.player(1).z).toBeLessThan(-(HALF_LENGTH - 4));
  });

  it("two players who meet as the half ends do not stop inside each other", () => {
    const c = Court.live();
    c.place(0, 0, 0.5);
    c.place(1, 0, -0.5);
    c.player(0).vz = -5;
    c.player(1).vz = 5;
    c.s.clock = 1;
    let closest = 9;
    c.step();
    expect(c.s.phase).toBe(MatchPhase.Break);
    for (let k = 0; k < 60; k++) {
      c.step();
      closest = Math.min(closest, Math.abs(c.player(0).z - c.player(1).z));
    }
    expect(closest).toBeGreaterThan(0.7);
  });

  it("a shot in the air at the buzzer counts", () => {
    const c = Court.live();
    c.placeFromHoop(0, 5);
    c.place(1, 6.5, 8);
    c.give(0);
    c.shoot(0, IDEAL_TICK);
    c.s.clock = 2;
    c.step(10);
    expect(c.s.phase).toBe(MatchPhase.Live);
    c.until(() => c.s.phase === MatchPhase.Break, 900);
    expect(c.s.score).toEqual([2, 0]);
  });

  it("a shot not yet let go at the buzzer does not", () => {
    const c = Court.live();
    c.placeFromHoop(0, 5);
    c.place(1, 6.5, 8);
    c.give(0);
    c.press(0);
    c.step(50);
    c.s.clock = 2;
    c.step(5);
    expect(c.s.phase).toBe(MatchPhase.Break);
    c.release(0);
    c.step(300);
    expect(c.s.score).toEqual([0, 0]);
  });

  it("the match ends after the second half, and the higher score wins", () => {
    const c = Court.live();
    c.s.half = 2;
    c.s.score[0] = 4;
    c.s.score[1] = 2;
    c.s.clock = 2;
    c.step(5);
    expect(c.s.phase).toBe(MatchPhase.Over);
    expect(c.s.winner).toBe(0);
    expect(c.saw(EventType.Over)).toBe(true);
  });

  it("leaves everybody looking where they look, once it is over and the ball is down", () => {
    const c = Court.live(HANDS_ON, 4);
    c.s.half = 2;
    c.s.clock = 1;
    c.s.score[0] = 9;
    c.s.ballMode = BallMode.Loose;
    c.s.holder = -1;
    c.until(() => c.s.phase === MatchPhase.Over, 900);
    const p = c.player(0);
    const { fx, fz } = p;
    // The ball rolls round behind them.
    c.s.ball.x = p.x - fx * 2;
    c.s.ball.z = p.z - fz * 2;
    c.step(120);
    expect(c.player(0).fx * fx + c.player(0).fz * fz).toBeGreaterThan(0.99);
  });

  it("a tie goes to the next basket", () => {
    const c = Court.live();
    c.s.half = 2;
    c.s.score[0] = 6;
    c.s.score[1] = 6;
    c.s.clock = 2;
    c.step(5);
    expect(c.s.phase).toBe(MatchPhase.Live);
    expect(c.s.half).toBe(3);
    expect(c.s.winner).toBe(-1);
    c.placeFromHoop(1, 4);
    c.place(0, 6.5, -8);
    c.give(1);
    c.shoot(1, IDEAL_TICK);
    c.until(() => c.s.phase === MatchPhase.Over, 900);
    expect(c.s.winner).toBe(1);
    expect(c.s.score).toEqual([6, 8]);
  });

  it("the score cannot change once the match is over", () => {
    const c = Court.live();
    c.s.half = 2;
    c.s.score[0] = 4;
    c.s.clock = 1;
    c.step(3);
    expect(c.s.phase).toBe(MatchPhase.Over);
    c.press(1);
    c.step(200);
    c.release(1);
    c.step(400);
    expect(c.s.score).toEqual([4, 0]);
    expect(c.s.winner).toBe(0);
  });
});
