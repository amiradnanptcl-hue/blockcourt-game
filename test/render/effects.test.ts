// What the picture makes of a match: which moments light up, how much, and in whose colours.
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { InstancedBufferAttribute } from "three";
import { LOOKS } from "../../src/goals/looks";
import { TEAMS } from "../../src/levels/teams";
import { Shape } from "../../src/render/bursts";
import { Effects } from "../../src/render/effects";
import { ink, IRON, OURS, THEIRS, TRAIL } from "../../src/render/ink";
import { EventType, type SimEvent } from "../../src/sim/events";
import { Kind } from "../../src/sim/finish";
import { BallMode, MatchPhase, type MatchState } from "../../src/sim/match/state";
import { Match } from "../../src/sim/match/match";
import { Grade, HOT_STREAK } from "../../src/sim/shot";
import { FIVE_WATCH } from "../match/rules";

const eye = new Vector3(0, 6, 4);
const FRAME = 1 / 60;

/** A match with the ball in the air or in hand, and the effects that go with it. */
class Scene {
  readonly s: MatchState = new Match(3, FIVE_WATCH).state;
  readonly fx: Effects;
  readonly ball = new Vector3(0, 2.5, -4);

  constructor(calm = false) {
    this.fx = new Effects(calm);
    this.s.phase = MatchPhase.Live;
  }

  tell(type: EventType, strength = 0, by = 0): void {
    const { x, y, z } = this.ball;
    const e: SimEvent = { type, x, y, z, strength, by };
    this.fx.onEvent(e, this.s);
  }

  run(frames: number, vx = 0, vy = 0, vz = 0): void {
    for (let i = 0; i < frames; i++) {
      this.ball.x += vx * FRAME;
      this.ball.y += vy * FRAME;
      this.ball.z += vz * FRAME;
      this.fx.update(this.s, FRAME, this.ball, eye);
    }
  }

  shoot(grade: Grade, by = 0): void {
    this.s.ballMode = BallMode.Shot;
    this.s.shooter = by;
    this.tell(EventType.Release, grade, by);
  }
}

describe("a shot", () => {
  it("burns when it is let go perfectly, leaves a little when it is good, and next to nothing when it is neither", () => {
    const strength = (grade: Grade): number => {
      const c = new Scene();
      c.shoot(grade);
      c.run(20, 0, 3, -6);
      return c.fx.streak.strength;
    };
    expect(strength(Grade.Perfect)).toBeGreaterThan(1.5 * strength(Grade.Good));
    expect(strength(Grade.Good)).toBeGreaterThan(1.5 * strength(Grade.Early));
    expect(strength(Grade.Late)).toBe(strength(Grade.Early));
  });

  it("burns in the colours of whichever side let it go", () => {
    const c = new Scene();
    c.shoot(Grade.Perfect, 2);
    expect(c.fx.streak.fire).toBe(TRAIL);
    expect(TRAIL).toEqual(OURS);
    c.shoot(Grade.Perfect, 7);
    expect(c.fx.streak.fire).toBe(THEIRS);
  });

  it("leaves the trail of the ball the person has chosen, and what the others shoot leaves their own", () => {
    const c = new Scene();
    const lava = LOOKS.find((l) => l.id === "lava")!;
    c.fx.wear(lava.trail ?? null);
    c.fx.dress(0, TEAMS.cobras.glow[0], TEAMS.frost.glow[0]);
    c.shoot(Grade.Perfect, 2);
    expect(c.fx.streak.fire.hot).toEqual(ink(lava.trail!.hot));
    expect(c.fx.streak.fire.tail).toEqual(ink(lava.trail!.tail));
    // At the ring it is still their team that has scored.
    expect(OURS.hot).toEqual(ink(TEAMS.cobras.glow[0].top));
    c.shoot(Grade.Perfect, 7);
    expect(c.fx.streak.fire).toBe(THEIRS);
    // The first ball has no trail of its own: it is in the lights of the team, whichever that is by then.
    c.fx.wear(null);
    expect(TRAIL).toEqual(OURS);
    c.fx.dress(0, TEAMS.riptide.glow[0], TEAMS.frost.glow[0]);
    expect(TRAIL).toEqual(OURS);
  });

  it("throws off a ring and sparks only when it is perfect", () => {
    const c = new Scene();
    c.shoot(Grade.Good);
    c.run(1);
    expect(c.fx.bursts.alive()).toBe(0);
    c.shoot(Grade.Perfect);
    c.run(1);
    expect(c.fx.bursts.alive()).toBeGreaterThan(0);
    expect(c.fx.sparks.alive()).toBeGreaterThan(5);
  });

  it("burns from the hands of somebody who cannot miss, whatever the release", () => {
    const c = new Scene();
    c.s.run[0] = HOT_STREAK;
    c.shoot(Grade.Good, 1);
    expect(c.fx.streak.strength).toBe(1);
  });

  it("leaves nothing more behind it once it has met the iron", () => {
    const c = new Scene();
    c.shoot(Grade.Perfect);
    c.run(20, 0, 3, -6);
    c.tell(EventType.Rim, 3);
    c.run(40, 0, 1, 1);
    expect(c.fx.streak.mesh.visible).toBe(false);
  });
});

