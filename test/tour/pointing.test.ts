// What the two hands do: they are there from start to end of whatever they show, ahead of everything they do in it.
// On somebody's own go they leave them alone, and come to help whoever does not know what to do.
import { describe, expect, it } from "vitest";
import { carried, commandHeld, commandPass, commandSwipe, NEUTRAL, packCommand } from "../../src/sim/match/command";
import { BallMode } from "../../src/sim/match/state";
import { createPointing, pointAt, type Pointing } from "../../src/tour/pointing";
import { Does, NOWHERE, Point } from "../../src/tour/script";
import { STEPS } from "../../src/tour/steps";
import { type Tour, Turn } from "../../src/tour/tour";
import { begin, doing, FRAME, Newcomer, nobody, open, run, stickOf, type Thumbs, TRIED } from "./watch";

/** What the match has been told since `from`: whether the button went down, and any flick or tap of the second. */
function told(tour: Tour, from: number): { held: boolean; passed: boolean; swiped: boolean } {
  const { ticks, commands } = tour.match.record.entries(0);
  const out = { held: false, passed: false, swiped: false };
  for (let i = commands.length - 1; i >= 0; i--) {
    const c = commands[i] ?? NEUTRAL;
    const at = ticks[i] ?? 0;
    if (commandHeld(at >= from ? c : carried(c))) out.held = true;
    if (at < from) break;
    if (commandPass(c)) out.passed = true;
    if (commandSwipe(c) !== 0) out.swiped = true;
  }
  return out;
}

/** The same, with the hands worked out after every picture and handed to `sees`. */
function look(tour: Tour, going: (seconds: number) => boolean, sees: (at: Pointing, from: number) => void, who: Thumbs = nobody): void {
  const at = createPointing();
  let from = tour.match.state.tick;
  run(
    tour,
    (s, seconds) => {
      if (!going(seconds)) return false;
      pointAt(tour, at);
      sees(at, from);
      from = s.tick;
      return true;
    },
    who,
  );
}

describe("what the hands do while something is shown", () => {
  for (const step of STEPS) {
    if (step.watched) continue;
    it(`${step.title}: they are where they need to be before anything is pressed`, () => {
      const tour = open(step.id);
      const { scene } = tour;
      /** How many seconds the right hand has been at what it is at, and what that was a picture ago. */
      let there = 0;
      let was: number = NOWHERE;
      let held = false;
      const inTime = (what: Point): void => {
        expect(was, "it was done from somewhere else").toBe(what);
        expect(there, "the hand was still on its way").toBeGreaterThan(0.2);
      };
      look(
        tour,
        () => {
          if (tour.told) tour.on();
          return tour.scene === scene && tour.turn === Turn.Watch && !tour.leaving && !tour.rewinding;
        },
        (at, from) => {
          const now = told(tour, from);
          if (now.held && !held) inTime(Point.Main);
          if (now.passed) inTime(Point.Second);
          if (now.swiped) inTime(Point.Flick);
          held = now.held;
          there = at.right === was ? there + FRAME : 0;
          was = at.right;
        },
      );
    });
  }

  it("are there from the first moment until it has come off, each over what it is for", () => {
    for (const step of TRIED) {
      const tour = open(step.id);
      const first = step.uses.find((point) => point !== Point.Stick);
      let pictures = 0;
      look(
        tour,
        () => !tour.past,
        (at) => {
          expect(at.left, step.id).toBe(step.uses.includes(Point.Stick));
          if (at.right === NOWHERE) expect(first, step.id).toBeUndefined();
          else expect(step.uses, step.id).toContain(at.right);
          if (pictures++ === 0 && first !== undefined) expect(at.right, step.id).toBe(first);
        },
      );
      expect(pictures, step.id).toBeGreaterThan(60);
    }
  });

  it("are gone once it has come off and while everybody goes back to their places, and there are none in what is only seen", () => {
    const at = createPointing();
    const tour = open("dunk");
    run(tour, () => !tour.past);
    expect(tour.rewinding).toBe(false);
    run(tour, () => {
      if (!tour.past) return false;
      pointAt(tour, at);
      expect([at.left, at.right, at.stick]).toEqual([false, NOWHERE, false]);
      return true;
    });
    const game = open("game");
    look(
      game,
      () => game.step?.id === "game",
      (now) => expect([now.left, now.right, now.stick]).toEqual([false, NOWHERE, false]),
    );
  });

  it("shows the thumb go down and come up again", () => {
    const tour = open("shoot");
    const seen: string[] = [];
    look(
      tour,
      () => !tour.past,
      (at) => {
        const now = at.right === NOWHERE ? "away" : at.down ? "down" : "up";
        if (seen.at(-1) !== now) seen.push(now);
      },
    );
    expect(seen).toEqual(["up", "down", "up"]);
  });

  it("is seen to do what is over in a moment: a flick, or a tap of the second button", () => {
    for (const [id, what] of [
      ["cross", "flick"],
      ["pass", "tap"],
      ["switch", "tap"],
    ] as const) {
      const tour = open(id);
      // The second time they ask as well, and no more than once each time.
      for (let round = 0; round < 2; round++) {
        if (round > 0) {
          run(tour, () => tour.turn === Turn.Watch);
          tour.watch();
          run(tour, () => tour.rewinding);
        }
        let seen = 0;
        let away = 0;
        look(
          tour,
          () => !tour.rewinding,
          (at) => {
            if (what === "tap" ? at.tap : at.flick !== 0) {
              seen++;
              if (at.right === NOWHERE) away++;
            }
          },
        );
        expect([seen, away], `${id}, time ${round + 1}`).toEqual([1, 0]);
      }
    }
  });

  it("points at nothing while there is a ball in the air to watch", () => {
    const tour = begin("shoot");
    const at = createPointing();
    run(tour, () => tour.match.state.ballMode !== BallMode.Shot, new Newcomer(0.3));
    run(tour, (_, t) => t < 0.05);
    pointAt(tour, at);
    expect([at.left, at.right]).toEqual([false, NOWHERE]);
  });
});

