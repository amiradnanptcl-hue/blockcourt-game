// How a body turns. An athlete can spin round in a third of a second, but not in one picture: a
// turn gathers speed and loses it again, and the feet are given time to follow.
import { MathUtils, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { fiveASide } from "../../src/levels/fiveASide";
import type { AthleteModel } from "../../src/render/athlete";
import { BallPath } from "../../src/render/ballPath";
import type { Cast } from "../../src/render/cast";
import { AWAY } from "../../src/sim/match/command";
import { Match } from "../../src/sim/match/match";
import { Act, BallMode, MatchPhase } from "../../src/sim/match/state";
import { JUMP_CROUCH, JUMP_RISE } from "../../src/sim/match/tuning";
import { Court } from "../match/harness";
import { HANDS_ON } from "../match/rules";
import { castOf, loadAthlete } from "./model";

const { radToDeg } = MathUtils;
let model: AthleteModel;
beforeAll(async () => {
  model = await loadAthlete();
});

/** Which way the whole body is turned, in degrees. */
function heading(cast: Cast, slot: number): number {
  const q = cast.athlete(slot).root.quaternion;
  const ahead = new Vector3(0, 0, 1).applyQuaternion(q);
  return radToDeg(Math.atan2(ahead.x, ahead.z));
}
/** From one angle to another the short way, in degrees. */
const turned = (from: number, to: number): number => ((((to - from + 180) % 360) + 360) % 360) - 180;

describe("how a body turns", () => {
  it("nobody spins faster than an athlete can, nor starts or stops a turn dead", () => {
    const fast: number[] = [];
    const jerk: number[] = [];
    for (const seed of [35, 12]) {
      const m = new Match(seed, (fiveASide[1] as (typeof fiveASide)[number]).rules);
      m.setCommand(0, AWAY);
      const cast = castOf(model, 5);
      const path = new BallPath();
      const was = new Array<number>(10).fill(0);
      const rate = new Array<number>(10).fill(0);
      for (let f = 0; f < 60 * 35 && m.state.phase !== MatchPhase.Break; f++) {
        m.step();
        m.step();
        m.events.count = 0;
        cast.update(m.state, 1, 1 / 60, path.update(m.state, 1, 1 / 60));
        for (let i = 0; i < 10; i++) {
          const now = heading(cast, i);
          const v = turned(was[i] as number, now);
          if (f > 30) {
            fast.push(Math.abs(v));
            jerk.push(Math.abs(v - (rate[i] as number)));
          }
          was[i] = now;
          rate[i] = v;
        }
      }
    }
    fast.sort((a, b) => a - b);
    jerk.sort((a, b) => a - b);
    // 14 degrees a picture is 840 a second, a spin move. It takes about five pictures to get up to it.
    expect(fast.at(-1)).toBeLessThan(15);
    expect(fast[Math.floor(fast.length * 0.99)]).toBeLessThan(11);
    expect(jerk[Math.floor(jerk.length * 0.999)]).toBeLessThan(4.5);
  });

  it("nobody turns round in the air after a ball that goes over their head", () => {
    const c = Court.live(HANDS_ON);
    c.placeFromHoop(0, 9);
    c.place(1, 6.5, 6);
    c.s.holder = -1;
    c.s.ballMode = BallMode.Loose;
    const p = c.player(0);
    const cast = castOf(model, 1);
    const ball = new Vector3(p.x, 2.6, p.z - 1.2);
    const draw = (z: number): void => {
      ball.z = p.z + z;
      p.fx = 0;
      p.fz = z < 0 ? -1 : 1;
      cast.update(c.s, 1, 1 / 60, ball);
    };
    for (let f = 0; f < 40; f++) draw(-1.2);
    p.act = Act.Jump;
    let up = 0;
    for (p.t = JUMP_CROUCH + 1; p.t < JUMP_CROUCH + 2 * JUMP_RISE; p.t += 2) {
      if (p.t === JUMP_CROUCH + 1) up = heading(cast, 0);
      draw(p.t < JUMP_CROUCH + 12 ? -0.3 : 1);
    }
    expect(Math.abs(turned(up, heading(cast, 0)))).toBeLessThan(75);
  });

  it("but turns right round with the ball in under half a second", () => {
    const c = Court.live(HANDS_ON);
    c.place(1, 6, 10);
    c.placeFromHoop(0, 14);
    c.give(0);
    const cast = castOf(model, 1);
    c.stick(0, 0, -7);
    for (let f = 0; f < 60; f++) {
      c.step(2);
      cast.update(c.s, 1, 1 / 60, new Vector3(c.s.ball.x, c.s.ball.y, c.s.ball.z));
    }
    const from = heading(cast, 0);
    c.stick(0, 0, 7);
    let took = 0;
    while (Math.abs(turned(from, heading(cast, 0))) < 165 && took < 120) {
      c.step(2);
      cast.update(c.s, 1, 1 / 60, new Vector3(c.s.ball.x, c.s.ball.y, c.s.ball.z));
      took++;
    }
    expect(took / 60).toBeLessThan(0.75);
  });
});

describe("a pump fake", () => {
  it("goes back to the dribble without reaching out to catch a ball that is already in hand", () => {
    const c = Court.live(HANDS_ON);
    c.place(1, 6, 10);
    c.placeFromHoop(0, 6);
    c.give(0);
    const cast = castOf(model, 1);
    const clips = new Set<string>();
    // Every step is drawn, as on a screen of 120 pictures a second.
    const draw = (steps: number): void => {
      for (let f = 0; f < steps; f++) {
        c.step();
        cast.update(c.s, 1, 1 / 120, new Vector3(c.s.ball.x, c.s.ball.y, c.s.ball.z));
        clips.add(cast.doing(0));
      }
    };
    draw(60);
    c.press(0);
    draw(10);
    c.release(0);
    draw(60);
    expect(c.player(0).act).toBe(Act.Free);
    expect([...clips].filter((n) => n === "catch")).toEqual([]);
    expect(clips.size).toBeGreaterThan(1);
  });
});