describe("a basket", () => {
  it("lights the net, more for three points than for two, and hardly for one", () => {
    const sparks = (points: number): number => {
      const c = new Scene();
      c.tell(EventType.Score, points);
      c.run(1);
      return c.fx.sparks.alive();
    };
    expect(sparks(3)).toBeGreaterThan(sparks(2));
    expect(sparks(2)).toBeGreaterThan(sparks(1));
  });

  it("has its light behind the net, where it does not cover the ball", () => {
    for (const kind of [Kind.Jumper, Kind.Dunk]) {
      const c = new Scene();
      c.s.players[0]!.kind = kind;
      c.tell(EventType.Score, 2);
      c.run(1);
      expect(c.fx.bursts.shapes()).toContain(Shape.Behind);
      expect(c.fx.bursts.shapes()).not.toContain(Shape.Star);
    }
  });

  it("goes off at the ring and on the floor for a dunk that goes in, and a hand on the ring only knocks sparks from it", () => {
    const c = new Scene();
    const p = c.s.players[0];
    if (!p) throw new Error("nobody");
    p.kind = Kind.Dunk;
    c.tell(EventType.Grab);
    c.run(1);
    const knocked = c.fx.sparks.alive();
    expect(knocked).toBeGreaterThan(5);
    expect(c.fx.bursts.shapes()).toEqual([Shape.Star]);
    c.fx.clear();
    c.tell(EventType.Score, 2);
    c.run(1);
    // At the ring, and again on the wood under it.
    expect(c.fx.bursts.shapes().filter((x) => x === Shape.Floor).length).toBeGreaterThan(1);
    expect(c.fx.bursts.shapes()).toContain(Shape.Behind);
    expect(c.fx.sparks.alive()).toBeGreaterThan(2 * knocked);
  });
});

describe("the ball in play", () => {
  it("leaves a short streak on a pass, which ends when it is caught", () => {
    const c = new Scene();
    c.s.ballMode = BallMode.Pass;
    c.tell(EventType.Pass, 6);
    c.run(10, 9, 0, 0);
    expect(c.fx.streak.mesh.visible).toBe(true);
    c.s.ballMode = BallMode.Held;
    c.tell(EventType.Catch);
    c.run(30);
    expect(c.fx.streak.mesh.visible).toBe(false);
  });

  it("whips from hand to hand, and shows where it was blocked or stolen", () => {
    const c = new Scene();
    c.tell(EventType.Cross, 1);
    c.run(3, 4, 0, 0);
    expect(c.fx.streak.on).toBe(true);
    c.tell(EventType.Steal, 0, 7);
    c.run(1);
    expect(c.fx.streak.fire).toBe(THEIRS);
    expect(c.fx.bursts.alive()).toBe(1);
    c.tell(EventType.Block, 0, 2);
    c.run(1);
    expect(c.fx.streak.fire).toBe(OURS);
    expect(c.fx.bursts.alive()).toBeGreaterThan(1);
  });

  it("burns in the hands of somebody who cannot miss, and only in play", () => {
    const c = new Scene();
    c.s.ballMode = BallMode.Held;
    c.s.holder = 0;
    c.run(60);
    expect(c.fx.sparks.alive()).toBe(0);
    c.s.run[0] = HOT_STREAK;
    c.run(60);
    expect(c.fx.sparks.alive()).toBeGreaterThan(14);
    c.s.phase = MatchPhase.Dead;
    c.run(90);
    expect(c.fx.sparks.alive()).toBe(0);
  });
});

