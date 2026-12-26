// The drill acted out by the match's athlete: is what the cast is told the truth about the drill?
import { describe, expect, it } from "vitest";
import { level1 } from "../../src/levels/level1";
import { DrillStory } from "../../src/render/drillStory";
import { BALL_RADIUS } from "../../src/sim/constants";
import { EventType } from "../../src/sim/events";
import { Kind, timing } from "../../src/sim/finish";
import { Game } from "../../src/sim/game";
import { Action } from "../../src/sim/input";
import { HOOP_Z } from "../../src/sim/match/court";
import { Act, BallMode, MatchPhase } from "../../src/sim/match/state";
import { heldBall, IDEAL_TICK } from "../../src/sim/shot";
import { Mode, Phase } from "../../src/sim/state";

const rules = level1.rules;

/** Plays the drill a step at a time, telling the story after each. `press` says whether the button is down. */
class Play {
  readonly game = new Game(3, rules);
  readonly story = new DrillStory(rules);
  private down = false;

  constructor() {
    this.story.follow(this.game.state, 1);
  }

  step(down: boolean): void {
    const s = this.game.state;
    if (down !== this.down) this.game.act(down ? Action.ShootDown : Action.ShootUp, s.tick);
    this.down = down;
    this.game.step();
    this.game.events.count = 0;
    this.story.follow(this.game.state, 1);
  }

  /** A shooter who goes up as soon as the ball is there and lets go at the top. */
  shoot(steps: number, seen: () => void): void {
    for (let i = 0; i < steps && this.game.state.phase !== Phase.Over; i++) {
      const p = this.game.state.player;
      this.step(p.mode === Mode.Ready || (p.mode === Mode.Shoot && p.t < IDEAL_TICK));
      seen();
    }
  }
}

describe("the drill, told as a match", () => {
  it("stands the shooter at the far basket of a match, facing it, with the ball in hand", () => {
    const { story } = new Play();
    const p = story.match.players[0]!;
    expect(p.x).toBe(0);
    expect(p.z).toBeCloseTo(4.35 - HOOP_Z, 6);
    expect(p.fx).toBeCloseTo(0, 6);
    expect(p.fz).toBeCloseTo(-1, 6);
    expect(story.match.ballMode).toBe(BallMode.Held);
    expect(story.match.holder).toBe(0);
    expect(story.inHand).toBe(true);
    // Nobody else is anywhere near.
    expect(story.match.players[1]!.x).toBeGreaterThan(100);
  });

  it("tells what happens as things the shooter did at the far basket of a match, on however many have gone in", () => {
    const { story, game } = new Play();
    game.state.streak = 4;
    const e = story.retell({ type: EventType.Rim, x: 0.2, y: 3.05, z: 0.1, strength: 2.5, by: -1 }, game.state);
    expect(e).toEqual({ type: EventType.Rim, x: 0.2, y: 3.05, z: 0.1 - HOOP_Z, strength: 2.5, by: 0 });
    expect(story.match.run[0]).toBe(4);
    game.state.streak = 0;
    story.follow(game.state, 1);
    expect(story.match.run[0]).toBe(0);
  });

  it("has the shooter dribble until the button goes down", () => {
    const play = new Play();
    let low = 9;
    let high = 0;
    let bounces = 0;
    for (let i = 0; i < 216; i++) {
      play.step(false);
      low = Math.min(low, play.story.ball.y);
      high = Math.max(high, play.story.ball.y);
      if (play.story.bounced) bounces++;
    }
    expect(low).toBeCloseTo(BALL_RADIUS, 2);
    expect(high).toBeGreaterThan(0.85);
    expect(high).toBeLessThan(1.2);
    expect(bounces).toBe(3);
  });

  it("carries the ball from the dribble up into the shot without a jump, to exactly where it is let go", () => {
    for (const wait of [5, 20, 38, 55, 70]) {
      const play = new Play();
      for (let i = 0; i < wait; i++) play.step(false);
      let was = { ...play.story.ball };
      for (let i = 0; i < IDEAL_TICK - 1; i++) {
        play.step(true);
        const { ball } = play.story;
        expect(Math.hypot(ball.x - was.x, ball.y - was.y, ball.z - was.z)).toBeLessThan(0.12);
        was = { ...ball };
      }
      const hands = { f: 0, y: 0 };
      heldBall(play.game.state.player.t, hands);
      expect(was.y).toBeCloseTo(hands.y, 3);
      expect(was.z).toBeCloseTo(4.35 - HOOP_Z - hands.f, 3);
      expect(was.x).toBeCloseTo(0, 3);
    }
  });

  it("jumps on the drill's own clock, and is free again once the feet are down", () => {
    const play = new Play();
    let after = 0;
    play.shoot(400, () => {
      const p = play.story.match.players[0]!;
      const { mode, t } = play.game.state.player;
      if (mode === Mode.Shoot || (mode === Mode.Follow && t < timing(Kind.Jumper).end)) {
        expect(p.act).toBe(Act.Shoot);
        expect(p.kind).toBe(Kind.Jumper);
        expect(p.t).toBe(t);
      } else expect(p.act).toBe(Act.Free);
      if (mode === Mode.Follow) {
        expect(play.story.inHand).toBe(false);
        expect(play.story.match.ballMode).toBe(BallMode.Shot);
        after++;
      }
    });
    expect(after).toBeGreaterThan(50);
  });

  it("throws the next ball to the shooter's hands", () => {
    const play = new Play();
    let was = { x: 0, y: 0, z: 0 };
    let thrown = 0;
    let caught = 0;
    let before: number = Mode.Ready;
    play.shoot(1500, () => {
      const { mode } = play.game.state.player;
      const { ball } = play.story;
      const moved = Math.hypot(ball.x - was.x, ball.y - was.y, ball.z - was.z);
      if (mode === Mode.Wait && before === Mode.Wait && play.story.inHand) {
        expect(play.story.match.ballMode).toBe(BallMode.Pass);
        expect(moved).toBeLessThan(0.25);
        thrown++;
      }
      if (before === Mode.Wait && mode !== Mode.Wait) {
        expect(moved).toBeLessThan(0.3);
        caught++;
      }
      before = mode;
      was = { ...ball };
    });
    expect(thrown).toBeGreaterThan(10);
    expect(caught).toBeGreaterThan(2);
  });

  it("cuts to each new spot, and never shows the shooter on the way there", () => {
    const play = new Play();
    let cuts = 0;
    let spot = 0;
    play.shoot(9000, () => {
      const p = play.story.match.players[0]!;
      const at = rules.spots[play.game.state.player.spot]!;
      expect(p.x).toBe(at.x);
      expect(p.z).toBeCloseTo(at.z - HOOP_Z, 6);
      expect(play.story.cut).toBe(play.game.state.player.spot !== spot);
      if (play.story.cut) cuts++;
      spot = play.game.state.player.spot;
    });
    expect(cuts).toBe(rules.spots.length - 1);
    expect(play.story.match.phase).toBe(MatchPhase.Over);
    expect(play.story.match.winner).toBe(play.game.state.score >= rules.target ? 0 : 1);
  });

  it("starts afresh with a new run", () => {
    const play = new Play();
    play.shoot(3000, () => {});
    const next = new Game(4, rules);
    play.story.follow(next.state, 1);
    expect(play.story.cut).toBe(true);
    expect(play.story.match.phase).toBe(MatchPhase.Live);
    expect(play.story.inHand).toBe(true);
    expect(play.story.match.players[0]!.z).toBeCloseTo(4.35 - HOOP_Z, 6);
  });
});
