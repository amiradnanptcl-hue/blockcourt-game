import { describe, expect, it } from "vitest";
import { Coach, Lesson } from "../../src/ui/coach";
import { attackSign, HOOP_Z } from "../../src/sim/match/court";
import { BallMode, MatchPhase, Stop } from "../../src/sim/match/state";
import { ALL_OPEN, Open } from "../../src/sim/match/rules";
import { Trick } from "../../src/sim/match/tricks";
import { DRIBBLE_TICKS, FREE_FOULS } from "../../src/sim/match/tuning";
import { IDEAL_TICK } from "../../src/sim/shot";
import { Court } from "../match/harness";

const ALL_LEARNT = ["move", "shoot", "pass", "cross", "guard", "switch", "steal", "jump", "line"];

/** Steps the court, showing each step to the coach, and says what it asked for last. */
function watch(c: Court, coach: Coach, steps: number): Lesson | null {
  let last: Lesson | null = null;
  for (let i = 0; i < steps; i++) {
    c.step();
    last = coach.watch(c.s, 0);
  }
  return last;
}

describe("the coach", () => {
  it("says nothing until the ball is in play", () => {
    const c = new Court();
    const coach = new Coach([]);
    expect(watch(c, coach, 30)).toBe(null);
  });

  it("teaches moving first, and stops once it has been done", () => {
    const c = Court.live();
    const coach = new Coach([]);
    expect(watch(c, coach, 5)).toBe(Lesson.Move);
    c.stick(0, 0, -7);
    watch(c, coach, 120);
    expect(coach.learnt).toContain(Lesson.Move);
  });

  it("asks for the shot only from where it can go in: before that, to get closer", () => {
    const c = Court.live();
    const coach = new Coach([Lesson.Move]);
    // Play starts under one's own basket.
    expect(watch(c, coach, 5)).toBe(Lesson.Closer);
    c.placeFromHoop(0, 8.4);
    expect(watch(c, coach, 5)).toBe(Lesson.Closer);
    c.placeFromHoop(0, 7);
    expect(watch(c, coach, 5)).toBe(Lesson.Shoot);
    // It is a way of getting to the shot and not a lesson of its own, so there is nothing to have learnt.
    expect(coach.learnt).toEqual([Lesson.Move]);
  });

  it("then teaches the shot, until one has been let go", () => {
    const c = Court.live();
    const coach = new Coach([Lesson.Move]);
    c.placeFromHoop(0, 6);
    expect(watch(c, coach, 5)).toBe(Lesson.Shoot);
    c.press(0);
    watch(c, coach, 70);
    c.release(0);
    watch(c, coach, 2);
    expect(coach.learnt).toContain(Lesson.Shoot);
  });

  it("then teaches the crossover", () => {
    const c = Court.live();
    const coach = new Coach([Lesson.Move, Lesson.Shoot]);
    expect(watch(c, coach, 5)).toBe(Lesson.Cross);
    c.swipe(0, 1);
    watch(c, coach, 2);
    expect(coach.learnt).toContain(Lesson.Cross);
  });

  it("teaches defending only when the other side has the ball", () => {
    const c = Court.live();
    const coach = new Coach([Lesson.Move, Lesson.Shoot, Lesson.Cross]);
    expect(watch(c, coach, 5)).toBe(null);
    c.give(1);
    expect(watch(c, coach, 5)).toBe(Lesson.Guard);
    c.press(0);
    watch(c, coach, 60);
    expect(coach.learnt).toContain(Lesson.Guard);
  });

  it("teaches the steal next, then the jump", () => {
    const c = Court.live();
    const coach = new Coach([Lesson.Move, Lesson.Shoot, Lesson.Cross, Lesson.Guard]);
    c.give(1);
    expect(watch(c, coach, 5)).toBe(Lesson.Steal);
    c.press(0);
    watch(c, coach, 4);
    c.release(0);
    watch(c, coach, 2);
    expect(coach.learnt).toContain(Lesson.Steal);
    watch(c, coach, 120);
    c.give(1);
    expect(watch(c, coach, 5)).toBe(Lesson.Jump);
    // Hands up, then let go as the shot goes up.
    c.press(0);
    c.press(1);
    watch(c, coach, 50);
    c.release(0);
    watch(c, coach, 3);
    expect(coach.learnt).toContain(Lesson.Jump);
  });

  it("has nothing left to say once everything is learnt", () => {
    const c = Court.live();
    const coach = new Coach([Lesson.Move, Lesson.Shoot, Lesson.Cross, Lesson.Guard, Lesson.Steal, Lesson.Jump]);
    expect(watch(c, coach, 5)).toBe(null);
    c.give(1);
    expect(watch(c, coach, 5)).toBe(null);
  });

  it("reports a lesson as newly learnt once", () => {
    const c = Court.live();
    const coach = new Coach([]);
    c.stick(0, 0, -7);
    let fresh = 0;
    for (let i = 0; i < 200; i++) {
      c.step();
      coach.watch(c.s, 0);
      if (coach.takeFresh()) fresh++;
    }
    expect(fresh).toBe(1);
  });

  /** The person's player 1 reaches in on the computer's dribble with the ball up at the hand. */
  function reachIn(shots: boolean): Court {
    const c = Court.live();
    c.place(0, 0, 2);
    c.give(0);
    c.player(0).side = 1;
    c.place(1, 0.85, 1.7);
    c.step(3);
    c.s.bounce = (DRIBBLE_TICKS >> 1) - 10;
    if (shots) c.s.fouls[1] = FREE_FOULS;
    return c;
  }

  it("says why when the whistle goes against the person's own reach, until play starts again", () => {
    const c = reachIn(false);
    const coach = new Coach(ALL_LEARNT);
    c.tap(1);
    let said: Lesson | null = null;
    for (let i = 0; i < 40 && c.s.stop !== Stop.Foul; i++) {
      c.step();
      said = coach.watch(c.s, 1);
    }
    expect(c.s.stop).toBe(Stop.Foul);
    expect(said).toBe(Lesson.ReachFoul);
    let after: Lesson | null = said;
    for (let i = 0; i < 900; i++) {
      c.step();
      after = coach.watch(c.s, 1);
      if (c.s.phase === MatchPhase.Live) break;
      expect(after).toBe(Lesson.ReachFoul);
    }
    expect(c.s.phase).toBe(MatchPhase.Live);
    expect(after).not.toBe(Lesson.ReachFoul);
    // It is the reason for a call, not a lesson to be ticked off.
    expect(coach.learnt).not.toContain(Lesson.ReachFoul);
  });

  it("says why when the person jumps into a shooter", () => {
    const c = Court.live();
    c.placeFromHoop(0, 5);
    c.give(0);
    c.place(1, 0, -HOOP_Z + 5 - 0.74);
    const coach = new Coach(ALL_LEARNT);
    c.press(0);
    c.press(1);
    c.step(68);
    c.player(1).vz = 3;
    c.release(1);
    c.step(IDEAL_TICK - 68);
    c.release(0);
    let said: Lesson | null = null;
    for (let i = 0; i < 400 && c.s.stop !== Stop.Foul; i++) {
      c.step();
      said = coach.watch(c.s, 1);
    }
    expect(c.s.stop).toBe(Stop.Foul);
    expect(said).toBe(Lesson.JumpFoul);
  });

  it("says nothing about a foul the other team gave", () => {
    const c = reachIn(false);
    const coach = new Coach(ALL_LEARNT);
    c.tap(1);
    let said: Lesson | null = null;
    for (let i = 0; i < 40 && c.s.stop !== Stop.Foul; i++) {
      c.step();
      said = coach.watch(c.s, 0);
    }
    expect(c.s.stop).toBe(Stop.Foul);
    expect(said).toBe(null);
  });

  it("shows how a free throw is taken, until the person has taken one", () => {
    const c = reachIn(true);
    const coach = new Coach([]);
    c.tap(1);
    c.until(() => c.s.phase === MatchPhase.FreeThrow, 900);
    expect(watch(c, coach, 5)).toBe(Lesson.Line);
    c.press(0);
    watch(c, coach, IDEAL_TICK);
    c.release(0);
    watch(c, coach, 2);
    expect(coach.learnt).toContain(Lesson.Line);
    c.until(() => c.s.ballMode === BallMode.Held, 600);
    expect(watch(c, coach, 5)).toBe(null);
  });

  it("does not show it for the computer's free throws", () => {
    const c = reachIn(true);
    const coach = new Coach([]);
    c.tap(1);
    c.until(() => c.s.phase === MatchPhase.FreeThrow, 900);
    let last: Lesson | null = null;
    for (let i = 0; i < 5; i++) {
      c.step();
      last = coach.watch(c.s, 1);
    }
    expect(last).toBe(null);
  });
});

