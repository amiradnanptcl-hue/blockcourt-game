import { describe, expect, it } from "vitest";
import { BALL_RADIUS } from "../../src/sim/constants";
import { EventType } from "../../src/sim/events";
import { attackSign, HOOP_Z } from "../../src/sim/match/court";
import { Act, BallMode, MatchPhase, Play } from "../../src/sim/match/state";
import { crossFloor, Style } from "../../src/sim/match/dribble";
import { DRIBBLE_TICKS, REACH_MISS_STUN } from "../../src/sim/match/tuning";
import { Grade, IDEAL_TICK, TAKEOFF_TICK } from "../../src/sim/shot";
import { Fidget } from "./fidget";
import { Court } from "./harness";
import { FIVE, HANDS_ON } from "./rules";

describe("dribbling", () => {
  it("keeps the ball bouncing at the handler's side", () => {
    const c = Court.live();
    c.place(1, 6, 0);
    c.stick(0, 0, -7);
    let low = 9;
    let high = 0;
    for (let i = 0; i < 150; i++) {
      c.step();
      const b = c.s.ball;
      expect(Math.hypot(b.x - c.player(0).x, b.z - c.player(0).z)).toBeLessThan(0.8);
      low = Math.min(low, b.y);
      high = Math.max(high, b.y);
    }
    expect(low).toBeLessThan(BALL_RADIUS + 0.05);
    expect(high).toBeGreaterThan(0.7);
    expect(high).toBeLessThan(1.2);
    expect(c.saw(EventType.Dribble)).toBe(true);
  });

  it("crosses over to the other hand with a sidestep, then needs a moment before the next", () => {
    const c = Court.live();
    c.place(0, 0, 4);
    c.place(1, 6, 0);
    c.player(0).side = 1;
    c.step(5);
    expect(c.s.ball.x).toBeGreaterThan(c.player(0).x);
    c.swipe(0, -1);
    expect(c.player(0).side).toBe(-1);
    c.step(24);
    expect(c.s.ball.x).toBeLessThan(c.player(0).x);
    expect(c.player(0).x).toBeLessThan(-0.25);
    expect(c.saw(EventType.Cross)).toBe(true);
    // Straight back the other way is too soon.
    c.swipe(0, 1);
    expect(c.player(0).side).toBe(-1);
  });

  /** The ball as it touches the floor in a change of hands: how far ahead of the body, and how far the body moved. */
  function change(stickZ: number): { ahead: number; moved: number; style: number } {
    const c = Court.live();
    c.place(0, 0, 4);
    c.place(1, 6, 0);
    c.stick(0, 0, stickZ);
    c.step(60);
    const x = c.player(0).x;
    const bounce = c.s.bounce;
    c.swipe(0, -1);
    c.step(crossFloor(bounce));
    const p = c.player(0);
    const ahead = (c.s.ball.x - p.x) * p.fx + (c.s.ball.z - p.z) * p.fz;
    expect(c.s.ball.y).toBeCloseTo(BALL_RADIUS, 2);
    c.step(30);
    return { ahead, moved: x - c.player(0).x, style: p.legs };
  }

  it("on the move the ball crosses out in front, with a long sidestep", () => {
    const { ahead, moved, style } = change(-7);
    expect(style).toBe(Style.Front);
    expect(ahead).toBeGreaterThan(0.45);
    expect(moved).toBeGreaterThan(0.4);
  });

  it("from a standstill it goes back between the legs, safer and with a shorter sidestep", () => {
    const { ahead, moved, style } = change(0);
    expect(style).toBe(Style.Legs);
    expect(ahead).toBeLessThan(0.1);
    expect(moved).toBeGreaterThan(0.2);
    expect(moved).toBeLessThan(0.35);
  });

  it("is pushed out ahead with the floor clear, and kept by the hip with a defender in the way", () => {
    /** The furthest the ball gets in front of a player who runs up the court, with the other one stood `gap` metres off. */
    const furthest = (gap: number): number => {
      const c = Court.live(HANDS_ON);
      c.place(0, 0, 8);
      c.give(0);
      c.stick(0, 0, -7);
      let most = 0;
      for (let k = 0; k < 160; k++) {
        const p = c.player(0);
        c.place(1, 0, p.z - gap);
        c.step();
        if (k > 60) most = Math.max(most, p.z - c.s.ball.z);
      }
      return most;
    };
    const clear = furthest(6);
    const guarded = furthest(1.1);
    expect(clear).toBeGreaterThan(0.55);
    expect(guarded).toBeLessThan(0.4);
    // One who is behind is no reason to hold back.
    expect(furthest(-1.1)).toBeCloseTo(clear, 2);
  });

  it("the ball in a player's hands never jumps from one place to another", () => {
    for (const rules of [HANDS_ON, FIVE]) {
      for (let seed = 1; seed <= 4; seed++) {
        const c = Court.live(rules, seed);
        const thumbs = [new Fidget(seed), new Fidget(seed + 50)];
        for (let k = 0; k < 6000; k++) {
          const was = c.s.holder;
          const b = { ...c.s.ball };
          const p = { ...c.player(was < 0 ? 0 : was) };
          c.cmd[0] = thumbs[0]!.at(c.s.tick);
          c.cmd[1] = thumbs[1]!.at(c.s.tick);
          c.step();
          // Between plays it may be on its way to whoever takes it. That is a toss, and flow.test.ts looks after it.
          if (was < 0 || c.s.holder !== was || (c.s.phase === MatchPhase.Reset && c.s.catchT > 0)) continue;
          const now = c.player(was);
          const move = Math.hypot(c.s.ball.x - now.x - (b.x - p.x), c.s.ball.y - b.y, c.s.ball.z - now.z - (b.z - p.z));
          expect(move, `seed ${seed}, step ${c.s.tick}, act ${p.act} to ${now.act}`).toBeLessThan(0.16);
        }
      }
    }
  });
});

