import { describe, expect, it } from "vitest";
import { KEY_WIDTH, SIM_HZ } from "../../src/sim/constants";
import { EventType } from "../../src/sim/events";
import { hashState } from "../../src/sim/hash";
import { copyInto } from "../../src/sim/match/copy";
import { FREE_THROW_OUT, HALF_LENGTH, HOOP_Z } from "../../src/sim/match/court";
import type { MatchRules } from "../../src/sim/match/rules";
import { Act, BallMode, createMatch, MatchPhase, Play, Stop } from "../../src/sim/match/state";
import { DRIBBLE_TICKS, FOUL_BODY, FREE_FOULS, FT_WAIT } from "../../src/sim/match/tuning";
import { AUTO_RELEASE_TICK, Grade, IDEAL_TICK, TAKEOFF_TICK } from "../../src/sim/shot";
import { Court } from "./harness";
import { FIVE_STILL, HANDS_ON, STEADY } from "./rules";

/**
 * Handler 0 stands facing its basket with the ball on its +x side, and defender 1 stands
 * where told. `bounce` is how far through its bounce the ball is: 0 is on the floor, half
 * way is up at the hand. A tap takes about ten steps from the thumb going down to the hand
 * arriving.
 */
function faceOff(defenderX: number, defenderZ: number, bounce: number): Court {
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

/** A reach from beside the ball that arrives with the ball up at the hand. */
function reachIn(): Court {
  const c = faceOff(0.85, 1.7, (DRIBBLE_TICKS >> 1) - 10);
  c.tap(1);
  c.step(12);
  return c;
}

describe("reaching in", () => {
  it("is a foul when the hand arrives with the ball up at the handler's hand", () => {
    const c = reachIn();
    expect(c.saw(EventType.Foul)).toBe(true);
    expect(c.s.last.kind).toBe(Play.Foul);
    // The call goes to the team that was fouled, and says who gave it.
    expect(c.s.last.team).toBe(0);
    expect(c.s.last.by).toBe(1);
    expect(c.s.last.jumped).toBe(false);
    expect(c.s.fouls).toEqual([0, 1]);
    expect(c.s.stats[1]!.fouls).toBe(1);
    expect(c.s.stats[1]!.steals).toBe(0);
    expect(c.s.phase).toBe(MatchPhase.Dead);
    expect(c.s.stop).toBe(Stop.Foul);
  });

  it("is only a miss when the ball has just left the floor: off balance, and no whistle", () => {
    // Up to the hand takes 20 steps. Eighteen after the floor the ball is out of a thief's reach, and the hand is not yet on it.
    const c = faceOff(0.85, 1.7, 8);
    c.tap(1);
    c.step(8);
    expect(c.s.holder).toBe(0);
    expect(c.player(1).act).toBe(Act.Stun);
    expect(c.s.fouls).toEqual([0, 0]);
    expect(c.s.phase).toBe(MatchPhase.Live);
  });

  it("comes of a blind tap in range about a third of the time, as a steal does", () => {
    let fouls = 0;
    let steals = 0;
    for (let bounce = 0; bounce < DRIBBLE_TICKS; bounce++) {
      const c = faceOff(0.85, 1.7, bounce);
      c.tap(1);
      c.step(12);
      if (c.s.fouls[1] === 1) fouls++;
      if (c.s.stats[1]!.steals === 1) steals++;
    }
    for (const n of [steals, fouls]) {
      expect(n).toBeGreaterThanOrEqual(DRIBBLE_TICKS * 0.25);
      expect(n).toBeLessThanOrEqual(DRIBBLE_TICKS * 0.38);
    }
  });

  it("never comes of hands put up at a shot that turns out to be a fake", () => {
    for (let bounce = 0; bounce < DRIBBLE_TICKS; bounce += 5) {
      const c = faceOff(0.85, 1.7, bounce);
      c.press(0);
      c.step(14);
      c.press(1);
      c.step(8);
      c.release(0);
      c.step(4);
      expect(c.player(0).act).toBe(Act.Free);
      // The hands were up for the shot. Letting go now only brings them down.
      c.release(1);
      c.step(1);
      expect(c.player(1).act).toBe(Act.Free);
      c.step(14);
      expect(c.s.fouls).toEqual([0, 0]);
      expect(c.s.holder).toBe(0);
    }
  });

  it("never comes of a reach that gets nowhere near the ball", () => {
    for (let bounce = 0; bounce < DRIBBLE_TICKS; bounce++) {
      // Straight in front, with the ball kept out at the side.
      const c = faceOff(0, 1.2, bounce);
      c.tap(1);
      c.step(12);
      expect(c.s.fouls).toEqual([0, 0]);
    }
  });

  it("gives the ball back to the team that was fouled, where it happened, with a full shot clock", () => {
    const c = reachIn();
    c.until(() => c.s.phase === MatchPhase.Live, 900);
    expect(c.s.offence).toBe(0);
    expect(c.s.holder).toBe(0);
    expect(c.s.ballMode).toBe(BallMode.Held);
    expect(Math.hypot(c.player(0).x, c.player(0).z - 2)).toBeLessThan(0.5);
    expect(c.s.shotClock).toBe(c.rules.shotClockSeconds * SIM_HZ);
  });

  it("stops the clock from the whistle until the ball is back in play", () => {
    const c = faceOff(0.85, 1.7, (DRIBBLE_TICKS >> 1) - 10);
    c.tap(1);
    c.until(() => c.s.stop === Stop.Foul, 30);
    const at = c.s.clock;
    c.until(() => c.s.phase === MatchPhase.Live, 900);
    expect(at - c.s.clock).toBeLessThanOrEqual(1);
    c.step(10);
    expect(at - c.s.clock).toBeGreaterThanOrEqual(10);
  });

  /** The tap is on its way when the shot starts, and lands on the shooter's arm. */
  function hitShooter(out: number): Court {
    const c = Court.live();
    c.placeFromHoop(0, out);
    c.give(0);
    c.player(0).side = 1;
    c.place(1, 0.85, c.player(0).z - 0.3);
    c.step(3);
    c.s.bounce = 8;
    c.press(1);
    c.step(4);
    c.release(1);
    c.step();
    c.press(0);
    c.step(8);
    return c;
  }

  it("on a player already going up to shoot gives two free throws", () => {
    const c = hitShooter(4);
    expect(c.s.last.kind).toBe(Play.Foul);
    expect(c.s.last.points).toBe(2);
    expect(c.s.ftLeft).toBe(2);
    expect(c.s.ftShooter).toBe(0);
  });

  it("on a player going up from beyond the arc gives three", () => {
    const c = hitShooter(7.5);
    expect(c.s.last.kind).toBe(Play.Foul);
    expect(c.s.ftLeft).toBe(3);
  });
});

describe("team fouls", () => {
  it("cost nothing more than the ball back for a team's first fouls of a half", () => {
    const c = reachIn();
    expect(FREE_FOULS).toBeGreaterThanOrEqual(1);
    expect(c.s.last.points).toBe(0);
    expect(c.s.ftLeft).toBe(0);
  });

  it("give two free throws once a team has used up its free fouls", () => {
    const c = faceOff(0.85, 1.7, (DRIBBLE_TICKS >> 1) - 10);
    c.s.fouls[1] = FREE_FOULS;
    c.tap(1);
    c.step(12);
    expect(c.s.fouls[1]).toBe(FREE_FOULS + 1);
    expect(c.s.last.points).toBe(2);
    expect(c.s.ftLeft).toBe(2);
    expect(c.s.ftOf).toBe(2);
    expect(c.s.ftShooter).toBe(0);
  });

  it("are counted for each team on its own", () => {
    const c = faceOff(0.85, 1.7, (DRIBBLE_TICKS >> 1) - 10);
    c.s.fouls[0] = FREE_FOULS;
    c.tap(1);
    c.step(12);
    expect(c.s.fouls).toEqual([FREE_FOULS, 1]);
    expect(c.s.ftLeft).toBe(0);
  });

  it("start again from nothing at half time", () => {
    const c = Court.live(FIVE_STILL);
    c.s.fouls[0] = 2;
    c.s.fouls[1] = 1;
    c.s.clock = 5;
    c.until(() => c.s.half === 2, 1200);
    expect(c.s.fouls).toEqual([0, 0]);
  });
});

describe("jumping at a shooter", () => {
  /** Bodies touch at 0.72 m. */
  const TOUCHING = 0.74;
  const A_STEP_AWAY = 0.9;
  /** Still coming forward at this speed when the feet leave the floor. */
  const RUNNING_IN = 3;
  // A jump that has only just begun cannot reach a ball let go late and high, so it is not a block.
  const LATE = IDEAL_TICK + 20;

  /**
   * Team 0 shoots from `out` metres. The defender stands `gap` metres in front, hands up,
   * and jumps when the shooter's motion reaches `jumpAt`, travelling towards the shooter at
   * `into` metres a second as it goes up. The ball goes at `letGo`.
   */
  function challenge(gap: number, jumpAt: number, into = 0, letGo = IDEAL_TICK, out = 5): Court {
    const c = Court.live();
    c.placeFromHoop(0, out);
    c.give(0);
    c.place(1, 0, -HOOP_Z + out - gap);
    c.press(0);
    c.press(1);
    c.step(jumpAt);
    c.player(1).vz = into;
    c.release(1);
    c.step(letGo - jumpAt);
    c.release(0);
    c.step();
    return c;
  }

  function settle(c: Court): void {
    c.until(() => c.s.ballMode !== BallMode.Shot, 600);
  }

  it("is clean from a step away, whether or not it gets the ball", () => {
    expect(A_STEP_AWAY).toBeGreaterThan(FOUL_BODY);
    for (const jumpAt of [30, 66]) {
      const c = challenge(A_STEP_AWAY, jumpAt);
      settle(c);
      expect(c.saw(EventType.Foul)).toBe(false);
      expect(c.s.fouls).toEqual([0, 0]);
    }
  });

  it("is clean straight up and down, even when the bodies are touching", () => {
    expect(TOUCHING).toBeLessThan(FOUL_BODY);
    for (const jumpAt of [30, 66, LATE - 2]) {
      const c = challenge(TOUCHING, jumpAt, 0, jumpAt === LATE - 2 ? LATE : IDEAL_TICK);
      expect(c.player(1).act).toBe(Act.Jump);
      settle(c);
      expect(c.saw(EventType.Foul)).toBe(false);
      expect(c.s.fouls).toEqual([0, 0]);
    }
  });

  it("is a foul when the jumper is still travelling into the shooter as they touch", () => {
    const c = challenge(TOUCHING, 68, RUNNING_IN);
    expect(c.s.foulBy).toBe(1);
    expect(c.saw(EventType.Foul)).toBe(true);
    // The whistle has gone, but the shot is allowed to finish.
    expect(c.s.phase).toBe(MatchPhase.Live);
    expect(c.s.ballMode).toBe(BallMode.Shot);
  });

  it("is no foul when the jumper is moving away, or across", () => {
    for (const [vx, vz] of [[0, -RUNNING_IN], [RUNNING_IN, 0]] as const) {
      const c = challenge(TOUCHING, 68);
      c.player(1).vx = vx;
      c.player(1).vz = vz;
      c.step(4);
      settle(c);
      expect(c.s.fouls).toEqual([0, 0]);
    }
  });

  it("counts the basket if it goes in, and gives one free throw", () => {
    const c = challenge(TOUCHING, 68, RUNNING_IN);
    settle(c);
    expect(c.s.score).toEqual([2, 0]);
    expect(c.s.last.kind).toBe(Play.Foul);
    expect(c.s.last.team).toBe(0);
    expect(c.s.last.by).toBe(1);
    expect(c.s.last.jumped).toBe(true);
    expect(c.s.last.points).toBe(1);
    expect(c.s.ftLeft).toBe(1);
    expect(c.s.ftShooter).toBe(0);
    expect(c.s.offence).toBe(0);
    expect(c.s.fouls).toEqual([0, 1]);
    expect(c.s.stop).toBe(Stop.Foul);
    expect(c.s.foulBy).toBe(-1);
  });

  it("gives two free throws if it misses", () => {
    const c = challenge(TOUCHING, LATE - 2, RUNNING_IN, LATE);
    expect(c.s.foulBy).toBe(1);
    settle(c);
    expect(c.saw(EventType.Block)).toBe(false);
    expect(c.s.score).toEqual([0, 0]);
    expect(c.s.last.kind).toBe(Play.Foul);
    expect(c.s.ftLeft).toBe(2);
    expect(c.s.ftShooter).toBe(0);
  });

  it("gives three if it misses from beyond the arc", () => {
    const c = challenge(TOUCHING, LATE - 2, RUNNING_IN, LATE, 7.5);
    settle(c);
    expect(c.saw(EventType.Block)).toBe(false);
    expect(c.s.score).toEqual([0, 0]);
    expect(c.s.ftLeft).toBe(3);
  });

  it("is still a foul when the jump gets the ball as well", () => {
    // Off the floor at a sprint, early enough to be over the ball, and still coming when it gets there.
    const c = challenge(TOUCHING, 30, 4.2);
    c.step(8);
    expect(c.saw(EventType.Block)).toBe(true);
    expect(c.s.last.kind).toBe(Play.Foul);
    expect(c.s.ftLeft).toBe(2);
    expect(c.s.score).toEqual([0, 0]);
  });

  it("is a foul to land on a shooter who has let go but is not yet back down", () => {
    // Too far off to touch as the ball goes, but still coming.
    const c = challenge(1.05, IDEAL_TICK - 4, RUNNING_IN);
    expect(c.s.foulBy).toBe(-1);
    c.step(14);
    expect(c.player(0).act).toBe(Act.Shoot);
    expect(c.s.foulBy).toBe(1);
    settle(c);
    expect(c.s.score).toEqual([2, 0]);
    expect(c.s.ftLeft).toBe(1);
  });

  it("is never a foul with the hands up and the feet on the floor, however hard it presses in", () => {
    const c = Court.live();
    c.placeFromHoop(0, 5);
    c.give(0);
    c.place(1, 0, -HOOP_Z + 5 - TOUCHING);
    c.press(1);
    c.stick(1, 0, 7);
    c.shoot(0, IDEAL_TICK);
    expect(c.player(1).act).toBe(Act.Up);
    settle(c);
    expect(c.saw(EventType.Foul)).toBe(false);
    expect(c.s.fouls).toEqual([0, 0]);
  });

  /** Hands up and leaning on the shooter all the way, then the thumb comes off `after` steps after the ball has gone. */
  function leanAndLetGo(after: number): Court {
    const c = Court.live();
    c.placeFromHoop(0, 5);
    c.give(0);
    c.place(1, 0, -HOOP_Z + 5 - TOUCHING);
    c.press(0);
    c.press(1);
    c.stick(1, 0, 7);
    c.step(IDEAL_TICK);
    c.release(0);
    c.step(after);
    c.release(1);
    c.step(2);
    return c;
  }

  it("letting go as the ball leaves is a jump, and leaning in as it happens is a foul", () => {
    const c = leanAndLetGo(1);
    expect(c.player(1).act).toBe(Act.Jump);
    settle(c);
    expect(c.s.fouls).toEqual([0, 1]);
  });

  it("letting go once the shot is out of reach only brings the hands down: no jump, and so no foul", () => {
    const c = leanAndLetGo(14);
    expect(c.saw(EventType.Leap)).toBe(false);
    expect(c.player(1).act).toBe(Act.Free);
    settle(c);
    expect(c.s.fouls).toEqual([0, 0]);
  });

  it("letting go as a shot comes down is a jump again: that is how a rebound is gone up for", () => {
    const c = Court.live();
    c.placeFromHoop(0, 5);
    c.give(0);
    c.place(1, 1.5, -HOOP_Z + 2);
    c.shoot(0, IDEAL_TICK);
    c.press(1);
    c.until(() => c.s.ball.vy < -1, 200);
    expect(c.s.ballMode).toBe(BallMode.Shot);
    c.release(1);
    c.step(2);
    expect(c.player(1).act).toBe(Act.Jump);
  });

  it("is no foul on a fake: the ball has to be let go", () => {
    const c = challenge(TOUCHING, 10, RUNNING_IN, TAKEOFF_TICK - 8);
    expect(c.s.holder).toBe(0);
    expect(c.player(1).act).toBe(Act.Jump);
    c.step(40);
    expect(c.saw(EventType.Foul)).toBe(false);
    expect(c.s.fouls).toEqual([0, 0]);
  });

  it("catches a defender who runs in and jumps, where one who stops first is clean", () => {
    function closeOut(from: number, run: number): Court {
      const c = Court.live();
      c.placeFromHoop(0, 5);
      c.give(0);
      c.place(1, 0, -HOOP_Z + 5 - from);
      c.press(0);
      c.press(1);
      // Towards the shooter with the hands up, then off the floor.
      c.stick(1, 0, 7);
      c.step(run);
      c.stick(1, 0, 0);
      c.step(40 - run);
      c.release(1);
      c.step(IDEAL_TICK - 40);
      c.release(0);
      c.step();
      return c;
    }
    // Still running when the feet leave the floor: the body carries on into the shooter.
    const flying = closeOut(2.2, 40);
    settle(flying);
    expect(flying.s.fouls).toEqual([0, 1]);
    // Stopped a step short before going up: straight up and down.
    const set = closeOut(2.2, 22);
    expect(set.player(1).act).toBe(Act.Jump);
    settle(set);
    expect(set.s.fouls).toEqual([0, 0]);
    // Ran right up to the shooter, stopped there, and only then went up: still clean.
    const tight = closeOut(1.2, 22);
    settle(tight);
    expect(tight.s.fouls).toEqual([0, 0]);
  });
});

describe("free throws", () => {
  const LINE_Z = -(HOOP_Z - FREE_THROW_OUT);
  /** Early enough to miss from the line. */
  const BADLY = IDEAL_TICK - 24;

  /** Player 0 is fouled by a team with no fouls left to give, and is walked to the line with `shots` to take. */
  function atTheLine(shots = 2, rules: MatchRules = HANDS_ON): Court {
    const c = Court.live(rules);
    c.place(0, 0, 2);
    c.give(0);
    c.player(0).side = 1;
    c.place(c.s.size, 0.85, 1.7);
    c.step(3);
    c.s.bounce = (DRIBBLE_TICKS >> 1) - 10;
    c.s.fouls[1] = FREE_FOULS;
    c.tap(1);
    c.until(() => c.s.stop === Stop.Foul, 30);
    c.s.ftLeft = c.s.ftOf = shots;
    c.until(() => c.s.phase === MatchPhase.FreeThrow, 900);
    c.seen.length = 0;
    return c;
  }

  function settle(c: Court): void {
    c.until(() => c.s.ballMode !== BallMode.Shot, 600);
  }

  it("put the shooter on the line with the ball", () => {
    const c = atTheLine();
    expect(c.s.holder).toBe(0);
    expect(c.s.ballMode).toBe(BallMode.Held);
    expect(c.s.offence).toBe(0);
    expect(c.player(0).x).toBeCloseTo(0, 2);
    expect(c.player(0).z).toBeCloseTo(LINE_Z, 2);
    expect(c.s.ftLeft).toBe(2);
  });

  it("stand everyone else along the lane or behind, with the defence nearest the basket", () => {
    const c = atTheLine(2, FIVE_STILL);
    const shooter = c.player(0);
    const fromBaseline = (z: number): number => HALF_LENGTH + z;
    const others = c.s.players.filter((p) => p !== shooter);
    for (const p of others) {
      const inLane = Math.abs(p.x) < KEY_WIDTH / 2 + 0.3 && fromBaseline(p.z) < fromBaseline(shooter.z) + 0.5;
      expect(inLane).toBe(false);
      expect(Math.hypot(p.x - shooter.x, p.z - shooter.z)).toBeGreaterThan(1.5);
    }
    // Nobody stands on anybody else.
    for (const a of c.s.players) for (const b of c.s.players) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.8);
    const nearest = [...others].sort((a, b) => fromBaseline(a.z) - fromBaseline(b.z));
    expect(nearest[0]!.team).toBe(1);
    expect(nearest[1]!.team).toBe(1);
    expect(nearest[0]!.x * nearest[1]!.x).toBeLessThan(0);
    // The shooter's team has the next places up, one each side.
    expect(nearest[2]!.team).toBe(0);
    expect(nearest[3]!.team).toBe(0);
    expect(nearest[2]!.x * nearest[3]!.x).toBeLessThan(0);
  });

  it("let nobody move until the ball is let go", () => {
    const c = atTheLine(2, FIVE_STILL);
    const before = c.s.players.map((p) => [p.x, p.z]);
    c.stick(0, 7, 7);
    c.stick(1, -7, -7);
    c.step(100);
    expect(c.s.players.map((p) => [p.x, p.z])).toEqual(before);
  });

  it("are taken with the timing of any shot, and are worth one point", () => {
    const c = atTheLine();
    c.shoot(0, IDEAL_TICK);
    expect(c.s.last.grade).toBe(Grade.Perfect);
    expect(c.s.last.contest).toBe(0);
    settle(c);
    expect(c.s.score).toEqual([1, 0]);
    expect(c.s.stats[0]!.freeThrows).toBe(1);
    expect(c.s.stats[0]!.freeThrowsMade).toBe(1);
    // They are kept apart from shots in play.
    expect(c.s.stats[0]!.shots).toBe(0);
    expect(c.s.stats[0]!.makes).toBe(0);
    expect(c.s.run[0]).toBe(0);
  });

  it("can be missed by letting go badly", () => {
    const c = atTheLine();
    c.shoot(0, BADLY);
    settle(c);
    expect(c.s.score).toEqual([0, 0]);
    expect(c.s.stats[0]!.freeThrows).toBe(1);
    expect(c.s.stats[0]!.freeThrowsMade).toBe(0);
  });

  it("bring the ball back to the shooter for the next one, made or missed", () => {
    for (const letGo of [IDEAL_TICK, BADLY]) {
      const c = atTheLine();
      c.shoot(0, letGo);
      settle(c);
      expect(c.s.phase).toBe(MatchPhase.FreeThrow);
      c.until(() => c.s.ballMode === BallMode.Held, 400);
      expect(c.s.holder).toBe(0);
      expect(c.s.ftLeft).toBe(1);
      expect(c.s.phase).toBe(MatchPhase.FreeThrow);
      expect(c.player(0).z).toBeCloseTo(LINE_Z, 2);
      // Nobody went after the first one.
      expect(c.s.stats[0]!.rebounds + c.s.stats[1]!.rebounds).toBe(0);
    }
  });

  it("do not run the clock", () => {
    const c = atTheLine();
    const at = c.s.clock;
    c.shoot(0, IDEAL_TICK);
    settle(c);
    c.until(() => c.s.ballMode === BallMode.Held, 400);
    c.press(0);
    c.step(IDEAL_TICK - 1);
    expect(c.s.clock).toBe(at);
  });

  it("are live from the moment the last one is let go", () => {
    const c = atTheLine(1);
    c.shoot(0, BADLY);
    expect(c.s.phase).toBe(MatchPhase.Live);
    expect(c.s.ftLeft).toBe(0);
    const at = c.s.clock;
    settle(c);
    expect(c.s.clock).toBeLessThan(at);
    expect(c.s.score).toEqual([0, 0]);
    expect(c.s.ballMode).toBe(BallMode.Loose);
    // Anyone can go and get it.
    const z = c.player(1).z;
    c.stick(1, 0, 7);
    c.step(30);
    expect(c.player(1).z).toBeGreaterThan(z + 0.3);
  });

  it("give the ball to the other team under its own basket when the last one goes in", () => {
    const c = atTheLine(1);
    c.shoot(0, IDEAL_TICK);
    settle(c);
    expect(c.s.score).toEqual([1, 0]);
    expect(c.s.stop).toBe(Stop.Basket);
    expect(c.s.offence).toBe(1);
    c.until(() => c.s.phase === MatchPhase.Live, 900);
    expect(c.s.holder).toBe(1);
    expect(c.s.ftShooter).toBe(-1);
  });

  it("go up by themselves, late, when the shooter waits five seconds", () => {
    const c = atTheLine();
    expect(FT_WAIT).toBe(5 * SIM_HZ);
    c.step(FT_WAIT - 20);
    expect(c.s.ballMode).toBe(BallMode.Held);
    expect(c.saw(EventType.Release)).toBe(false);
    c.step(20 + AUTO_RELEASE_TICK + 5);
    expect(c.saw(EventType.Release)).toBe(true);
    expect(c.s.last.error).toBeGreaterThan(0);
    expect(c.s.ftLeft).toBe(1);
  });

  it("allow a fake, which changes nothing", () => {
    const c = atTheLine();
    c.shoot(0, TAKEOFF_TICK - 10);
    expect(c.s.phase).toBe(MatchPhase.FreeThrow);
    expect(c.s.holder).toBe(0);
    expect(c.s.ftLeft).toBe(2);
    expect(c.s.stats[0]!.freeThrows).toBe(0);
  });

  it("cannot be passed out of", () => {
    const c = atTheLine(2, FIVE_STILL);
    c.pass(0);
    c.step(5);
    expect(c.s.holder).toBe(0);
    expect(c.s.ballMode).toBe(BallMode.Held);
  });

  it("follow a basket that was fouled: three points from one trip", () => {
    const c = Court.live();
    c.placeFromHoop(0, 5);
    c.give(0);
    c.place(1, 0, -HOOP_Z + 5 - 0.74);
    c.press(0);
    c.press(1);
    c.step(68);
    // Still coming forward as it leaves the floor.
    c.player(1).vz = 3;
    c.release(1);
    c.step(IDEAL_TICK - 68);
    c.release(0);
    c.step();
    settle(c);
    expect(c.s.score).toEqual([2, 0]);
    c.until(() => c.s.phase === MatchPhase.FreeThrow, 900);
    expect(c.s.holder).toBe(0);
    c.shoot(0, IDEAL_TICK);
    expect(c.s.phase).toBe(MatchPhase.Live);
    settle(c);
    expect(c.s.score).toEqual([3, 0]);
    expect(c.s.offence).toBe(1);
  });

  it("are still taken when the foul came on a shot at the buzzer, and then the half ends", () => {
    const c = Court.live();
    c.placeFromHoop(0, 5);
    c.give(0);
    c.place(1, 0, -HOOP_Z + 5 - 0.74);
    c.press(0);
    c.press(1);
    c.step(IDEAL_TICK + 18);
    c.player(1).vz = 3;
    c.release(1);
    c.step(2);
    // Time runs out with the ball in the air.
    c.s.clock = 10;
    c.release(0);
    c.step();
    expect(c.s.foulBy).toBe(1);
    settle(c);
    expect(c.s.clock).toBe(0);
    expect(c.s.phase).toBe(MatchPhase.Dead);
    expect(c.s.ftLeft).toBe(2);
    c.until(() => c.s.phase === MatchPhase.FreeThrow, 900);
    c.shoot(0, IDEAL_TICK);
    settle(c);
    c.until(() => c.s.ballMode === BallMode.Held, 400);
    c.shoot(0, IDEAL_TICK);
    settle(c);
    c.step(2);
    expect(c.s.score).toEqual([2, 0]);
    expect(c.s.phase).toBe(MatchPhase.Break);
  });

  it("win a level match: in sudden death a free throw is a basket", () => {
    const c = atTheLine();
    c.s.half = 3;
    c.shoot(0, IDEAL_TICK);
    settle(c);
    expect(c.s.phase).toBe(MatchPhase.Over);
    expect(c.s.winner).toBe(0);
    expect(c.s.score).toEqual([1, 0]);
  });
  it("can be saved in the middle of a free throw and played on from there to the same end", () => {
    const c = atTheLine();
    c.press(0);
    c.step(30);
    const saved = createMatch(1, c.rules);
    copyInto(saved, c.s);
    const playOn = (): string => {
      c.step(IDEAL_TICK - 30);
      c.release(0);
      // Through the second one, which goes up by itself, and well into open play.
      c.step(FT_WAIT + 600);
      return hashState(c.s);
    };
    const first = playOn();
    expect(c.s.stats[0]!.freeThrows).toBe(2);
    copyInto(c.s, saved);
    c.press(0);
    expect(playOn()).toBe(first);
  });

  it("says so each time the ball is in the shooter's hands, and when one goes in", () => {
    const c = atTheLine();
    c.shoot(0, IDEAL_TICK);
    c.until(() => c.s.ballMode === BallMode.Dead, 600);
    expect(c.saw(EventType.Score)).toBe(true);
    expect(c.saw(EventType.BallReady)).toBe(false);
    c.until(() => c.s.ballMode === BallMode.Held, 600);
    expect(c.saw(EventType.BallReady)).toBe(true);
  });
});

