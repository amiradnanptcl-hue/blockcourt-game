// The moves that open as somebody plays: what each does, when it may be done, and what it costs.
import { describe, expect, it } from "vitest";
import { EventType } from "../../src/sim/events";
import { DUNK_IDEAL, dunks, Kind, timing } from "../../src/sim/finish";
import { commandLag, commandMove, commandSwipe, heardLate, carried, Move, NEUTRAL, packCommand } from "../../src/sim/match/command";
import { attackSign, HOOP_Z } from "../../src/sim/match/court";
import { ALL_OPEN, type MatchRules, Open } from "../../src/sim/match/rules";
import { Act, BallMode, MatchPhase, Play } from "../../src/sim/match/state";
import { contestOn, hoopDistance, shotScale } from "../../src/sim/match/step";
import { LOB_IDEAL, lobTo, onFire, SPIN_TICKS, Trick } from "../../src/sim/match/tricks";
import { LOB_WARY } from "../../src/sim/match/tuning";
import { IDEAL_TICK } from "../../src/sim/shot";
import { Court } from "./harness";
import { FIVE_STILL, HANDS_ON } from "./rules";

/** Two against each other, the first with only so many moves. */
const only = (mask: number, rules: MatchRules = HANDS_ON): MatchRules => ({ ...rules, open: [mask, ALL_OPEN] });

/** Player 0 has the ball so far out, going at the ring, with the other one well out of it. */
function driving(out: number, across = 0, rules: MatchRules = HANDS_ON, speed = 4): Court {
  const c = Court.live(rules);
  for (let i = 1; i < c.s.players.length; i++) c.place(i, (i % 2 ? 6.8 : -6.8), attackSign(0) * (i < c.s.size ? -4 : -9) - i);
  c.give(0);
  c.placeFromHoop(0, out, across);
  const p = c.player(0);
  p.vz = attackSign(0) * speed;
  p.fx = 0;
  p.fz = attackSign(0);
  return c;
}

/** Stands anybody so far out from the ring that team 0 goes for. */
const stand = (c: Court, slot: number, out: number, across = 0): void => c.place(slot, across, attackSign(0) * (HOOP_Z - out));

describe("a move in a command", () => {
  it("goes with a flick, and is told from the lag of a button", () => {
    const c = packCommand(3, -7, true, -1, Move.Back);
    expect([commandSwipe(c), commandMove(c), commandLag(c)]).toEqual([-1, Move.Back, 0]);
    const b = packCommand(3, -7, true, 0, 9);
    expect([commandSwipe(b), commandMove(b), commandLag(b)]).toEqual([0, Move.Cross, 9]);
    expect(commandMove(NEUTRAL)).toBe(Move.Cross);
  });

  it("is still the same move when it is heard late, and is not carried on", () => {
    const c = packCommand(0, 0, false, 1, Move.Spin);
    expect(heardLate(c, 5)).toBe(c);
    expect(carried(c)).toBe(NEUTRAL);
  });
});

describe("the step-back", () => {
  it("hops away from the ring with the ball, facing it, and is ready to shoot", () => {
    const c = driving(5);
    const from = hoopDistance(c.player(0));
    c.stick(0, 0, 7 * attackSign(0));
    c.move(0, Move.Back);
    expect(c.player(0).trick).toBe(Trick.Back);
    expect(c.saw(EventType.Trick)).toBe(true);
    c.stick(0, 0, 0);
    c.step(40);
    const p = c.player(0);
    expect(hoopDistance(p)).toBeGreaterThan(from + 0.5);
    expect(hoopDistance(p)).toBeLessThan(from + 1.4);
    expect(p.fz * attackSign(0)).toBeGreaterThan(0.95);
    expect(p.trick).toBe(Trick.None);
    expect(c.s.holder).toBe(0);
    c.shoot(0, IDEAL_TICK);
    c.until(() => c.s.last.kind === Play.Make, 400);
  });

  it("goes straight into a shot, if the button comes down before it is over", () => {
    const c = driving(5);
    c.move(0, Move.Back);
    c.step(6);
    const from = hoopDistance(c.player(0));
    c.press(0);
    c.step(30);
    expect(c.player(0).act).toBe(Act.Shoot);
    expect(c.player(0).kind).toBe(Kind.Jumper);
    expect(hoopDistance(c.player(0))).toBeGreaterThan(from + 0.4);
  });

  it("does nothing until it is open", () => {
    const c = driving(5, 0, only(ALL_OPEN & ~Open.StepBack));
    c.move(0, Move.Back);
    expect(c.player(0).trick).toBe(Trick.None);
    expect(c.player(0).burst).toBe(0);
    expect(c.saw(EventType.Trick)).toBe(false);
  });

  it("costs a defender who was backing off their feet, and nobody who stood still", () => {
    for (const [speed, falls] of [[3.2, true], [0.4, false]] as const) {
      const c = driving(5);
      stand(c, 1, 3.8);
      c.player(1).vz = attackSign(0) * speed;
      c.move(0, Move.Back);
      c.step(2);
      expect(c.player(1).act === Act.Stun, `going back at ${speed} m/s`).toBe(falls);
      expect(c.saw(EventType.Shake)).toBe(falls);
    }
  });
});

