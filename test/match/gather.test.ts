// How the ball gets from a dribble into both hands, for a pass or for a shot, and how a pass leaves them.
import { describe, expect, it } from "vitest";
import { BALL_RADIUS } from "../../src/sim/constants";
import { EventType } from "../../src/sim/events";
import { PUSH_TICK } from "../../src/sim/match/dribble";
import { Act, BallMode, MatchPhase } from "../../src/sim/match/state";
import { CROSS_COOL, DRIBBLE_TICKS } from "../../src/sim/match/tuning";
import { Court } from "./harness";
import { FIVE_STILL, HANDS_ON } from "./rules";

/** Five a side with player 0 dribbling `bounce` steps into a bounce, a team-mate at each side and nobody near. */
function dribbling(bounce: number): Court {
  const c = Court.live(FIVE_STILL);
  for (let i = 0; i < 10; i++) c.place(i, i < 5 ? 0 : 6, i < 5 ? 2 + i : 6 + (i - 5));
  c.place(0, 0, -2);
  c.place(1, -5, -2);
  c.place(2, 5, -2);
  c.give(0);
  c.step(2);
  c.until(() => c.s.bounce === bounce, 200);
  c.seen.length = 0;
  return c;
}

/** Throws to the right and gives the ball's place at every step until it has gone. */
function thrown(c: Court): { y: number[]; ticks: number } {
  c.stick(0, 7, 0);
  const y = [c.s.ball.y];
  c.pass(0);
  c.stick(0, 0, 0);
  let ticks = 1;
  while (c.s.ballMode === BallMode.Held && ticks < 100) {
    y.push(c.s.ball.y);
    c.step();
    ticks++;
  }
  return { y, ticks };
}

const EVERY = [0, 6, 12, 18, 24, 36, 48, PUSH_TICK, PUSH_TICK + 6, PUSH_TICK + 12, DRIBBLE_TICKS - 1];

describe("a pass out of a dribble", () => {
  it("leaves from in front of the chest, on the side of whoever it is for, wherever the bounce was", () => {
    for (const bounce of EVERY) {
      const c = dribbling(bounce);
      thrown(c);
      expect(c.s.ballMode).toBe(BallMode.Pass);
      expect(c.s.passTo).toBe(2);
      const { ball } = c.s;
      const p = c.player(0);
      expect(ball.px - p.x, `from ${bounce}`).toBeGreaterThan(0.4);
      expect(ball.px - p.x).toBeLessThan(0.7);
      expect(Math.abs(ball.pz - p.z)).toBeLessThan(0.05);
      expect(ball.py).toBeGreaterThan(1.4);
      expect(ball.py).toBeLessThan(1.75);
    }
  });

  it("goes in about a tenth of a second with the ball in the hand, and in under a third however low it was", () => {
    for (let bounce = 0; bounce < DRIBBLE_TICKS; bounce++) {
      const { ticks } = thrown(dribbling(bounce));
      expect(ticks, `from ${bounce}`).toBeLessThan(36);
      expect(ticks).toBeGreaterThan(8);
      if (bounce > 22 && bounce < PUSH_TICK) expect(ticks).toBeLessThan(18);
    }
  });

  it("never turns a falling ball round in the air: it comes up off the floor, once", () => {
    for (const bounce of EVERY) {
      const c = dribbling(bounce);
      const { y } = thrown(c);
      let turns = 0;
      for (let i = 2; i < y.length; i++) {
        if (y[i - 1]! < y[i - 2]! - 1e-9 && y[i]! > y[i - 1]! + 1e-9) {
          turns++;
          expect(y[i - 1]!, `from ${bounce}`).toBeLessThan(BALL_RADIUS + 0.02);
        }
      }
      expect(turns).toBeLessThanOrEqual(1);
      if (bounce >= PUSH_TICK) {
        expect(turns).toBe(1);
        expect(c.seen.filter((e) => e === EventType.Dribble)).toHaveLength(1);
      }
    }
  });

  it("does not jump from one place to another on the way", () => {
    for (const bounce of EVERY) {
      const c = dribbling(bounce);
      c.stick(0, 7, 0);
      c.pass(0);
      for (let i = 0; i < 60 && c.s.ballMode === BallMode.Held; i++) {
        const { x, y, z } = c.s.ball;
        c.step();
        const b = c.s.ball;
        expect(Math.hypot(b.x - x, b.y - y, b.z - z) * 120, `from ${bounce}`).toBeLessThan(17);
      }
    }
  });

  it("turns the passer to the one it is for", () => {
    const c = dribbling(30);
    expect(c.player(0).fx).toBeCloseTo(0, 2);
    thrown(c);
    expect(c.player(0).fx).toBeGreaterThan(0.6);
  });

  it("goes the same way out of a change of hands", () => {
    for (let wait = 1; wait < CROSS_COOL; wait += 5) {
      const c = dribbling(36);
      c.swipe(0, 1);
      if (c.player(0).cross === 0) c.swipe(0, -1);
      c.step(wait);
      const { y } = thrown(c);
      expect(c.s.ballMode).toBe(BallMode.Pass);
      for (let i = 2; i < y.length; i++) if (y[i - 1]! < y[i - 2]! - 1e-9 && y[i]! > y[i - 1]! + 1e-9) expect(y[i - 1]!, `after ${wait}`).toBeLessThan(BALL_RADIUS + 0.02);
    }
  });

  it("is made up its mind about: nothing else the thumbs do counts until it has gone", () => {
    const c = dribbling(PUSH_TICK);
    c.stick(0, 7, 0);
    c.pass(0);
    c.step(4);
    c.press(0);
    c.stick(0, -7, 0);
    c.pass(0);
    c.swipe(0, 1);
    expect(c.player(0).act).toBe(Act.Free);
    expect(c.player(0).cross).toBe(0);
    c.until(() => c.s.ballMode !== BallMode.Held, 60);
    expect(c.s.passTo).toBe(2);
  });

  it("comes to nothing at a whistle, and the next ball in hand stays there", () => {
    const c = dribbling(PUSH_TICK);
    c.stick(0, 7, 0);
    c.pass(0);
    c.stick(0, 0, 0);
    c.s.shotClock = 3;
    c.until(() => c.s.phase !== MatchPhase.Live, 30);
    expect(c.saw(EventType.Pass)).toBe(false);
    c.seen.length = 0;
    c.until(() => c.s.phase === MatchPhase.Live, 900);
    c.step(60);
    expect(c.saw(EventType.Pass)).toBe(false);
    expect(c.s.ballMode).toBe(BallMode.Held);
  });
});