describe("stealing", () => {
  /**
   * Handler 0 stands facing its basket with the ball on its +x side. `bounce` is how far
   * through its bounce the ball is: 0 is on the floor, half way is up at the hand. A tap
   * takes about ten steps from the thumb going down to the hand arriving.
   */
  function faceOff(defenderX: number, defenderZ: number, bounce = DRIBBLE_TICKS - 13): Court {
    const c = Court.live();
    c.place(0, 0, 2);
    c.give(0);
    c.player(0).side = 1;
    c.place(1, defenderX, defenderZ);
    c.step(3);
    c.s.bounce = bounce;
    c.seen.length = 0;
    return c;
  }

  it("works when the ball is on the defender's side and down by the floor", () => {
    const c = faceOff(0.85, 1.7);
    c.tap(1);
    c.step(12);
    expect(c.s.holder).toBe(1);
    expect(c.s.offence).toBe(1);
    expect(c.s.shotClock).toBeGreaterThan(c.rules.shotClockSeconds * 120 - 20);
    expect(c.s.stats[1]!.steals).toBe(1);
    expect(c.saw(EventType.Steal)).toBe(true);
    expect(c.s.last.kind).toBe(Play.Steal);
    expect(c.player(0).act).toBe(Act.Stun);
  });

  it("fails while the ball is up at the handler's hand, however near the defender is: that is a foul", () => {
    const c = faceOff(0.85, 1.7, (DRIBBLE_TICKS >> 1) - 10);
    c.tap(1);
    c.step(12);
    expect(c.s.stats[1]!.steals).toBe(0);
    expect(c.s.offence).toBe(0);
    expect(c.s.last.kind).toBe(Play.Foul);
  });

  it("is there to be had for a good part of every bounce, so it rewards timing and not luck", () => {
    let got = 0;
    for (let bounce = 0; bounce < DRIBBLE_TICKS; bounce++) {
      const c = faceOff(0.85, 1.7, bounce);
      c.tap(1);
      c.step(12);
      if (c.s.holder === 1) got++;
    }
    // About a third of the bounce: a fifth of a second, which is the whole of a good release
    // from early to late. A blind tap in range misses twice in three.
    expect(got).toBeGreaterThanOrEqual(DRIBBLE_TICKS * 0.25);
    expect(got).toBeLessThanOrEqual(DRIBBLE_TICKS * 0.38);
  });

  it("fails when the handler's body is in the way, and leaves the defender off balance", () => {
    const c = faceOff(-0.85, 1.7);
    c.tap(1);
    c.step(12);
    expect(c.s.holder).toBe(0);
    expect(c.player(1).act).toBe(Act.Stun);
    expect(c.s.stats[1]!.steals).toBe(0);
    // Off balance long enough to be driven past.
    c.step(REACH_MISS_STUN - 20);
    expect(c.player(1).act).toBe(Act.Stun);
    c.step(30);
    expect(c.player(1).act).toBe(Act.Free);
  });

  it("fails from too far away", () => {
    const c = faceOff(2.4, 2);
    c.tap(1);
    c.step(12);
    expect(c.s.holder).toBe(0);
  });

  it("fails from straight in front while the ball is kept at the side", () => {
    const c = faceOff(0, 1.2);
    c.tap(1);
    c.step(12);
    expect(c.s.holder).toBe(0);
    expect(c.player(1).act).toBe(Act.Stun);
  });

  it("catches a crossover made on the move right in front of the defender", () => {
    const c = faceOff(0, 1.2);
    c.player(0).vz = -3;
    c.swipe(0, -1);
    c.tap(1);
    c.step(6);
    expect(c.s.holder).toBe(1);
  });

  it("does not reach a ball that goes between the legs, from the same place", () => {
    const c = faceOff(0, 1.2);
    c.swipe(0, -1);
    c.tap(1);
    c.step(6);
    expect(c.s.holder).toBe(0);
    expect(c.player(1).act).toBe(Act.Stun);
  });

  it("catches a handler who runs the ball into a set defender, with a tap timed to the bounce", () => {
    const c = faceOff(0, 0.2);
    c.stick(0, 0, -7);
    c.until(() => Math.hypot(c.player(0).x - c.player(1).x, c.player(0).z - c.player(1).z) < 0.8, 400);
    c.until(() => c.s.bounce === DRIBBLE_TICKS - 10, 100);
    c.tap(1);
    c.step(6);
    expect(c.s.holder).toBe(1);
  });
});