describe("a defender crossed over", () => {
  it("loses their feet if they were running the other way", () => {
    for (const [vx, falls] of [[3, true], [-3, false], [0, false]] as const) {
      const c = driving(6);
      stand(c, 1, 4.7);
      c.player(1).vx = vx;
      c.swipe(0, -1);
      c.step(2);
      expect(c.player(1).act === Act.Stun, `sliding at ${vx} m/s`).toBe(falls);
    }
  });
});

describe("the spin", () => {
  it("carries the ball round a defender who stands in the way, a whole turn, and into the other hand", () => {
    const c = driving(6.5);
    stand(c, 1, 4.9);
    const p = c.player(0);
    p.side = 1;
    c.stick(0, 0, 7 * attackSign(0));
    c.move(0, Move.Spin);
    expect(p.trick).toBe(Trick.Spin);
    let back = 1;
    let round = 0;
    let yaw = Math.atan2(p.fx, p.fz);
    for (let i = 0; i < SPIN_TICKS; i++) {
      c.step();
      back = Math.min(back, p.fz * attackSign(0));
      const now = Math.atan2(p.fx, p.fz);
      round += Math.atan2(Math.sin(now - yaw), Math.cos(now - yaw));
      yaw = now;
      expect(c.s.ball.y, "the ball is in the hand all the way round").toBeGreaterThan(0.6);
    }
    expect(back).toBeLessThan(-0.95);
    expect(Math.abs(round)).toBeCloseTo(2 * Math.PI, 0);
    expect(p.trick).toBe(Trick.None);
    expect(p.side).toBe(-1);
    c.step(30);
    expect(c.s.holder).toBe(0);
    expect(hoopDistance(p)).toBeLessThan(hoopDistance(c.player(1)));
  });

  it("keeps the ball from a hand that reaches for it", () => {
    for (let wait = 0; wait < SPIN_TICKS - 8; wait += 6) {
      const c = driving(6.5);
      stand(c, 1, 5.4);
      c.move(0, Move.Spin);
      c.step(wait);
      c.tap(1);
      c.step(8);
      expect(c.saw(EventType.Steal), `a reach ${wait} steps into it`).toBe(false);
    }
  });

  it("is for somebody on the move: standing, a flick up does nothing", () => {
    const c = driving(6.5, 0, HANDS_ON, 0);
    c.move(0, Move.Spin);
    expect(c.player(0).trick).toBe(Trick.None);
  });

  it("goes up with the ball at the end of it, if the button is down by then", () => {
    const c = driving(4.6);
    c.stick(0, 0, 7 * attackSign(0));
    c.move(0, Move.Spin);
    c.step(20);
    c.press(0);
    c.step(SPIN_TICKS - 20 + 2);
    expect(c.player(0).act).toBe(Act.Shoot);
  });
});

describe("the 360", () => {
  /** On the way up to a dunk, `t` steps in. */
  const rising = (t: number, rules: MatchRules = HANDS_ON): Court => {
    const c = driving(3.2, 0, rules);
    c.press(0);
    c.step(t);
    expect(dunks(c.player(0).kind)).toBe(true);
    return c;
  };

  it("turns once round in the air, asks for a better moment, and goes in at the right one", () => {
    const plain = rising(50);
    const c = rising(50);
    c.swipe(0, 1);
    plain.step();
    const p = c.player(0);
    expect(p.trick).toBe(Trick.Round);
    expect(shotScale(c.s, 0)).toBeLessThan(shotScale(plain.s, 0) * 0.85);
    let back = 1;
    c.until(() => {
      back = Math.min(back, p.fz * attackSign(0));
      return p.t >= DUNK_IDEAL;
    });
    expect(back).toBeLessThan(-0.9);
    expect(p.fz * attackSign(0)).toBeGreaterThan(0.95);
    c.release(0);
    c.until(() => c.s.last.kind === Play.Make, 200);
    expect(c.s.score[0]).toBe(2);
  });

  it("is too late once there is no time left to come round", () => {
    const c = rising(74);
    c.swipe(0, 1);
    expect(c.player(0).trick).toBe(Trick.None);
  });

  it("does nothing until it is open", () => {
    const c = rising(50, only(0));
    c.swipe(0, 1);
    expect(c.player(0).trick).toBe(Trick.None);
  });
});