describe("the computer and fouls", () => {
  type Kind = typeof STEADY;
  const QUICK = { ...STEADY, stealRate: 0, positionError: 0, pace: 1, react: 6 };
  /** Hands up at every shot, and never thinks about its feet. */
  const CARELESS: Kind = { ...QUICK, blockRate: 0, fakeBite: 1 };
  /** The same, but it knows the rule. */
  const CAREFUL: Kind = { ...QUICK, blockRate: 0, fakeBite: 0 };
  /** Goes up for every shot, once the shooter's feet have left the floor. */
  const PATIENT: Kind = { ...QUICK, blockRate: 1, fakeBite: 0 };
  const versus = (skill: Kind): MatchRules => ({ halfSeconds: 90, shotClockSeconds: 12, teamSize: 1, skills: [null, skill], mates: [skill, skill], guide: 0 });

  /**
   * The person shoots from five metres. The computer starts behind, as a beaten defender or
   * a helper does, and comes for its place on the basket side: the shooter is in the way.
   * How often it is called, and how often it leaves the floor at all.
   */
  function lateArrivals(skill: Kind): { fouls: number; jumps: number } {
    let fouls = 0;
    let jumps = 0;
    for (let seed = 1; seed <= 4; seed++) {
      for (const angle of [0.75, 0.9, 1]) {
        for (const gap of [1.8, 2.4]) {
          const c = Court.live(versus(skill), seed);
          c.placeFromHoop(0, 5);
          c.give(0);
          const a = angle * Math.PI;
          // Angle 0 is the basket side. Half a turn is straight behind the shooter.
          const dx = Math.sin(a);
          const dz = -Math.cos(a);
          c.place(1, dx * gap, -HOOP_Z + 5 + dz * gap);
          c.press(0);
          let jumped = false;
          for (let k = 0; k < IDEAL_TICK; k++) {
            c.step();
            if (c.player(1).act === Act.Jump) jumped = true;
          }
          c.release(0);
          do {
            c.step();
            if (c.player(1).act === Act.Jump) jumped = true;
          } while (c.s.ballMode === BallMode.Shot);
          fouls += c.s.fouls[1]!;
          if (jumped) jumps++;
        }
      }
    }
    return { fouls, jumps };
  }

  it("the careless kind hops into the shooter it is leaning on as the ball goes, and is called for it", () => {
    expect(lateArrivals(CARELESS).fouls).toBeGreaterThan(18);
  });

  it("the careful kind keeps its hands up and its feet down while it is running at a shooter: it is never called", () => {
    expect(lateArrivals(CAREFUL).fouls).toBe(0);
  });

  it("the patient shot blocker is never called either: stuck behind a shooter, it stays down", () => {
    expect(lateArrivals(PATIENT).fouls).toBe(0);
  });

  it("the patient shot blocker still goes straight up at a shot taken in its face", () => {
    let jumps = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const c = Court.live(versus(PATIENT), seed);
      c.placeFromHoop(0, 5);
      c.give(0);
      c.place(1, 0, -HOOP_Z + 5 - 0.95);
      c.press(0);
      let jumped = false;
      for (let k = 0; k < IDEAL_TICK; k++) {
        c.step();
        if (c.player(1).act === Act.Jump) jumped = true;
      }
      c.release(0);
      c.until(() => c.s.ballMode !== BallMode.Shot, 600);
      if (jumped) jumps++;
      expect(c.s.fouls[1]).toBe(0);
    }
    expect(jumps).toBe(6);
  });

  it("takes its own free throws without anyone touching the controls, and makes most of them", () => {
    let taken = 0;
    let made = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const c = Court.live(versus(STEADY), seed);
      // The computer is fouled on the dribble, with the person's team out of fouls to give.
      c.place(1, 0, 3);
      c.give(1);
      c.s.fouls[0] = FREE_FOULS;
      c.step(2);
      const h = c.player(1);
      const bx = c.s.ball.x - h.x;
      const bz = c.s.ball.z - h.z;
      const out = Math.hypot(bx, bz) || 1;
      c.place(0, h.x + (bx / out) * 0.78, h.z + (bz / out) * 0.78);
      c.s.bounce = (DRIBBLE_TICKS >> 1) - 7;
      c.tap(0);
      c.until(() => c.s.stop === Stop.Foul || c.player(0).act === Act.Stun, 20);
      expect(c.s.stop).toBe(Stop.Foul);
      expect(c.s.ftLeft).toBe(2);
      c.until(() => c.s.phase === MatchPhase.FreeThrow, 900);
      expect(c.s.ftShooter).toBe(1);
      const before = c.s.clock;
      c.until(() => c.s.phase === MatchPhase.Live, 1200);
      expect(c.s.clock).toBe(before);
      c.until(() => c.s.ballMode !== BallMode.Shot, 600);
      taken += c.s.stats[1]!.freeThrows;
      made += c.s.stats[1]!.freeThrowsMade;
    }
    expect(taken).toBe(16);
    expect(made).toBeGreaterThan(taken * 0.6);
  });
});