describe("shooting", () => {
  const spots: [number, number, number][] = [
    [1.4, 0, 2],
    [2.2, 1.2, 2],
    [4.5, 0, 2],
    [4.2, -3, 2],
    [5.5, 3.5, 2],
    [7.3, 0, 3],
    [5.2, -5.2, 3],
    [0.3, 7, 3],
  ];

  for (const team of [0, 1]) {
    it(`a perfect release goes in from anywhere, for team ${team}`, () => {
      for (const [out, across, points] of spots) {
        const c = Court.live();
        c.placeFromHoop(team, out, across);
        c.place(1 - team, 6.5, attackSign(team) * -8);
        c.give(team);
        c.shoot(team, IDEAL_TICK);
        expect(c.s.last.grade, `from ${out}, ${across}`).toBe(Grade.Perfect);
        expect(c.s.ballMode).toBe(BallMode.Shot);
        c.until(() => c.s.ballMode !== BallMode.Shot, 600);
        expect(c.s.score[team], `from ${out}, ${across}`).toBe(points);
        expect(c.s.score[1 - team]).toBe(0);
        expect(c.s.stats[team]!.makes).toBe(1);
        expect(c.s.last.kind).toBe(Play.Make);
      }
    });
  }

  it("a badly early release from range misses, and the ball is loose", () => {
    const c = Court.live();
    c.placeFromHoop(0, 6, 1);
    c.place(1, 6.5, 8);
    c.give(0);
    c.shoot(0, IDEAL_TICK - 22);
    expect(c.s.last.grade).toBe(Grade.Early);
    c.until(() => c.s.ballMode !== BallMode.Shot, 600);
    expect(c.s.score).toEqual([0, 0]);
    expect(c.s.ballMode).toBe(BallMode.Loose);
    expect(c.s.last.kind).toBe(Play.Miss);
  });

  it("letting go before leaving the floor is a fake: the ball stays in hand", () => {
    const c = Court.live();
    c.placeFromHoop(0, 5);
    c.place(1, 6.5, 8);
    c.give(0);
    c.shoot(0, TAKEOFF_TICK - 10);
    expect(c.s.holder).toBe(0);
    expect(c.s.ballMode).toBe(BallMode.Held);
    expect(c.player(0).act).toBe(Act.Free);
    expect(c.saw(EventType.Fake)).toBe(true);
    expect(c.s.stats[0]!.shots).toBe(0);
  });

  it("plants the feet: a shot started on the run stops the runner", () => {
    const c = Court.live();
    c.place(0, 0, 4);
    c.place(1, 6.5, 8);
    c.stick(0, 0, -7);
    c.step(90);
    c.press(0);
    c.step(TAKEOFF_TICK);
    expect(Math.hypot(c.player(0).vx, c.player(0).vz)).toBeLessThan(0.2);
  });
});

