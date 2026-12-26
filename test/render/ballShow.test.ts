// The page where a ball is picked shows it over the middle of the court. This is where it hangs, how it
// goes off and comes back so that its trail is seen, and who stands behind it. What it looks like is
// another matter, and was looked at.
import { describe, expect, it } from "vitest";
import { BallShow, HANGS, SEEN_FROM } from "../../src/render/ballShow";
import { SIM_HZ } from "../../src/sim/constants";
import { EventType } from "../../src/sim/events";
import { BallMode, MatchPhase } from "../../src/sim/match/state";
import { Grade } from "../../src/sim/shot";

const shown = (still = false, size = 5): BallShow => {
  const show = new BallShow(size);
  show.bring(["cobras", "frost"], still);
  return show;
};
/** Where something is for whoever looks at it: metres to the right of the ball, and behind it. */
const seen = ({ x, z }: { x: number; z: number }): { out: number; back: number } => ({
  out: x * Math.cos(SEEN_FROM) - z * Math.sin(SEEN_FROM),
  back: -(x * Math.sin(SEEN_FROM) + z * Math.cos(SEEN_FROM)),
});
const turning = ({ state: { ball } }: BallShow): number => Math.hypot(ball.wx, ball.wy, ball.wz);

describe("the ball that is looked at", () => {
  it("hangs over the middle of the court and turns slowly, and nothing happens", () => {
    for (const size of [1, 3, 5]) {
      const show = shown(false, size);
      for (let i = 0; i < 6 * SIM_HZ; i++) {
        show.step();
        const { ball, phase, ballMode } = show.state;
        expect([ball.x, ball.z]).toEqual([0, 0]);
        expect(Math.abs(ball.y - HANGS)).toBeLessThan(0.03);
        expect(turning(show)).toBeGreaterThan(0.4);
        expect(turning(show)).toBeLessThan(1.2);
        expect(phase).toBe(MatchPhase.Dead);
        expect(ballMode).not.toBe(BallMode.Held);
      }
      expect(show.events.count).toBe(0);
    }
  });

  it("has the rest of the person's team behind it, to either side, and nobody else in the picture", () => {
    const { players } = shown().state;
    const behind = players.filter((p) => seen(p).back > 0);
    expect(behind).toHaveLength(4);
    for (const p of behind) {
      expect(p.team).toBe(0);
      expect(seen(p).back).toBeGreaterThan(3.4);
      // They face it.
      expect(p.fx * Math.sin(SEEN_FROM) + p.fz * Math.cos(SEEN_FROM)).toBeGreaterThan(0.9);
    }
    expect(behind.filter((p) => seen(p).out < 0)).toHaveLength(2);
    for (const p of players) if (!behind.includes(p)) expect(seen(p).back).toBeLessThan(-6);
  });

  it("spins round as another is shown in its place, and slows down again", () => {
    const show = shown();
    show.turn();
    show.step();
    expect(turning(show)).toBeGreaterThan(6);
    let was = turning(show);
    for (let i = 0; i < 1.6 * SIM_HZ; i++) {
      show.step();
      expect(turning(show)).toBeLessThanOrEqual(was + 1e-9);
      was = turning(show);
    }
    expect(was).toBeLessThan(1.2);
  });
});