describe("a move that has opened", () => {
  const BASICS = [...ALL_LEARNT];
  /** The person's own player with the ball, so far out, going at the ring this fast, and somebody in front of them. */
  function guarded(out: number, speed: number, open: number, gap = 1.3): Court {
    const c = Court.live();
    c.placeFromHoop(0, out);
    c.place(1, 0, attackSign(0) * (HOOP_Z - out + gap));
    c.give(0);
    c.player(0).vz = attackSign(0) * speed;
    c.s.open[0] = open;
    return c;
  }

  it("is brought up at the moment it is for, and not before it has opened", () => {
    expect(new Coach(BASICS).watch(guarded(6, 0, Open.StepBack).s, 0)).toBe(Lesson.StepBack);
    expect(new Coach(BASICS).watch(guarded(6, 0, 0).s, 0)).toBe(null);
    // Nobody in the way: nothing to step back from.
    expect(new Coach(BASICS).watch(guarded(6, 0, Open.StepBack, 4).s, 0)).toBe(null);
    expect(new Coach(BASICS).watch(guarded(6, 4, Open.Spin).s, 0)).toBe(Lesson.Spin);
    expect(new Coach(BASICS).watch(guarded(6, 0, Open.Spin).s, 0)).toBe(null);
    expect(new Coach(BASICS).watch(guarded(5, 0, Open.Fade).s, 0)).toBe(Lesson.Fade);
    const alone = (speed: number, open: number): Court => {
      const c = guarded(3.2, speed, open);
      c.place(1, 6, 0);
      return c;
    };
    expect(new Coach(BASICS).watch(alone(4, Open.Round).s, 0)).toBe(Lesson.Round);
    expect(new Coach(BASICS).watch(alone(2, Open.Euro).s, 0)).toBe(Lesson.Euro);
  });

  it("the newest comes first, and what is done once is not said again", () => {
    const c = guarded(6, 0, Open.StepBack | Open.Fade);
    const coach = new Coach(BASICS);
    expect(coach.watch(c.s, 0)).toBe(Lesson.Fade);
    c.player(0).trick = Trick.Fade;
    coach.watch(c.s, 0);
    expect(coach.learnt).toContain(Lesson.Fade);
    expect(coach.takeFresh()).toBe(true);
    c.player(0).trick = Trick.None;
    c.s.tick += 2000;
    expect(coach.watch(c.s, 0)).toBe(Lesson.StepBack);
  });

  it("waits until somebody can move and shoot", () => {
    expect(new Coach([]).watch(guarded(6, 0, ALL_OPEN).s, 0)).toBe(Lesson.Move);
    expect(new Coach([Lesson.Move, Lesson.Shoot]).watch(guarded(6, 0, Open.StepBack).s, 0)).toBe(Lesson.StepBack);
  });

  it("is up long enough to be read, and does not nag", () => {
    const c = guarded(6, 0, Open.StepBack);
    const coach = new Coach(BASICS);
    let up = 0;
    let times = 0;
    let was: Lesson | null = null;
    for (let i = 0; i < 120 * 90; i++) {
      c.s.tick++;
      const now = coach.watch(c.s, 0);
      if (now) up++;
      if (now && !was) times++;
      was = now;
    }
    expect(times).toBeGreaterThan(1);
    expect(times).toBeLessThanOrEqual(4);
    expect(up / times / 120).toBeGreaterThan(1.8);
    expect(up / (120 * 90)).toBeLessThan(0.2);
  });
});