describe("contesting a shot", () => {
  /** Team 0 shoots from five metres, eight steps late. The defender stands where told. */
  function lateShot(setDefender: (c: Court) => void): Court {
    const c = Court.live();
    c.placeFromHoop(0, 5);
    c.give(0);
    setDefender(c);
    c.shoot(0, IDEAL_TICK + 8);
    return c;
  }

  it("is Good with nobody near", () => {
    const c = lateShot((k) => k.place(1, 6.5, 8));
    expect(c.s.last.grade).toBe(Grade.Good);
    expect(c.s.last.contest).toBe(0);
  });

  it("is only Late with a hand in the face", () => {
    const c = lateShot((k) => {
      k.place(1, 0, -HOOP_Z + 5 - 0.9);
      k.press(1);
    });
    expect(c.player(1).act).toBe(Act.Up);
    expect(c.s.last.contest).toBeGreaterThan(0.6);
    expect(c.s.last.grade).toBe(Grade.Late);
  });

  it("is not bothered by a defender standing behind", () => {
    const c = lateShot((k) => {
      k.place(1, 0, -HOOP_Z + 5 + 0.9);
      k.press(1);
    });
    expect(c.s.last.contest).toBe(0);
    expect(c.s.last.grade).toBe(Grade.Good);
  });
});

describe("blocking", () => {
  /** The defender stands 0.9 m in front of a shooter five metres out, holds, and jumps when the shooter's motion reaches `jumpAt`. */
  function challenge(jumpAt: number): Court {
    const c = Court.live();
    c.placeFromHoop(0, 5);
    c.give(0);
    c.place(1, 0, -HOOP_Z + 5 - 0.9);
    c.press(0);
    c.press(1);
    c.step(jumpAt);
    c.release(1);
    c.step(IDEAL_TICK - jumpAt);
    c.release(0);
    c.step();
    return c;
  }

  it("a jump timed with the shooter's knocks the ball away", () => {
    const c = challenge(30);
    c.step(30);
    expect(c.saw(EventType.Block)).toBe(true);
    expect(c.s.stats[1]!.blocks).toBe(1);
    expect(c.s.last.kind).toBe(Play.Block);
    expect(c.s.lastTouch).toBe(1);
    c.until(() => c.s.ballMode !== BallMode.Shot && c.s.ball.y < 0.5, 600);
    expect(c.s.score).toEqual([0, 0]);
  });

  it("sends the ball flying clear, back over the shooter, not into the blocker's own hands", () => {
    const c = challenge(30);
    c.until(() => c.saw(EventType.Block), 60);
    const { x, y, z } = c.s.ball;
    const { ball } = c.s;
    expect(Math.hypot(ball.vx, ball.vz)).toBeGreaterThan(4.5);
    // Straight back over whoever took it, and still over their head as it gets there.
    const shooter = c.player(0);
    c.until(() => ball.z > shooter.z, 60);
    expect(ball.y).toBeGreaterThan(2.1);
    for (let i = 0; i < 40; i++) {
      expect(c.s.holder, `step ${i}`).toBe(-1);
      c.step();
    }
    expect(Math.hypot(ball.x - x, ball.z - z)).toBeGreaterThan(2);
    expect(ball.y).toBeLessThan(y);
  });

  it("leaves the ball to whoever is quickest to it, the blocker too once the arm is down", () => {
    const c = challenge(30);
    c.until(() => c.saw(EventType.Block), 60);
    // Nobody but the two of them, and both free to go after it.
    c.until(() => c.s.graceT === 0, 80);
    c.until(() => c.player(1).act === Act.Free, 200);
    c.place(1, c.s.ball.x, c.s.ball.z);
    c.until(() => c.s.holder === 1, 200);
  });

  it("a late jump contests but does not block: a perfect release still scores", () => {
    const c = challenge(66);
    expect(c.s.last.grade).toBe(Grade.Perfect);
    expect(c.s.last.contest).toBeGreaterThan(0.5);
    c.until(() => c.s.ballMode !== BallMode.Shot, 600);
    expect(c.saw(EventType.Block)).toBe(false);
    expect(c.s.score).toEqual([2, 0]);
  });
});