describe("the euro step", () => {
  const laying = (dir: number): Court => {
    const c = driving(3.7, 0, HANDS_ON, 2.4);
    c.press(0);
    c.step(8);
    expect(c.player(0).kind).toBe(Kind.Layup);
    if (dir) c.swipe(0, dir);
    else c.step();
    return c;
  };

  it("goes wide to the side of the flick, and still gets to the ring", () => {
    for (const dir of [-1, 1]) {
      const plain = laying(0);
      const c = laying(dir);
      expect(c.player(0).trick).toBe(Trick.Euro);
      let wide = 0;
      for (let i = 0; i < 40; i++) {
        c.step();
        plain.step();
        wide = Math.max(wide, (c.player(0).x - plain.player(0).x) * dir);
      }
      expect(wide).toBeGreaterThan(0.35);
      c.until(() => c.player(0).t >= timing(Kind.Layup).ideal);
      c.release(0);
      c.until(() => c.s.last.kind === Play.Make, 300);
    }
  });
});

describe("the fadeaway", () => {
  /** A shot from so far out with a hand in the face, and the stick held one way. */
  const shot = (pull: number, rules: MatchRules = HANDS_ON): Court => {
    const c = driving(4.4, 0, rules, 0);
    stand(c, 1, 3.4);
    c.press(1);
    c.step(4);
    c.stick(0, 0, pull * attackSign(0));
    c.press(0);
    c.step(IDEAL_TICK);
    return c;
  };

  it("drifts back out of reach in the air, with a little less room for error", () => {
    const straight = shot(0);
    const c = shot(-7);
    expect(c.player(0).trick).toBe(Trick.Fade);
    expect(straight.player(0).trick).toBe(Trick.None);
    expect(hoopDistance(c.player(0))).toBeGreaterThan(hoopDistance(straight.player(0)) + 0.25);
    expect(contestOn(c.s, 0)).toBeLessThan(contestOn(straight.s, 0) * 0.7);
    expect(shotScale(c.s, 0)).toBeGreaterThan(shotScale(straight.s, 0));
    // With nobody there it only costs.
    const free = shot(-7);
    const still = shot(0);
    for (const k of [free, still]) k.place(1, 6.5, 0);
    expect(shotScale(free.s, 0)).toBeLessThan(shotScale(still.s, 0));
    c.release(0);
    c.until(() => c.s.last.kind === Play.Make || c.s.last.kind === Play.Miss, 400);
    expect(c.s.last.kind).toBe(Play.Make);
  });

  it("does nothing until it is open", () => {
    expect(shot(-7, only(0)).player(0).trick).toBe(Trick.None);
  });
});

describe("on fire", () => {
  it("is three baskets in a row by a team, whoever scores them, until it misses", () => {
    const c = Court.live(FIVE_STILL);
    const before = shotScale(c.s, 0);
    for (let n = 0; n < 3; n++) {
      expect(onFire(c.s, 0)).toBe(false);
      c.until(() => c.s.phase === MatchPhase.Live);
      for (let i = 0; i < 10; i++) c.place(i, i % 2 ? 6.8 : -6.8, i * 0.9 - 4);
      c.give(n);
      c.placeFromHoop(n, 5);
      c.s.last.kind = Play.None;
      c.shoot(0, IDEAL_TICK);
      c.until(() => c.s.last.kind === Play.Make, 400);
    }
    expect(onFire(c.s, 0)).toBe(true);
    expect(onFire(c.s, 1)).toBe(false);
    expect(before).toBeGreaterThan(0);
    c.until(() => c.s.phase === MatchPhase.Live);
    for (let i = 0; i < 10; i++) c.place(i, i % 2 ? 6.8 : -6.8, i * 0.9 - 4);
    c.give(0);
    c.placeFromHoop(0, 5);
    const hot = shotScale(c.s, 0);
    c.s.run[0] = 0;
    expect(hot).toBeGreaterThan(shotScale(c.s, 0) * 1.1);
    c.s.run[0] = 3;
    c.placeFromHoop(0, 9);
    c.shoot(0, IDEAL_TICK + 16);
    expect(onFire(c.s, 0)).toBe(true);
    c.until(() => !onFire(c.s, 0), 600);
    expect(c.s.score[0]).toBe(6);
  });

  it("is only for a team that has it open", () => {
    const c = Court.live(only(0));
    c.s.run[0] = c.s.run[1] = 4;
    expect([onFire(c.s, 0), onFire(c.s, 1)]).toEqual([false, true]);
  });
});

