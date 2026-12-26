// What a wrong guess about the other person looks like once it is put right: nobody jumps.
import { describe, expect, it } from "vitest";
import { Glide } from "../../src/net/glide";
import { hashState } from "../../src/sim/hash";
import { NEUTRAL, packCommand } from "../../src/sim/match/command";
import { Match } from "../../src/sim/match/match";
import { formatRules } from "../../src/sim/match/online";
import { BallMode, type MatchState } from "../../src/sim/match/state";
import { Table, type Thumbs } from "./table";

const RULES = formatRules("five")!;
const FRAME = 1 / 60;

/** The same step of one match twice over: as it was guessed, and as it turns out to be. A test moves somebody in the first. */
function twice(): { was: MatchState; now: MatchState; glide: Glide } {
  const m = new Match(5, RULES);
  while (m.state.tick < 400) m.step();
  return { was: m.snapshot(), now: m.snapshot(), glide: new Glide(m.snapshot(), 1) };
}

describe("somebody who was drawn in the wrong place", () => {
  it("is still drawn there at first, and is where they should be half a second later", () => {
    const { was, now, glide } = twice();
    const [old, real] = [was.players[7]!, now.players[7]!];
    old.x += 0.4;
    old.z -= 0.3;
    old.px += 0.4;
    old.pz -= 0.3;
    glide.before(was);
    glide.after(now);
    glide.fade(0);
    const first = glide.picture(now).players[7]!;
    expect(first.x).toBeCloseTo(old.x, 6);
    expect(first.z).toBeCloseTo(old.z, 6);
    // Between steps as well.
    expect(first.px).toBeCloseTo(old.px, 6);
    expect(first.pz).toBeCloseTo(old.pz, 6);
    let left = 0.5;
    for (let k = 0; k < 30; k++) {
      glide.fade(FRAME);
      const p = glide.picture(now).players[7]!;
      const off = Math.hypot(p.x - real.x, p.z - real.z);
      if (left > 0) expect(off).toBeLessThan(left);
      // No more than a tenth of the way in one frame: that is a slide, and not a jump.
      expect(left - off).toBeLessThan(0.05);
      left = off;
    }
    expect(left).toBeLessThan(0.03);
  });

  it("leaves everybody else and the match itself alone", () => {
    const { was, now, glide } = twice();
    const hash = hashState(now);
    was.players[7]!.x += 0.4;
    glide.before(was);
    glide.after(now);
    glide.fade(FRAME);
    const drawn = glide.picture(now);
    expect(drawn).not.toBe(now);
    expect(drawn.players[2]).toEqual(now.players[2]);
    expect(drawn.clock).toBe(now.clock);
    expect(hashState(now)).toBe(hash);
  });

  it("costs nothing once they are there: the match itself is drawn", () => {
    const { was, now, glide } = twice();
    expect(glide.picture(now)).toBe(now);
    was.players[7]!.x += 0.4;
    glide.before(was);
    glide.after(now);
    for (let k = 0; k < 60; k++) glide.fade(FRAME);
    expect(glide.picture(now)).toBe(now);
  });

  it("adds a new mistake to what is left of the last", () => {
    const { was, now, glide } = twice();
    was.players[7]!.x += 0.4;
    glide.before(was);
    glide.after(now);
    glide.fade(0.05);
    const left = glide.picture(now).players[7]!.x - now.players[7]!.x;
    was.players[7]!.x = now.players[7]!.x - 0.1;
    glide.before(was);
    glide.after(now);
    glide.fade(0);
    expect(glide.picture(now).players[7]!.x - now.players[7]!.x).toBeCloseTo(left - 0.1, 6);
  });

  it("is simply put there when it is a long way: the two are not the same moment of a match", () => {
    const { was, now, glide } = twice();
    was.players[7]!.x += 3;
    glide.before(was);
    glide.after(now);
    glide.fade(0);
    expect(glide.picture(now).players[7]!.x).toBe(now.players[7]!.x);
  });
});