describe("loose balls", () => {
  it("a miss can be rebounded by the defender, who then has a fresh shot clock", () => {
    const c = Court.live();
    c.placeFromHoop(0, 6, 1);
    c.place(1, 0, -HOOP_Z + 1.5);
    c.give(0);
    c.s.shotClock = 300;
    c.shoot(0, IDEAL_TICK - 22);
    c.until(() => c.s.ballMode === BallMode.Loose, 600);
    c.until(() => {
      // The defender runs at the ball.
      const dx = c.s.ball.x - c.player(1).x;
      const dz = c.s.ball.z - c.player(1).z;
      const d = Math.hypot(dx, dz) || 1;
      c.stick(1, Math.round((7 * dx) / d), Math.round((7 * dz) / d));
      return c.s.holder === 1;
    }, 1200);
    expect(c.s.offence).toBe(1);
    expect(c.s.ballMode).toBe(BallMode.Held);
    expect(c.s.shotClock).toBeGreaterThan(c.rules.shotClockSeconds * 120 - 5);
    expect(c.s.stats[1]!.rebounds).toBe(1);
    expect(c.saw(EventType.Pickup)).toBe(true);
  });

  it("nobody can take the ball on its way to the rim", () => {
    const c = Court.live();
    c.placeFromHoop(0, 5);
    c.give(0);
    // The defender waits right under the basket with hands up.
    c.place(1, 0, -HOOP_Z + 0.2);
    c.press(1);
    c.shoot(0, IDEAL_TICK);
    c.until(() => c.s.ballMode !== BallMode.Shot, 600);
    expect(c.s.score).toEqual([2, 0]);
  });
});

describe("hands up", () => {
  it("letting go after a long hold on a dribbler just lowers the hands", () => {
    const c = Court.live();
    c.place(0, 0, 2);
    c.give(0);
    c.place(1, 0, 0.4);
    c.press(1);
    c.step(40);
    expect(c.player(1).act).toBe(Act.Up);
    c.release(1);
    c.step(2);
    expect(c.player(1).act).toBe(Act.Free);
    expect(c.saw(EventType.Leap)).toBe(false);
    expect(c.saw(EventType.Reach)).toBe(false);
  });

  it("letting go with the ball coming down is a jump, for the rebound", () => {
    const c = Court.live();
    c.placeFromHoop(0, 6, 1);
    c.place(1, 0, -HOOP_Z + 1.5);
    c.give(0);
    c.shoot(0, IDEAL_TICK - 22);
    c.press(1);
    // On its way up the shot is out of reach, and letting go would only bring the hands down.
    c.until(() => c.s.ball.vy < 0, 200);
    c.release(1);
    c.step(2);
    expect(c.player(1).act).toBe(Act.Jump);
    expect(c.saw(EventType.Leap)).toBe(true);
  });

  it("slows the feet", () => {
    const c = Court.live();
    c.place(1, 0, 0);
    c.press(1);
    c.stick(1, 7, 0);
    c.step(120);
    expect(Math.hypot(c.player(1).vx, c.player(1).vz)).toBeLessThan(4);
  });
});