describe("what they do on somebody's own turn", () => {
  it("leave somebody who has only just seen it alone, and show whoever does not begin what to do", () => {
    for (const step of TRIED) {
      const tour = begin(step.id);
      const at = createPointing();
      run(tour, (_, t) => tour.cue === null && t < 1.2);
      run(tour, (_, t) => t < 0.7, {
        ...nobody,
        look: () => {
          pointAt(tour, at);
          expect([at.left, at.right], step.id).toEqual([false, NOWHERE]);
        },
      });
      run(tour, (_, t) => t < 0.3);
      pointAt(tour, at);
      if (tour.cue?.at === Point.Stick) expect(at.left, step.id).toBe(true);
      else expect(at.right, step.id).toBe(tour.cue?.at);
    }
  });

  it("have the stick there from the first moment, for as long as nobody has put a thumb on their own", () => {
    const tour = begin("move");
    const at = createPointing();
    pointAt(tour, at);
    expect([at.stick, at.left]).toEqual([true, false]);
    run(tour, (_, t) => t < 0.2, doing((s) => packCommand(...stickOf(tour.lean.right, tour.lean.up, s), false, 0, 0), false, true));
    pointAt(tour, at);
    expect(at.stick).toBe(false);
    run(tour, (_, t) => t < 1);
    pointAt(tour, at);
    expect([at.stick, at.left]).toEqual([true, true]);
    // Nothing is to be done with it in a shot from the spot.
    const shot = begin("shoot");
    pointAt(shot, at);
    expect(at.stick).toBe(false);
  });

  it("drags the stick the way to go, over and over", () => {
    const tour = begin("dunk");
    let furthest = 0;
    let rounds = 0;
    let was = false;
    look(
      tour,
      (t) => t < 5,
      (at) => {
        expect(at.right).toBe(NOWHERE);
        if (at.drag) furthest = Math.max(furthest, at.lean.up);
        if (at.drag && !was) rounds++;
        was = at.drag;
      },
    );
    expect(furthest).toBeGreaterThan(0.9);
    expect(rounds).toBeGreaterThanOrEqual(3);
  });

  it("goes away the moment they do it, and comes back when they stop half way", () => {
    const tour = begin("move");
    const at = createPointing();
    const running = doing(() => packCommand(0, 0, false, 0, 0), false, true);
    run(tour, (_, t) => t < 1);
    pointAt(tour, at);
    expect(at.left).toBe(true);
    run(tour, (_, t) => t < 0.1, running);
    pointAt(tour, at);
    expect(at.left).toBe(false);
    // Not at once: a thumb may only be changing its mind.
    run(tour, (_, t) => t < 0.3);
    pointAt(tour, at);
    expect(at.left).toBe(false);
    run(tour, (_, t) => t < 1);
    pointAt(tour, at);
    expect(at.left).toBe(true);
  });

  it("comes back to somebody who goes on the wrong way, and shows them the right one", () => {
    const tour = begin("move");
    const at = createPointing();
    // The first light is up the screen. They run down it.
    const away = doing((s) => packCommand(...stickOf(0, -1, s), false, 0, 0), false, true);
    run(tour, (_, t) => t < 0.5, away);
    pointAt(tour, at);
    // It may only be a thumb that is still finding its way.
    expect(at.left).toBe(false);
    let up = 0;
    look(
      tour,
      (t) => t < 2.5,
      (now) => {
        if (now.left && now.drag) up = Math.max(up, now.lean.up);
      },
      away,
    );
    expect(up).toBeGreaterThan(0.7);
    // And it lets go of them as soon as they turn round.
    run(tour, (_, t) => t < 0.1, doing((s) => packCommand(...stickOf(tour.lean.right, tour.lean.up, s), false, 0, 0), false, true));
    pointAt(tour, at);
    expect(at.left).toBe(false);
  });

  it("leaves whoever is only a little off to find their own way", () => {
    const tour = begin("move");
    const OFF = (40 * Math.PI) / 180;
    const nearly = doing(
      (s) => {
        const { right, up } = tour.lean;
        return packCommand(...stickOf(right * Math.cos(OFF) - up * Math.sin(OFF), right * Math.sin(OFF) + up * Math.cos(OFF), s), false, 0, 0);
      },
      false,
      true,
    );
    let seen = 0;
    look(
      tour,
      (t) => t < 2 && tour.turn === Turn.Yours,
      (now) => void (now.left && seen++),
      nearly,
    );
    expect(tour.reached).toBeGreaterThan(0);
    expect(seen).toBe(0);
  });

  it("taps where a tap is wanted, flicks where a flick is, and stays down where it is to be held", () => {
    const count = (id: Parameters<typeof begin>[0], seconds: number): { taps: number; flicks: number; downs: number; down: number } => {
      const tour = begin(id);
      const out = { taps: 0, flicks: 0, downs: 0, down: 0 };
      let was = false;
      look(
        tour,
        (t) => t < seconds,
        (at) => {
          if (at.tap) out.taps++;
          if (at.flick !== 0) out.flicks++;
          if (at.down && !was) out.downs++;
          if (at.down) out.down += FRAME;
          was = at.down;
        },
      );
      return out;
    };
    const taps = count("switch", 4);
    expect(taps.taps).toBeGreaterThanOrEqual(4);
    expect(taps.taps).toBeLessThan(9);
    const flicks = count("cross", 4);
    expect(flicks.flicks).toBeGreaterThanOrEqual(3);
    expect(flicks.flicks).toBeLessThan(7);
    const holds = count("shoot", 4);
    expect(holds.downs).toBeGreaterThanOrEqual(2);
    expect(holds.downs).toBeLessThanOrEqual(3);
    expect(holds.down / holds.downs).toBeGreaterThan(1);
    // The first of each comes as soon as the hand is there.
    expect(count("switch", 1.2).taps).toBe(1);
    expect(count("cross", 1.2).flicks).toBe(1);
    expect(count("shoot", 1.2).downs).toBe(1);
  });

  it("goes over to the button while they are still running, and off the button in the gold", () => {
    const tour = begin("dunk");
    const at = createPointing();
    run(tour, () => tour.cue?.does !== Does.Hold, new Newcomer(0.3));
    run(tour, (_, t) => t < 1, doing(() => packCommand(0, -7, false, 0, 0), false, true));
    pointAt(tour, at);
    expect(at.right).toBe(Point.Main);
    run(tour, () => tour.cue?.does !== Does.LetGo, new Newcomer(0.1));
    run(tour, (_, t) => t < 1, doing(() => packCommand(0, 0, true, 0, 0), true));
    pointAt(tour, at);
    expect(at.right).toBe(Point.Main);
    expect(at.down).toBe(false);
  });

  it("keeps out of the way while they are busy, and once it is done", () => {
    const tour = begin("shoot");
    const at = createPointing();
    run(tour, (_, t) => t < 0.4, doing(() => packCommand(0, 0, true, 0, 0), true));
    pointAt(tour, at);
    expect(at.right).toBe(NOWHERE);
    const done = begin("switch");
    run(done, () => done.turn === Turn.Yours, new Newcomer(0.2));
    pointAt(done, at);
    expect([at.left, at.right]).toEqual([false, NOWHERE]);
  });
});