describe("the two teams' colours", () => {
  const glow = (club: keyof typeof TEAMS) => TEAMS[club].glow[0];
  const near = (a: Vector3, hex: string): void => expect(a.distanceTo(ink(hex))).toBeLessThan(0.02);

  it("are the fire of each side, and change with the teams, also for what is up already", () => {
    const c = new Scene();
    c.fx.dress(0, glow("cobras"), glow("ninjas"));
    near(OURS.hot, glow("cobras").top);
    near(OURS.edge, glow("cobras").foot);
    near(THEIRS.hot, glow("ninjas").top);
    c.shoot(Grade.Perfect, 1);
    near(c.fx.streak.mesh.material.uniforms.uHot!.value as Vector3, glow("cobras").top);
    c.fx.dress(1, glow("frost"), glow("rhinos"));
    near(OURS.hot, glow("frost").top);
    c.shoot(Grade.Perfect, 1);
    // The person is on the second side now, so the first one's shots are the other team's.
    near(c.fx.streak.mesh.material.uniforms.uHot!.value as Vector3, glow("rhinos").top);
    const flames = c.fx.sparks.mesh.material.uniforms.uFire!.value as Vector3[];
    near(flames[1]!, glow("frost").top);
    near(flames[5]!, glow("rhinos").top);
  });

  it("are not in the sparks off the iron, which are gold whoever plays", () => {
    const c = new Scene();
    c.fx.dress(0, glow("cobras"), glow("ninjas"));
    c.tell(EventType.Rim, 4);
    const hots = c.fx.bursts.mesh.geometry.getAttribute("aHot") as InstancedBufferAttribute;
    expect([hots.getX(0), hots.getY(0), hots.getZ(0)].map((v) => +v.toFixed(3))).toEqual(IRON.hot.toArray().map((v) => +v.toFixed(3)));
    expect(IRON.hot.x).toBeGreaterThan(0.9);
    expect(IRON.hot.z).toBeLessThan(0.4);
  });

  it("come down as paper when the person's own team has won", () => {
    const c = new Scene();
    const inks = c.fx.confetti.mesh.geometry.getAttribute("aInk") as InstancedBufferAttribute;
    const seen = (hex: string): number => {
      const { x, y, z } = ink(hex);
      let n = 0;
      for (let i = 0; i < inks.count; i++) if (Math.abs(inks.getX(i) - x) + Math.abs(inks.getY(i) - y) + Math.abs(inks.getZ(i) - z) < 0.02) n++;
      return n / inks.count;
    };
    c.fx.dress(0, glow("riptide"), glow("rhinos"));
    expect(seen(glow("riptide").top) + seen(glow("riptide").foot)).toBeGreaterThan(0.35);
    expect(seen(glow("rhinos").foot)).toBe(0);
    expect(seen("#ffffff")).toBeGreaterThan(0.05);
    c.fx.dress(0, glow("flamingos"), glow("rhinos"));
    expect(seen(glow("riptide").foot)).toBe(0);
    expect(seen(glow("flamingos").foot)).toBeGreaterThan(0.1);
  });
});