describe("a ball that is put on", () => {
  /** Sends it off and runs it until it is back, with where it was at each step. */
  const flight = (show: BallShow): { out: number; y: number; back: number }[] => {
    show.send();
    const way: { out: number; y: number; back: number }[] = [];
    for (let i = 0; i < 2 * SIM_HZ && (i === 0 || show.out); i++) {
      show.step();
      const { ball } = show.state;
      way.push({ ...seen(ball), y: ball.y });
    }
    return way;
  };

  it("goes off behind where it was, round, and back to the middle in little more than a second", () => {
    const show = shown();
    const way = flight(show);
    expect(show.out).toBe(false);
    expect(way.length).toBeLessThan(1.5 * SIM_HZ);
    expect(way.length).toBeGreaterThan(0.8 * SIM_HZ);
    const { ball } = show.state;
    expect([ball.x, ball.z]).toEqual([0, 0]);
    expect(Math.max(...way.map((p) => p.back))).toBeGreaterThan(1.4);
    // Not into the camera, not into the men behind it, and not down to the floor.
    expect(Math.min(...way.map((p) => p.back))).toBeGreaterThan(-0.05);
    expect(Math.max(...way.map((p) => p.back))).toBeLessThan(3);
    expect(Math.min(...way.map((p) => p.y))).toBeGreaterThan(1);
    expect(Math.max(...way.map((p) => p.y))).toBeLessThan(2.2);
    // On both sides of where it hangs.
    expect(Math.min(...way.map((p) => p.out))).toBeLessThan(-0.35);
    expect(Math.max(...way.map((p) => p.out))).toBeGreaterThan(0.35);
  });

  it("sets off and arrives without a jump", () => {
    const show = shown();
    for (let i = 0; i < 77; i++) show.step();
    let { x, y, z } = show.state.ball;
    let vx = 0;
    let vy = 0;
    let vz = 0;
    show.send();
    for (let i = 0; i < 2 * SIM_HZ; i++) {
      show.step();
      const { ball } = show.state;
      expect([ball.px, ball.py, ball.pz]).toEqual([x, y, z]);
      const ux = (ball.x - x) * SIM_HZ;
      const uy = (ball.y - y) * SIM_HZ;
      const uz = (ball.z - z) * SIM_HZ;
      expect(Math.hypot(ux, uy, uz)).toBeLessThan(14);
      expect(Math.hypot(ux - vx, uy - vy, uz - vz)).toBeLessThan(1);
      ({ x, y, z } = ball);
      [vx, vy, vz] = [ux, uy, uz];
    }
    expect(Math.hypot(vx, vy, vz)).toBeLessThan(0.05);
  });

  it("leaves the trail of a perfect shot by somebody of the person's own side, until it is back", () => {
    const show = shown();
    show.send();
    show.step();
    const first = show.events.items[0];
    expect(show.events.count).toBe(1);
    expect(first).toMatchObject({ type: EventType.Release, strength: Grade.Perfect });
    expect(show.state.players[first?.by ?? -1]?.team).toBe(0);
    // Embers come off a shot only.
    expect(show.state.ballMode).toBe(BallMode.Shot);
    show.events.count = 0;
    while (show.out) show.step();
    expect(show.events.count).toBe(1);
    expect(show.events.items[0]).toMatchObject({ type: EventType.Catch });
    expect(show.state.ballMode).not.toBe(BallMode.Shot);
  });

  it("is not sent off a second time while it is out", () => {
    const show = shown();
    show.send();
    for (let i = 0; i < 40; i++) show.step();
    const { x } = show.state.ball;
    show.send();
    show.step();
    expect(Math.abs(show.state.ball.x - x)).toBeLessThan(0.1);
    while (show.out) show.step();
    expect(show.events.count).toBe(2);
  });

  it("stays where it is for somebody who has asked for less motion", () => {
    const show = shown(true);
    show.send();
    show.turn();
    for (let i = 0; i < SIM_HZ; i++) {
      show.step();
      const { ball } = show.state;
      expect([ball.x, ball.y, ball.z]).toEqual([0, HANGS, 0]);
      expect(turning(show)).toBeLessThan(1.2);
    }
    expect(show.events.count).toBe(0);
  });

  it("is back in its place when the page is opened again", () => {
    const show = shown();
    show.send();
    for (let i = 0; i < 50; i++) show.step();
    show.bring(["rhinos", "frost"]);
    expect(show.out).toBe(false);
    expect(show.events.count).toBe(0);
    show.step();
    expect(show.state.ball.z).toBe(0);
  });
});
