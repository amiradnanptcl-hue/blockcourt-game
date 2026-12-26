// A shot from far out is a hard shot, and one from the other half never gets there. An open player
// used to score from under their own basket as easily as from the three-point line.
import { describe, expect, it } from "vitest";
import { timing } from "../../src/sim/finish";
import { attackSign, HOOP_Z } from "../../src/sim/match/court";
import { BallMode } from "../../src/sim/match/state";
import { AUTO_RELEASE_TICK, Grade, IDEAL_TICK, TAKEOFF_TICK } from "../../src/sim/shot";
import { Court } from "./harness";

/** As early as it is a shot at all, and as late as the ball will wait. */
const FIRST = TAKEOFF_TICK + 1 - IDEAL_TICK;
const LAST = AUTO_RELEASE_TICK - IDEAL_TICK;

interface Shot {
  made: boolean;
  grade: number;
  court: Court;
}

/** An open jump shot from `out` metres in front of the ring and `across` to the side, let go `off` steps from the best moment. */
function take(out: number, across: number, off: number): Shot {
  const court = Court.live();
  // The defender is behind the basket, and stays there.
  const away = () => court.place(1, 7, attackSign(0) * 11.5);
  away();
  court.give(0);
  court.placeFromHoop(0, out, across);
  court.step(2);
  court.shoot(0, timing(0).ideal + off);
  let n = 0;
  while (court.s.ballMode === BallMode.Shot && n++ < 600) {
    away();
    court.step();
  }
  court.step(2);
  return { made: (court.s.score[0] ?? 0) > 0, grade: court.s.last.grade, court };
}

/** The steps, from the best one, at which a shot from there goes in. */
function goesIn(out: number, across = 0): number[] {
  const steps: number[] = [];
  for (let off = FIRST; off <= LAST; off++) if (take(out, across, off).made) steps.push(off);
  return steps;
}

describe("a shot from far out", () => {
  it("never goes in from inside the other half, whenever it is let go", () => {
    for (const out of [11.1, 11.6, 12.5, 14, 17, 20, 22]) {
      for (const across of [0, 3.5, 6.8]) expect([out, across, goesIn(out, across)]).toEqual([out, across, []]);
    }
  });

  it("goes in from halfway only at the one right moment, and never by being held on to", () => {
    for (const across of [0, 1.2, 2.2]) {
      const steps = goesIn(Math.sqrt(HOOP_Z * HOOP_Z - across * across), across);
      expect(steps).toContain(0);
      expect(steps.length).toBeLessThanOrEqual(2);
    }
  });

  it("is never called too far when it goes in", () => {
    for (let out = 10.45; out < 11.6; out += 0.05) {
      for (const across of [0, 2, 4]) {
        const shot = take(Math.sqrt(out * out - across * across), across, 0);
        if (shot.made) expect([out, across, shot.grade]).not.toEqual([out, across, Grade.Far]);
      }
    }
  });

  it("gets harder with every step back, and never easier", () => {
    let room = goesIn(7.8).length;
    for (const out of [8.3, 8.8, 9.3, 9.8, 10.4]) {
      const steps = goesIn(out).length;
      expect(steps).toBeLessThanOrEqual(room);
      room = steps;
    }
    expect(goesIn(9.3).length).toBeLessThan(goesIn(7.6).length / 2);
  });

  it("is as it was from where a three is usually taken", () => {
    // What went in from these places before the far shots were made hard, step by step. The last
    // four are far too long, and come back off the board.
    const was = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const board = [18, 19, 20, 21];
    expect(goesIn(5.4, 5.3)).toEqual(was);
    expect(goesIn(7.4)).toEqual([...was, ...board]);
    expect(goesIn(7.6)).toEqual([...was, ...board]);
    expect(goesIn(7.8)).toEqual([...was, ...board]);
  });
});

describe("a ball thrown from too far", () => {
  it("is called what it is, however well it was timed", () => {
    expect(take(14, 0, 0).grade).toBe(Grade.Far);
    expect(take(14, 0, -9).grade).toBe(Grade.Far);
    // Somebody who is in reach is told about the timing.
    expect(take(9, 0, -20).grade).toBe(Grade.Early);
  });

  it("comes down in front of the basket, further from it the further away it was thrown", () => {
    let last = 0;
    for (const out of [12, 15, 18, 21]) {
      const { court } = take(out, 0, 0);
      const short = Math.hypot(court.s.ball.x, court.s.ball.z - attackSign(0) * HOOP_Z);
      expect(short).toBeGreaterThan(last);
      last = short;
      // It went forwards all the same.
      expect(out - short).toBeGreaterThan(5);
    }
  });

  it("is anybody's ball after that, and play goes on", () => {
    const { court } = take(16, 0, 0);
    expect(court.s.ballMode).toBe(BallMode.Loose);
    // The defender comes for it.
    const { s } = court;
    const n = court.until(() => {
      const p = court.player(1);
      court.stick(1, Math.sign(s.ball.x - p.x) * 7, Math.sign(s.ball.z - p.z) * 7);
      return s.ballMode === BallMode.Held;
    }, 1200);
    expect(n).toBeLessThan(1200);
  });
});