describe("a team that has just been chosen", () => {
  it("is greeted in its own lights where its captain stands, whichever side it is", () => {
    const c = new Scene();
    c.fx.hail(-0.5, 1.3, 0, true);
    c.run(1);
    const shapes = c.fx.bursts.shapes();
    expect(shapes).toContain(Shape.Star);
    expect(shapes).toContain(Shape.Ring);
    expect(c.fx.sparks.alive()).toBeGreaterThan(20);
    const hots = c.fx.bursts.mesh.geometry.getAttribute("aHot") as InstancedBufferAttribute;
    expect(hots.getX(0)).toBeCloseTo(OURS.hot.x, 3);
    c.fx.clear();
    c.fx.hail(0.5, 1.3, 0, false);
    c.run(1);
    const theirs = Array.from({ length: hots.count }, (_, i) => hots.getX(i));
    expect(theirs.some((x) => Math.abs(x - THEIRS.hot.x) < 0.001)).toBe(true);
  });

  it("is over in under a second", () => {
    const c = new Scene();
    c.fx.hail(-0.5, 1.3, 0, true);
    c.run(70);
    expect(c.fx.sparks.alive() + c.fx.bursts.alive()).toBe(0);
  });

  it("is not made anything of for somebody who has asked for less motion", () => {
    const c = new Scene(true);
    c.fx.hail(-0.5, 1.3, 0, true);
    c.run(1);
    expect(c.fx.sparks.alive() + c.fx.bursts.alive()).toBe(0);
  });
});

describe("the effects as a whole", () => {
  it("are all gone after a cut", () => {
    const c = new Scene();
    c.shoot(Grade.Perfect);
    c.run(6, 0, 3, -6);
    c.tell(EventType.Grab);
    c.fx.clear();
    expect(c.fx.streak.mesh.visible).toBe(false);
    expect(c.fx.sparks.alive() + c.fx.bursts.alive()).toBe(0);
  });

  it("keep to the streak for somebody who has asked for less motion", () => {
    const c = new Scene(true);
    c.shoot(Grade.Perfect);
    c.run(6, 0, 3, -6);
    c.tell(EventType.Grab);
    c.tell(EventType.Score, 3);
    c.run(1);
    expect(c.fx.streak.mesh.visible).toBe(true);
    expect(c.fx.sparks.alive() + c.fx.bursts.alive()).toBe(0);
  });

  it("stay within a few draws, and none of them is there when nothing is happening", () => {
    const c = new Scene();
    c.run(1);
    expect(c.fx.group.children.length).toBeLessThanOrEqual(4);
    expect(c.fx.group.children.filter((o) => o.visible)).toEqual([]);
  });
});

describe("a win", () => {
  const over = (winner: number, calm = false): Scene => {
    const c = new Scene(calm);
    c.s.phase = MatchPhase.Over;
    c.s.winner = winner;
    c.run(3);
    return c;
  };

  it("is showered with paper when it is the person's own, and not when it is the other side's or nobody's", () => {
    expect(over(0).fx.confetti.on).toBe(true);
    expect(over(1).fx.confetti.on).toBe(false);
    expect(over(-1).fx.confetti.on).toBe(false);
    expect(over(0, true).fx.confetti.on).toBe(false);
  });

  it("is showered from the start again after the replay of its last basket", () => {
    const c = over(0);
    c.run(200);
    const late = c.fx.confetti.time;
    // The replay shows a moment of the match in play.
    c.fx.clear();
    c.s.phase = MatchPhase.Live;
    c.run(5);
    expect(c.fx.confetti.on).toBe(false);
    c.fx.clear();
    c.s.phase = MatchPhase.Over;
    c.run(2);
    expect(c.fx.confetti.on).toBe(true);
    expect(c.fx.confetti.time).toBeLessThan(late / 10);
  });

  it("comes down round whoever won it", () => {
    const c = new Scene();
    c.s.phase = MatchPhase.Over;
    c.s.winner = 0;
    c.s.control[0] = 3;
    const p = c.s.players[3];
    if (!p) throw new Error("nobody");
    p.x = 4;
    p.z = -6;
    c.run(2);
    expect(c.fx.confetti.from.x).toBe(4);
    expect(c.fx.confetti.from.z).toBe(-6);
  });
});
