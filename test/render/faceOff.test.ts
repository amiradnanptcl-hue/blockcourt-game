// The page where the teams are chosen shows them: two captains at the middle of the court, each with
// his own team behind him. This is who stands where, what the ball does, and what of it a page leaves
// room for. What it looks like is another matter, and was looked at.
import { describe, expect, it } from "vitest";
import type { Clubs } from "../../src/levels/matchUp";
import { TEAMS } from "../../src/levels/teams";
import { FaceOff, settingFor } from "../../src/render/faceOff";
import { captains, squads } from "../../src/render/people";
import { BALL_RADIUS } from "../../src/sim/constants";
import { EventType } from "../../src/sim/events";
import { BallMode, MatchPhase } from "../../src/sim/match/state";
import { TEAM_IDS } from "../../src/sim/match/teams";
import { DRIBBLE_TICKS } from "../../src/sim/match/tuning";
import type { Clear } from "../../src/ui/clear";

const pairs: Clubs[] = TEAM_IDS.flatMap((a) => TEAM_IDS.filter((b) => b !== a).map((b): Clubs => [a, b]));
const PHONE = 390 / 844;
/** What the page leaves clear on a phone, on a short one, and on a wide screen, where it is a column down the middle. */
const TALL: Clear = { left: 0, top: 0.09, right: 1, bottom: 0.55 };
const SHORT: Clear = { left: 0, top: 0.1, right: 1, bottom: 0.4 };
const WIDE: Clear = { left: 0, top: 0, right: 0.32, bottom: 1 };
const out = { half: 0, tall: 0, at: 0, all: false };

describe("the captains", () => {
  it("are found wherever they play, for every match there is", () => {
    for (const clubs of pairs) {
      for (const size of [1, 3, 5]) {
        const sides = squads(clubs, size);
        captains(clubs, size).forEach((slot, side) => {
          expect(Math.floor(slot / size)).toBe(side);
          const man = sides[side as 0 | 1][slot % size];
          expect(man).toBeDefined();
          // Three a side has no room for a captain who plays under the basket: somebody else stands in for him.
          const place = TEAMS[clubs[side as 0 | 1]].five.indexOf(TEAMS[clubs[side as 0 | 1]].captain);
          if (size === 1 || place < size) expect(man?.head).toBe(TEAMS[clubs[side as 0 | 1]].captain);
        });
      }
    }
  });
});

