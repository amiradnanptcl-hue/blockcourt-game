import { beforeEach, describe, expect, it } from "vitest";
import { type Moment, moment } from "../../src/render/moment";
import { Kind, timing } from "../../src/sim/finish";
import { Match } from "../../src/sim/match/match";
import { Act, BallMode, MatchPhase, type MatchState } from "../../src/sim/match/state";
import { LOB_IDEAL, Trick } from "../../src/sim/match/tricks";
import { FIVE } from "../match/rules";

let s: MatchState;
const out: Moment = { on: false, at: 0, ideal: 1, auto: 1 };
const at = (i: number, alpha = 1): Moment => moment(s, i, alpha, out);

beforeEach(() => {
  s = new Match(5, FIVE).state;
  s.phase = MatchPhase.Live;
  s.ballMode = BallMode.Held;
  s.holder = 0;
});

describe("what the meter has to time", () => {
  it("is nothing for somebody who only has the ball", () => {
    expect(at(0).on).toBe(false);
  });

  it("is the shot of whoever has the ball in the air, against that shot's own clock", () => {
    const p = s.players[0]!;
    p.act = Act.Shoot;
    for (const kind of [Kind.Jumper, Kind.Layup, Kind.Dunk]) {
      p.kind = kind;
      p.t = 30;
      expect(at(0, 0.5)).toEqual({ on: true, at: 29.5, ideal: timing(kind).ideal, auto: timing(kind).auto });
    }
    expect(at(1).on).toBe(false);
  });

  it("is over once the ball has been let go, though a dunk is still in the hand", () => {
    const p = s.players[0]!;
    p.act = Act.Shoot;
    p.kind = Kind.Dunk;
    p.t = 80;
    s.sentT = 78;
    expect(at(0).on).toBe(false);
  });

  it("is a ball thrown up to the ring, from the moment they leave for it, with its own right moment", () => {
    const p = s.players[2]!;
    s.ballMode = BallMode.Pass;
    s.holder = -1;
    s.lob = true;
    s.passTo = 2;
    p.trick = Trick.Lob;
    expect(at(2).on).toBe(false);
    p.act = Act.Shoot;
    p.kind = Kind.Dunk;
    p.t = 20;
    expect(at(2)).toEqual({ on: true, at: 20, ideal: LOB_IDEAL, auto: timing(Kind.Dunk).auto });
    // And after the hands have it.
    s.ballMode = BallMode.Held;
    s.lob = false;
    s.holder = 2;
    s.passTo = -1;
    p.t = 73;
    expect(at(2)).toEqual({ on: true, at: 73, ideal: LOB_IDEAL, auto: timing(Kind.Dunk).auto });
  });

  it("stands still where the thumb tapped until the ball gets there", () => {
    const p = s.players[2]!;
    s.ballMode = BallMode.Pass;
    s.holder = -1;
    s.lob = true;
    s.passTo = 2;
    p.trick = Trick.Lob;
    p.act = Act.Shoot;
    p.kind = Kind.Dunk;
    p.t = 68;
    p.tapped = 61;
    expect(at(2).at).toBe(61);
    expect(at(2).on).toBe(true);
  });
});