describe("a shot out of a dribble", () => {
  it("falls where it is, also when the other hand is to finish", () => {
    let changed = 0;
    for (let bounce = PUSH_TICK; bounce < DRIBBLE_TICKS; bounce += 3) {
      for (const across of [-1, 1]) {
        const c = Court.live(HANDS_ON);
        c.placeFromHoop(0, 1.5, across);
        c.placeFromHoop(1, 10, 6);
        c.give(0);
        c.step(2);
        c.until(() => c.s.bounce === bounce, 200);
        const { side } = c.player(0);
        c.press(0);
        for (let i = 0; i < 40; i++) {
          const b = { ...c.s.ball };
          c.step();
          const move = Math.hypot(c.s.ball.x - b.x, c.s.ball.y - b.y, c.s.ball.z - b.z);
          expect(move * 120, `from ${bounce}, ${across} across, step ${i}`).toBeLessThan(18);
        }
        if (c.player(0).side !== side) changed++;
      }
    }
    expect(changed).toBeGreaterThan(5);
  });

  it("brings the ball up off the floor when it was on its way there, in good time for the leap", () => {
    for (let bounce = 0; bounce < DRIBBLE_TICKS; bounce += 4) {
      const c = Court.live(HANDS_ON);
      c.placeFromHoop(0, 5);
      c.placeFromHoop(1, 10, 6);
      c.give(0);
      c.step(2);
      c.until(() => c.s.bounce === bounce, 200);
      const y = [c.s.ball.y];
      c.press(0);
      for (let i = 0; i < 40; i++) {
        c.step();
        y.push(c.s.ball.y);
        if (i === 30) expect(c.s.catchT, `from ${bounce}`).toBe(0);
      }
      // It may dip once more in the hands on the way up. It never turns round below them but on the floor.
      for (let i = 2; i < y.length; i++) {
        if (y[i - 1]! < y[i - 2]! - 1e-9 && y[i]! > y[i - 1]! + 1e-9 && y[i - 1]! < 0.8) expect(y[i - 1]!, `from ${bounce}`).toBeLessThan(BALL_RADIUS + 0.02);
      }
      if (bounce >= PUSH_TICK) expect(Math.min(...y)).toBeLessThan(BALL_RADIUS + 0.02);
    }
  });
});