describe("the other person's player, of whom the last that is certain is a while ago", () => {
  /** A match, and the same `steps` before it, when that player was 2 m to one side. Drawn for two seconds as they stand. */
  function drawn(steps: number, seconds = 2): { from: number; rest: MatchState; now: MatchState; glide: Glide; sure: MatchState } {
    const { now, was: sure, glide } = twice();
    const who = now.control[1]!;
    sure.tick = now.tick - steps;
    sure.players[who]!.x = now.players[who]!.x - 2;
    sure.players[who]!.px = now.players[who]!.px - 2;
    let rest = now;
    for (let k = 0; k < seconds * 60; k++) {
      glide.fade(FRAME);
      rest = glide.picture(now, sure);
    }
    return { from: now.players[who]!.x - rest.players[who]!.x, rest, now, glide, sure };
  }

  it("is drawn some way back towards where they surely were, the more the longer ago that is", () => {
    // On a short line there is little to guess, and they are where the match has them.
    expect(drawn(8).from).toBe(0);
    const [near, far, further] = [drawn(16).from, drawn(24).from, drawn(32).from];
    expect(near).toBeGreaterThan(0);
    expect(far).toBeGreaterThan(near);
    expect(further).toBeGreaterThan(far);
    // Never so far that they are not where they seem to be.
    expect(drawn(60).from).toBeLessThanOrEqual(0.5);
    expect(further).toBeGreaterThan(0.35);
  });

  it("goes back there bit by bit, and between two steps of the match as well", () => {
    const { from, now, glide, sure } = drawn(32, FRAME);
    expect(from).toBeGreaterThan(0);
    expect(from).toBeLessThan(0.15);
    const next = glide.picture(now, sure).players[now.control[1]!]!;
    const is = now.players[now.control[1]!]!;
    expect(is.px - next.px).toBeCloseTo(is.x - next.x, 6);
  });

  it("is the only one who is: this phone's own is where its person has put them", () => {
    const { rest, now, sure } = drawn(32);
    const other = now.control[1]!;
    for (const [i, p] of now.players.entries()) if (i !== other) expect(rest.players[i]).toEqual(p);
    expect(rest.ball.x).toBe(now.ball.x);
    expect(sure.tick).toBeLessThan(now.tick);
  });

  it("takes the ball along that they have in hand", () => {
    const { now, was: sure, glide } = twice();
    const who = now.control[1]!;
    now.holder = who;
    now.ballMode = BallMode.Held;
    sure.tick = now.tick - 32;
    sure.players[who]!.x -= 2;
    for (let k = 0; k < 60; k++) glide.fade(FRAME), glide.picture(now, sure);
    const rest = glide.picture(now, sure);
    expect(now.players[who]!.x - rest.players[who]!.x).toBeGreaterThan(0.3);
    expect(now.ball.x - rest.ball.x).toBeCloseTo(now.players[who]!.x - rest.players[who]!.x, 6);
  });

  it("is let go again bit by bit when their person takes over somebody else", () => {
    const { from, now, glide, sure } = drawn(32);
    const who = now.control[1]!;
    now.control[1] = who === 9 ? 8 : who + 1;
    glide.fade(FRAME);
    const left = now.players[who]!.x - glide.picture(now, sure).players[who]!.x;
    expect(left).toBeGreaterThan(0.7 * from);
    expect(left).toBeLessThan(from);
    for (let k = 0; k < 60; k++) glide.fade(FRAME), glide.picture(now, sure);
    expect(now.players[who]!.x - glide.picture(now, sure).players[who]!.x).toBeCloseTo(0, 2);
  });
});

describe("the ball", () => {
  it("goes with the hand that has it", () => {
    const { was, now, glide } = twice();
    expect(now.ballMode).toBe(BallMode.Held);
    for (const at of [was.players[was.holder]!, was.ball]) {
      at.x += 0.3;
      at.px += 0.3;
    }
    glide.before(was);
    glide.after(now);
    glide.fade(0.04);
    const drawn = glide.picture(now);
    const off = drawn.players[now.holder]!.x - now.players[now.holder]!.x;
    expect(off).toBeGreaterThan(0.05);
    expect(drawn.ball.x - now.ball.x).toBeCloseTo(off, 6);
    expect(drawn.ball.px - now.ball.px).toBeCloseTo(off, 6);
  });

  it("catches up with a pass that was heard of late", () => {
    const { was, now, glide } = twice();
    now.ballMode = BallMode.Pass;
    now.holder = -1;
    now.ball.x = was.ball.x + 1.4;
    now.ball.y = was.ball.y + 0.6;
    now.ball.px = now.ball.x - 0.08;
    now.ball.py = now.ball.y;
    glide.before(was);
    glide.after(now);
    glide.fade(0);
    const first = { ...glide.picture(now).ball };
    expect(first.x).toBeCloseTo(was.ball.x, 6);
    expect(first.y).toBeCloseTo(was.ball.y, 6);
    // Sooner than a player would be: whoever is to catch it is waiting.
    for (let k = 0; k < 20; k++) glide.fade(FRAME);
    expect(now.ball.x - glide.picture(now).ball.x).toBeLessThan(0.06);
  });
});

describe("a match on a long line", () => {
  /** Runs one way and then another, as a person with the ball does. */
  const zigzag: Thumbs = (tick) => (tick < 330 ? NEUTRAL : packCommand(Math.floor(tick / 45) % 2 === 0 ? 7 : -7, Math.floor(tick / 70) % 2 === 0 ? 7 : -7, false, 0, 0));

  it("shows the other person running, and not in two places", () => {
    const t = new Table(5, RULES, [() => NEUTRAL, zigzag]);
    for (const line of t.lines) line.up = line.down = 110;
    let raw = 0;
    let drawn = 0;
    const last = { rawX: NaN, rawZ: NaN, x: NaN, z: NaN, at: 0 };
    t.run(16_000, () => {
      const game = t.games[0]!;
      const at = game.session.state.tick + game.alpha;
      if (at === last.at || t.now < 6000) return;
      last.at = at;
      const who = game.session.state.control[1]!;
      const spot = (s: MatchState): [number, number] => {
        const p = s.players[who]!;
        return [p.px + (p.x - p.px) * game.alpha, p.pz + (p.z - p.pz) * game.alpha];
      };
      const [rx, rz] = spot(game.session.state);
      const [x, z] = spot(game.picture);
      if (Number.isFinite(last.x)) {
        raw = Math.max(raw, Math.hypot(rx - last.rawX, rz - last.rawZ));
        drawn = Math.max(drawn, Math.hypot(x - last.x, z - last.z));
      }
      Object.assign(last, { rawX: rx, rawZ: rz, x, z });
    });
    // As the match has it, and as it is drawn, in metres from one frame to the next. Nobody runs further than 0.12.
    expect(raw).toBeGreaterThan(0.4);
    expect(drawn).toBeLessThan(0.13);
  });
});