describe("the two teams face to face", () => {
  const settled = (clubs: Clubs = ["dragons", "rhinos"], size = 5): FaceOff => {
    const f = new FaceOff(size);
    f.bring(clubs);
    f.stand(0.5);
    return f;
  };

  it("puts the captains at the middle, half the way apart on either side, a little turned to each other, the person's own in front", () => {
    for (const clubs of pairs.slice(0, 20)) {
      const f = settled(clubs);
      const [mine, theirs] = captains(clubs, 5);
      const a = f.state.players[mine];
      const b = f.state.players[theirs];
      expect(a?.x).toBe(-0.5);
      expect(b).toMatchObject({ x: 0.5, z: 0 });
      // He bends down to the ball, and is not to look the smaller of the two for it.
      expect(a?.z).toBeGreaterThan(0.2);
      expect(a?.z).toBeLessThan(0.5);
      // Towards the camera, which is at the +z end, and in towards the middle.
      expect(a?.fz).toBeGreaterThan(0.8);
      expect(b?.fz).toBeGreaterThan(0.8);
      expect(a?.fx).toBeGreaterThan(0.1);
      expect(b?.fx).toBeLessThan(-0.1);
      expect(Math.hypot(a?.fx ?? 0, a?.fz ?? 0)).toBeCloseTo(1, 6);
    }
  });

  it("puts the others well behind them, each team on its own side, and nobody inside anybody else", () => {
    for (const size of [3, 5]) {
      const clubs: Clubs = ["cobras", "frost"];
      const f = settled(clubs, size);
      const who = captains(clubs, size);
      f.state.players.forEach((p, i) => {
        if (who.includes(i)) return;
        expect(p.z).toBeLessThan(-3);
        expect(Math.sign(p.x)).toBe(i < size ? -1 : 1);
        f.state.players.forEach((q, k) => k !== i && expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(0.5));
      });
      // Two of them are to be seen between the captains.
      const between = f.state.players.filter((p) => p.z < -3 && Math.abs(p.x) < 0.45);
      expect(between).toHaveLength(2);
    }
  });

  it("has nobody but the two captains where it is one against one", () => {
    const f = settled(["cobras", "frost"], 1);
    expect(f.state.players).toHaveLength(2);
    expect(f.state.players[0]?.x).toBe(-0.5);
  });

  it("is not a match: nobody moves, no clock runs, and nothing is scored", () => {
    const f = settled();
    const before = f.state.players.map((p) => [p.x, p.z]);
    const { clock, shotClock } = f.state;
    for (let i = 0; i < 2000; i++) f.step();
    expect(f.state.players.map((p) => [p.x, p.z])).toEqual(before);
    expect(f.state).toMatchObject({ phase: MatchPhase.Dead, clock, shotClock, score: [0, 0] });
    for (const p of f.state.players) expect([p.x, p.z]).toEqual([p.px, p.pz]);
  });

  it("has the person's captain bounce the ball between the two of them", () => {
    const clubs: Clubs = ["voltage", "ninjas"];
    const f = settled(clubs);
    const [mine] = captains(clubs, 5);
    let low = 9;
    let high = 0;
    let bounces = 0;
    for (let i = 0; i < 4 * DRIBBLE_TICKS; i++) {
      f.step();
      const { ball, holder, ballMode } = f.state;
      expect([holder, ballMode]).toEqual([mine, BallMode.Held]);
      low = Math.min(low, ball.y);
      high = Math.max(high, ball.y);
      // On the inside of him, short of the other captain.
      expect(ball.x).toBeGreaterThan(-0.4);
      expect(ball.x).toBeLessThan(0.25);
      // It is drawn between where it was and where it is, so the one has to follow on the other.
      expect(Math.abs(ball.y - ball.py)).toBeLessThan(0.08);
      for (let k = 0; k < f.events.count; k++) if (f.events.items[k]?.type === EventType.Dribble) bounces++;
      f.events.count = 0;
    }
    expect(low).toBeLessThan(BALL_RADIUS + 0.02);
    expect(high).toBeGreaterThan(0.8);
    // Each is told of, to be heard.
    expect(bounces).toBe(4);
  });

  it("has a captain who has just been chosen show what he can do, and get the ball back to the same hand", () => {
    const f = settled();
    for (let i = 0; i < 30; i++) f.step();
    const clubs: Clubs = ["flamingos", "rhinos"];
    f.bring(clubs);
    f.greet(0);
    const p = f.state.players[captains(clubs, 5)[0]];
    if (!p) throw new Error("nobody");
    expect(f.state.holder).toBe(captains(clubs, 5)[0]);
    const inside = p.side;
    let crossed = 0;
    let was = inside;
    for (let i = 0; i < 400; i++) {
      f.step();
      if (p.side !== was) crossed++;
      was = p.side;
      expect(Math.abs(f.state.ball.x - p.x)).toBeLessThan(0.8);
    }
    // Over to the other hand and back again.
    expect(crossed).toBe(2);
    expect(p).toMatchObject({ side: inside, cross: 0 });
  });

  it("and the other side's captain is glad to be, with his team clapping", () => {
    const clubs: Clubs = ["dragons", "frost"];
    const f = settled(clubs);
    f.greet(1);
    const [, theirs] = captains(clubs, 5);
    expect(f.state.last).toMatchObject({ by: theirs, team: 1, tick: f.state.tick });
    // The ball stays where it was.
    expect(f.state.holder).toBe(captains(clubs, 5)[0]);
  });

  it("leaves the ball where it is when it is the other side that changes", () => {
    const f = settled(["dragons", "riptide"]);
    f.greet(0);
    for (let i = 0; i < 50; i++) f.step();
    const { bounce, holder } = f.state;
    const { x, y } = f.state.ball;
    const cross = f.state.players[holder]?.cross;
    expect(cross).toBeGreaterThan(0);
    f.bring(["dragons", "cobras"]);
    f.greet(1);
    expect(f.state.ball).toMatchObject({ x, y });
    expect([f.state.bounce, f.state.holder, f.state.players[holder]?.cross]).toEqual([bounce, holder, cross]);
  });

  it("puts everybody in their places again when a captain plays somewhere else", () => {
    const f = settled(["dragons", "riptide"]);
    f.bring(["flamingos", "riptide"]);
    f.stand(0.5);
    const [mine, theirs] = captains(["flamingos", "riptide"], 5);
    expect(f.captains).toEqual([mine, theirs]);
    expect(f.state.players[mine]?.x).toBe(-0.5);
    expect(f.state.players[theirs]).toMatchObject({ x: 0.5, z: 0 });
    // Nobody else is left standing up there with them.
    expect(f.state.players.filter((p) => p.z > -1)).toHaveLength(2);
    expect(f.state.holder).toBe(mine);
  });
});

describe("what of them there is room for", () => {
  /** How many metres from side to side the clear part shows. */
  const across = (c: Clear, aspect: number, tall: number): number => (tall / (c.bottom - c.top)) * (c.right - c.left) * aspect;

  it("shows both captains whole from side to side on a phone, as near as it can", () => {
    settingFor(TALL, PHONE, out);
    expect(out.all).toBe(false);
    expect(out.half).toBe(0.5);
    // From one outside arm to the other, and no more than a little air.
    expect(across(TALL, PHONE, out.tall)).toBeGreaterThan(1.85);
    expect(across(TALL, PHONE, out.tall)).toBeLessThan(2.1);
    // The top of the tallest head is under the title and not behind it.
    expect(out.at + out.tall / 2).toBeGreaterThan(2.12);
  });

  it("goes for the heads and the names on the shirts where the page leaves less", () => {
    settingFor(SHORT, 360 / 640, out);
    expect(out.at + out.tall / 2).toBeGreaterThan(2.12);
    expect(out.at + out.tall / 2).toBeLessThan(2.3);
    // Down to the numbers at least.
    expect(out.at - out.tall / 2).toBeLessThan(1.25);
    expect(across(SHORT, 360 / 640, out.tall)).toBeGreaterThan(1.75);
  });

  it("puts one captain on either side of the page on a wide screen", () => {
    const aspect = 1280 / 720;
    settingFor(WIDE, aspect, out);
    expect(out.all).toBe(true);
    // The picture is `tall` metres from top to bottom, and the page is the middle of it.
    const wide = out.tall * aspect;
    const page = (0.5 - WIDE.right) * wide;
    expect(out.half - 0.42).toBeGreaterThan(page);
    expect(out.half + 0.42).toBeLessThan(wide / 2 + 0.1);
  });

  it("makes nothing new: it writes where it is told to", () => {
    expect(settingFor(TALL, PHONE, out)).toBe(out);
  });
});