describe("the alley-oop", () => {
  /** Player 0 has the ball out in front, player 2 is on the way to the ring with nobody near. */
  const set = (rules: MatchRules = FIVE_STILL): Court => {
    const c = Court.live(rules);
    for (let i = 0; i < 10; i++) c.place(i, i % 2 ? 6.8 : -6.8, -attackSign(0) * (2 + i));
    c.give(0);
    c.placeFromHoop(0, 7.5, -2);
    c.placeFromHoop(2, 3.6, 1.2);
    return c;
  };

  it("is on offer when a team-mate can get up to the ring, and not when somebody is in the way", () => {
    const c = set();
    expect(lobTo(c.s, 0)).toBe(2);
    stand(c, 7, 2.2, 0.7);
    expect(lobTo(c.s, 0)).toBe(-1);
    expect(lobTo(set(only(0, FIVE_STILL)).s, 0)).toBe(-1);
  });

  for (const late of [0, 3, -4]) {
    it(`goes down with a tap as the ball gets there, ${late} steps out`, () => {
      const c = set();
      c.pass(0);
      c.until(() => c.s.ballMode === BallMode.Pass, 80);
      const q = c.player(2);
      expect(q.trick).toBe(Trick.Lob);
      expect(c.s.control[0], "the thumbs go with the one it is for").toBe(2);
      c.until(() => q.act === Act.Shoot && q.t >= LOB_IDEAL + late, 200);
      c.press(0);
      c.step(3);
      c.release(0);
      c.until(() => c.s.last.kind === Play.Make, 200);
      expect(c.s.last.by).toBe(2);
      expect(c.s.score[0]).toBe(2);
      expect(c.s.stats[0]!.passes).toBe(1);
      c.step(40);
      expect(c.saw(EventType.Grab)).toBe(true);
    });
  }

  it("comes to nothing if nobody taps", () => {
    const c = set();
    c.pass(0);
    c.until(() => c.s.last.kind === Play.Miss, 500);
    expect(c.s.score[0]).toBe(0);
  });

  it("meets the hands: the ball never jumps on its way", () => {
    const c = set();
    c.pass(0);
    let far = 0;
    c.until(() => {
      const b = c.s.ball;
      far = Math.max(far, Math.hypot(b.x - b.px, b.y - b.py, b.z - b.pz) * 120);
      return c.player(2).act === Act.Shoot && c.player(2).t > 84;
    }, 400);
    expect(far).toBeLessThan(19);
    expect(c.s.holder).toBe(2);
  });

  it("is not on offer again until the other side has stopped watching for it", () => {
    const c = set();
    c.pass(0);
    c.until(() => c.s.ballMode === BallMode.Pass, 80);
    // The step it left the hands in is the one just taken.
    const thrown = c.s.tick - 1;
    const after = set();
    after.s.lobbed[0] = after.s.tick;
    expect(lobTo(after.s, 0)).toBe(-1);
    after.s.lobbed[0] = after.s.tick - LOB_WARY;
    expect(lobTo(after.s, 0)).toBe(2);
    expect(c.s.lobbed[0], "remembered from the throw").toBe(thrown);
    expect(c.s.lobbed[1], "and only for the side that threw it").toBeLessThan(0);
  });

  it("is an ordinary pass when there is no way up", () => {
    const c = set();
    stand(c, 7, 2.2, 0.7);
    c.pass(0);
    c.until(() => c.s.ballMode === BallMode.Pass, 80);
    expect(c.s.players.every((p) => p.trick === Trick.None)).toBe(true);
  });
});
