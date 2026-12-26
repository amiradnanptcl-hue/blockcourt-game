// The way through the Demo: every move seen first and then done, quick, and nobody left stuck.
import { describe, expect, it } from "vitest";
import { Pad } from "../../src/input/pad";
import { dunks } from "../../src/sim/finish";
import { NEUTRAL, packCommand, PASS } from "../../src/sim/match/command";
import { HOOP_Z } from "../../src/sim/match/court";
import { Act, BallMode, MatchPhase, type MatchState } from "../../src/sim/match/state";
import { Grade, IDEAL_TICK } from "../../src/sim/shot";
import { Does } from "../../src/tour/script";
import { Part, STEPS, type StepId, TIPS } from "../../src/tour/steps";
import { Shout, Tour, Turn } from "../../src/tour/tour";
import { begin, doing, EventType, FRAME, happened, Newcomer, nobody, open, run, stepOf, TRIED, tries, watch } from "./watch";

const HOLD = packCommand(0, 0, true, 0, 0);
/** Those that are only told. */
const TOLD = STEPS.filter((step) => !step.next);
const FIRST = STEPS.filter((step) => step.part === Part.First);
/** What the band takes that covers a change of scene, and what it stands for with a word on it. */
const BAND = 0.64;
const WORD = 0.5;

/** Holds the button from the start and lets it go so many steps into the shot. */
const holdFor = (steps: number) =>
  doing((s: MatchState) => {
    const p = s.players[0];
    return p && p.act === Act.Shoot && p.t >= steps ? NEUTRAL : HOLD;
  }, true);
/** The same for whoever is through with a lesson: on to what comes after it. */
const over = (tour: Tour): void => void run(tour, () => tour.turn === Turn.Done);

/** Where everybody is, and the ball, to the centimetre. */
const places = (s: MatchState): number[] => [...s.players.flatMap((p) => [p.x, p.z]), s.ball.x, s.ball.y, s.ball.z].map((n) => Math.round(n * 100) + 0);
/** From where a showing has ended to where the person's own go begins. */
const goesBack = (tour: Tour): void => void run(tour, () => tour.rewinding);

describe("the way through a lesson", () => {
  it("shows it first, by itself, and takes no notice of any thumb meanwhile", () => {
    for (const step of TRIED) {
      const seen = watch(step.id);
      const tour = open(step.id);
      expect(tour.turn, step.id).toBe(Turn.Watch);
      expect(tour.told, step.id).toBe(false);
      const n = run(tour, () => tour.turn === Turn.Watch && !tour.rewinding, doing(() => packCommand(3, 5, true, PASS, 0), true, true));
      expect(n.events, step.id).toEqual(seen.events);
    }
  });

  it("then has everybody go back to their places, and gives the same scene to whoever has watched", () => {
    for (const step of TRIED) {
      const tour = open(step.id);
      const s = tour.match.state;
      const from = places(s);
      const { scene } = tour;
      run(tour, () => tour.turn === Turn.Watch && !tour.rewinding);
      expect(tour.rewinding, step.id).toBe(true);
      const to = places(s);
      expect(to, step.id).not.toEqual(from);
      let between = 0;
      const n = run(tour, () => {
        if (tour.rewinding && String(places(s)) !== String(from) && String(places(s)) !== String(to)) between++;
        return tour.rewinding;
      });
      // They are seen to go back: it is no jump. And it is over soon.
      expect(between, step.id).toBeGreaterThan(8);
      expect(n.seconds, step.id).toBeLessThan(0.75);
      expect(n.events, step.id).toEqual([]);
      expect(tour.turn, step.id).toBe(Turn.Yours);
      expect(tour.scene, step.id).toBe(scene + 1);
      expect(places(s), step.id).toEqual(from);
      expect(tour.done[tour.at], step.id).toBe(false);
      expect(tour.misses, step.id).toBe(0);
    }
  });

  it("has the line of steps back at the one that their go begins with, and not at one that is done already", () => {
    for (const step of TRIED) {
      const tour = open(step.id);
      const first = tour.row;
      run(tour, () => !tour.rewinding);
      expect(tour.row, step.id).toBe(first);
      goesBack(tour);
      expect(tour.row, step.id).toBe(first);
    }
  });

  it("never sends the match's own count of steps back for long: a thumb that comes down meanwhile is not early or late", () => {
    const tour = open("shoot");
    const s = tour.match.state;
    run(tour, () => !tour.rewinding);
    const { tick } = s;
    goesBack(tour);
    expect(s.tick).toBeGreaterThanOrEqual(tick);
  });

  it("is seen in a few seconds, at the pace of a match", () => {
    for (const step of TRIED) {
      const n = watch(step.id);
      expect(n.seconds, step.id).toBeLessThan(step.part === Part.First ? 4.2 : 5.2);
      expect(n.seconds, step.id).toBeGreaterThan(1.3);
      // It is over once it has come off, and not because it has not.
      expect(n.row, step.id).toBe(step.rows.length);
    }
  });

  it("leaves a moment at the start to see who stands where, and then gets on with it", () => {
    for (const step of TRIED) {
      const tour = open(step.id);
      const n = run(tour, () => !tour.thumbs.down && !tour.thumbs.leans && tour.thumbs.taps === 0);
      expect(n.seconds, step.id).toBeGreaterThan(0.5);
      expect(n.seconds, step.id).toBeLessThan(1);
    }
  });

  it("slows down a little around the moment that it all depends on, and nowhere else", () => {
    const tour = open("shoot");
    let least = 1;
    let slow = 0;
    run(tour, () => {
      if (tour.rewinding) return false;
      least = Math.min(least, tour.pace);
      if (tour.pace < 0.9) slow += FRAME;
      return true;
    });
    expect(least).toBeGreaterThan(0.25);
    expect(least).toBeLessThan(0.5);
    expect(slow).toBeLessThan(1);
  });

  it("is passed over by whoever has seen enough, and is their go within half a second", () => {
    for (const after of [0.1, 0.8, 1.6]) {
      const tour = open("dunk");
      run(tour, (_, t) => t < after);
      tour.on();
      const n = run(tour, () => tour.turn === Turn.Watch);
      expect(n.seconds, `${after} s in`).toBeLessThan(0.6);
      expect(tour.turn).toBe(Turn.Yours);
      expect(tour.step?.id).toBe("dunk");
    }
  });

  it("is no shorter for a thumb that comes down on the glass: only a button passes it over", () => {
    const tour = open("shoot");
    run(tour, (_, t) => t < 1);
    tour.touch();
    expect(tour.rewinding).toBe(false);
    expect(tour.leaving).toBe(false);
  });

  it("can be seen again, from the start, for as long as somebody has not done it", () => {
    const tour = begin("dunk");
    run(tour, (_, t) => t < 1.5, new Newcomer(0.1));
    tour.watch();
    expect(tour.rewinding).toBe(true);
    goesBack(tour);
    expect(tour.turn).toBe(Turn.Watch);
    expect(tour.misses).toBe(0);
  });

  it("goes back at once where somebody would rather have less motion", () => {
    const tour = new Tour(true);
    tour.go(stepOf("shoot"));
    run(tour, () => tour.turn === Turn.Watch && !tour.rewinding);
    expect(run(tour, () => tour.rewinding).seconds).toBeLessThan(0.05);
    expect(tour.turn).toBe(Turn.Yours);
  });
});

describe("the big word in the middle", () => {
  const all = (tour: Tour, going: () => boolean, who = nobody): number[] => {
    const out: number[] = [];
    run(
      tour,
      () => {
        if (out.at(-1) !== tour.shout) out.push(tour.shout);
        return going();
      },
      who,
    );
    return out;
  };

  it("says to watch before a showing, and whose turn it is after it, and is gone once they have begun", () => {
    for (const step of TRIED) {
      const tour = open(step.id);
      const said = all(tour, () => tour.turn !== Turn.Done, new Newcomer(0.3));
      expect(said, step.id).toEqual([Shout.Watch, Shout.None, Shout.Yours, Shout.None]);
    }
  });

  it("can be read, for the band that covers a change of scene is still on its way off the picture as it comes up", () => {
    for (const step of TRIED) {
      const tour = open(step.id);
      const seen = run(tour, () => tour.shout === Shout.Watch).seconds;
      expect(seen, step.id).toBeGreaterThan(1);
      expect(seen, step.id).toBeLessThan(1.3);
    }
  });

  it("comes back for a moment when somebody touches the glass during a showing: it is not their turn yet", () => {
    for (const id of ["game", "dunk", "steal"] as const) {
      const tour = open(id);
      run(tour, (_, t) => t < 1.4);
      expect(tour.shout, id).toBe(Shout.None);
      tour.touch();
      expect(tour.shout, id).toBe(Shout.Watch);
      const { seconds } = run(tour, () => tour.shout === Shout.Watch);
      expect(seconds, id).toBeGreaterThan(0.5);
      expect(seconds, id).toBeLessThan(1);
      // And it goes on as if nothing had been.
      expect(tour.turn, id).toBe(Turn.Watch);
    }
    // Once there is nothing more to see it is about to be their turn.
    const tour = open("dunk");
    run(tour, () => !tour.past);
    tour.touch();
    expect(tour.shout).toBe(Shout.None);
    // And on their own go it is.
    run(tour, () => tour.turn === Turn.Watch);
    run(tour, (_, t) => t < 1);
    tour.touch();
    expect(tour.shout).toBe(Shout.None);
  });

  it("does not stay in the way of somebody who takes their time", () => {
    const tour = begin("shoot");
    expect(tour.shout).toBe(Shout.Yours);
    run(tour, (_, t) => t < 1);
    expect(tour.shout).toBe(Shout.None);
  });

  it("is not there where there is only something to read", () => {
    expect(open("score").shout).toBe(Shout.None);
  });
});

describe("once it has come off, or has not", () => {
  it("leaves the picture to what comes of it: there is nothing more to press", () => {
    for (const step of TRIED) {
      const tour = open(step.id);
      expect(tour.past, step.id).toBe(false);
      let since = -1;
      run(tour, (_, t) => {
        if (tour.past && since < 0) since = t;
        // Not while there is still something to do.
        if (tour.cue) expect(tour.past, step.id).toBe(false);
        return !tour.rewinding;
      });
      expect(since, step.id).toBeGreaterThan(0);
      expect(tour.past, step.id).toBe(true);
      run(tour, () => tour.rewinding);
      expect(tour.past, step.id).toBe(false);
    }
  });

  it("is so for the person too, whichever way it went", () => {
    const done = begin("switch");
    tries(done);
    expect(done.turn).toBe(Turn.Done);
    // The tap is still seen to come up again.
    expect(done.past).toBe(false);
    run(done, (_, t) => t < 0.4);
    expect(done.past).toBe(true);
    const missed = begin("shoot");
    run(missed, () => !missed.missed, doing(() => packCommand(0, 0, true, 0, 0), true));
    run(missed, (_, t) => t < 0.4, doing(() => packCommand(0, 0, true, 0, 0), true));
    expect(missed.past).toBe(true);
  });
});

describe("the first minute", () => {
  it("opens with the game itself, which is only to be seen, and goes on to the first thing to do", () => {
    const tour = new Tour();
    expect(tour.step?.id).toBe("game");
    expect(tour.turn).toBe(Turn.Watch);
    run(tour, () => tour.step?.id === "game");
    expect(tour.step?.id).toBe("move");
    expect(tour.turn).toBe(Turn.Watch);
    // That is all there is to it, and there is a tick for it in the list.
    expect(tour.done[0]).toBe(true);
  });

  it("goes from running straight on to a first shot, on the spot and with no change of scene", () => {
    const tour = begin("move");
    const s = tour.match.state;
    let last = { x: s.players[0]?.x ?? 0, z: s.players[0]?.z ?? 0 };
    let furthest = 0;
    run(
      tour,
      () => {
        const now = { x: s.players[0]?.x ?? 0, z: s.players[0]?.z ?? 0 };
        furthest = Math.max(furthest, Math.hypot(now.x - last.x, now.z - last.z));
        last = now;
        expect(tour.leaving).toBe(false);
        return tour.step?.id === "move";
      },
      new Newcomer(0.4),
    );
    expect(tour.step?.id).toBe("shoot");
    expect(tour.turn).toBe(Turn.Watch);
    // Nobody was put anywhere: a stride a picture at the most.
    expect(furthest).toBeLessThan(0.2);
    // And after it has been shown they are where they had run to.
    const at = places(s);
    run(tour, () => tour.turn === Turn.Watch);
    expect(places(s)).toEqual(at);
  });

  it("has seen and done the first steps in a minute and a half, thinking for a second about everything", () => {
    const tour = new Tour();
    let seconds = 0;
    let watching = 0;
    const who = new Newcomer(1);
    while (tour.step?.part === Part.First) {
      const { at } = tour;
      seconds += run(
        tour,
        () => {
          if (tour.turn === Turn.Watch) watching += FRAME;
          return tour.at === at;
        },
        who,
      ).seconds;
      seconds += tour.step?.follows ? 0 : BAND + (tour.step?.sign ? WORD : 0);
    }
    expect(FIRST.filter((step) => !step.watched).every((step) => tour.done[stepOf(step.id)])).toBe(true);
    expect(tour.misses).toBe(0);
    expect(seconds).toBeLessThan(90);
    // About half a minute of it with their hands in their lap, and no more.
    expect(watching).toBeLessThan(33);
  });

  it("then leaves them the choice of a match or more of it, once and not again", () => {
    const tour = begin("block");
    tries(tour);
    expect(tour.rests).toBe(false);
    over(tour);
    expect(STEPS[tour.at - 1]?.part).toBe(Part.First);
    expect(tour.step?.part).not.toBe(Part.First);
    expect(tour.rests).toBe(true);
    // Somebody who picks a lesson from the list has chosen already.
    tour.go(tour.at);
    expect(tour.rests).toBe(false);
  });

  it("does not call out what comes next until they have said that they want it", () => {
    const tour = begin("block");
    tour.on();
    expect(tour.leaving).toBe(true);
    // The band opens on a page that says they can play.
    expect(tour.sign).toBe("");
    tour.change();
    expect(tour.carryOn()).toBe("Attack");
    expect(tour.rests).toBe(false);
    // From the list it is only to go on with the one they were at.
    expect(tour.carryOn()).toBe("");
  });
});

describe("somebody who has never seen the game", () => {
  it("gets every lesson right the first time, quick or slow, by doing what the hand does", () => {
    // The word is never wrong: not in the first moment that it is there, and not two seconds later.
    for (const slow of [0, 0.1, 0.2, 0.5, 1, 2]) {
      for (const step of TRIED) {
        const tour = begin(step.id);
        const n = tries(tour, slow);
        expect(tour.turn, `${step.id}, ${slow} s late: ${String(tour.tip)}`).toBe(Turn.Done);
        expect(tour.misses, step.id).toBe(0);
        expect(happened(n, EventType.Foul, 0), step.id).toBe(false);
        // Nothing here is a long job.
        expect(n.seconds, `${step.id}, ${slow} s late`).toBeLessThan(6 + 4 * slow);
      }
    }
  });

  it("may be heavy or light with a tap", () => {
    for (const taps of [0.05, 0.3]) {
      for (const slow of [0, 0.4]) {
        for (const step of TRIED) {
          const tour = begin(step.id);
          const { at } = tour;
          run(tour, () => tour.at === at && tour.turn === Turn.Yours, new Newcomer(slow, taps));
          expect(tour.turn, `${step.id}, ${slow} s late and down for ${taps} s: ${String(tour.tip)}`).toBe(Turn.Done);
          expect(tour.misses, step.id).toBe(0);
        }
      }
    }
  });

  it("can see and do the whole game in three and a half minutes, and the new moves in little more than one", () => {
    const tour = new Tour();
    const who = new Newcomer(0.6);
    let seconds = 0;
    let game = 0;
    while (!tour.over) {
      const { at } = tour;
      seconds += run(
        tour,
        () => {
          if (tour.told) {
            // As long as it takes to read a line.
            seconds += 2.5;
            tour.on();
          }
          return tour.at === at;
        },
        who,
      ).seconds;
      seconds += tour.step?.follows ? 0 : BAND + (tour.step?.sign ? WORD : 0);
      if (tour.step?.part !== Part.Moves && !tour.over) game = seconds;
    }
    expect(tour.done.filter(Boolean)).toHaveLength(STEPS.length);
    expect(game).toBeLessThan(210);
    expect(seconds - game).toBeLessThan(80);
  });
});

describe("time in the Demo", () => {
  /** On until there is this to do. */
  const until = (tour: Tour, does: Does, who = new Newcomer(0.3)): void => {
    run(tour, () => tour.cue?.does !== does, who);
  };

  it("all but stands still at the moment that matters, and waits for them", () => {
    const tour = begin("dunk");
    const s = tour.match.state;
    until(tour, Does.Hold);
    const before = Math.abs(s.players[0]?.z ?? 0);
    // They go on running, and look for the button.
    const running = doing(() => packCommand(0, -7, false, 0, 0), false, true);
    run(tour, (_, t) => t < 3, running);
    expect(tour.pace).toBeLessThan(0.08);
    expect(Math.abs((s.players[0]?.z ?? 0)) - before).toBeLessThan(1.6);
    expect(tour.cue?.does).toBe(Does.Hold);
    tries(tour, 0.1);
    expect(tour.turn).toBe(Turn.Done);
  });

  it("has begun to stand still before the word comes up, and does not start to then", () => {
    for (const [id, does] of [
      ["shoot", Does.LetGo],
      ["dunk", Does.LetGo],
      ["steal", Does.Tap],
      ["three", Does.LetGo],
      ["free", Does.LetGo],
    ] as const) {
      const tour = begin(id);
      until(tour, does);
      expect(tour.pace, id).toBeLessThan(0.5);
    }
  });

  it("goes on the moment they do it", () => {
    const tour = begin("dunk");
    until(tour, Does.Hold);
    run(tour, (_, t) => t < 1, doing(() => packCommand(0, -7, false, 0, 0), false, true));
    expect(tour.pace).toBeLessThan(0.1);
    // The thumb is down: a tenth of a second later it is on its way.
    run(tour, (_, t) => t < 0.1, doing(() => packCommand(0, -7, true, 0, 0), true, true));
    expect(tour.pace).toBeGreaterThan(0.5);
    expect(tour.match.state.players[0]?.act).toBe(Act.Shoot);
  });

  it("holds the first shot in the gold for as long as anybody needs", () => {
    for (const slow of [0.15, 1, 2.5]) {
      const tour = begin("shoot");
      const s = tour.match.state;
      until(tour, Does.LetGo);
      run(tour, (_, t) => t < slow, doing(() => HOLD, true));
      expect(s.ballMode).toBe(BallMode.Held);
      run(tour, () => s.last.grade === Grade.None && s.ballMode === BallMode.Held);
      expect([Grade.Perfect, Grade.Good], `${slow} s in the gold`).toContain(s.last.grade);
    }
  });

  it("helps a little less once they have done it, and more again after a miss", () => {
    const paceOf = (tour: Tour): number => {
      until(tour, Does.LetGo);
      return tour.cue?.pace ?? 1;
    };
    const first = paceOf(begin("shoot"));
    const later = begin("slam");
    const then = paceOf(later);
    expect(then).toBeGreaterThan(first * 2);
    // Held for ever, it goes wrong.
    run(later, () => later.misses === 0, doing(() => HOLD, true));
    run(later, () => later.missed);
    expect(paceOf(later)).toBeLessThan(then);
  });

  it("never stands still for good, whatever they leave undone", () => {
    for (const step of TRIED) {
      const tour = begin(step.id);
      const s = tour.match.state;
      let still = 0;
      let tick = s.tick;
      run(
        tour,
        (_, t) => {
          still = s.tick === tick ? still + FRAME : 0;
          tick = s.tick;
          expect(still, step.id).toBeLessThan(0.6);
          return t < 25;
        },
        doing(() => HOLD, true),
      );
    }
  });

  it("is a match's own time while there is nothing to wait for", () => {
    const tour = begin("shoot");
    run(tour, () => tour.match.state.ballMode === BallMode.Held, new Newcomer(0.3));
    run(tour, (_, t) => t < 0.3);
    expect(tour.pace).toBeGreaterThan(0.97);
  });

  it("never runs out on anybody", () => {
    for (const id of ["shoot", "switch", "score"] as const) {
      const tour = begin(id);
      const s = tour.match.state;
      run(tour, (_, t) => t < 85);
      expect(s.half, id).toBe(1);
      expect(s.offence, id).toBe(STEPS[tour.at]?.places[0]?.[0] === 0 ? 0 : 1);
      expect(s.clock, id).toBeGreaterThan(0);
    }
  });
});

describe("what a thumb does", () => {
  /** Presses and lets go, over and over, whatever is on the screen. */
  class Hammer {
    private readonly pad = new Pad();
    private t = 0;
    leaning = false;
    get down(): boolean {
      return this.pad.down;
    }
    look(tour: Tour): void {
      this.t += FRAME;
      const { tick } = tour.match.state;
      if (this.t % 0.3 < 0.12) this.pad.press(tick);
      else this.pad.release(tick, 0);
      const { cue, lean } = tour;
      const way = tour.match.state.offence === 0 ? -1 : 1;
      if (cue?.does === Does.Drag) this.pad.setStick(-way * lean.right, way * lean.up);
      else this.pad.setStick(0, 0);
      this.leaning = this.pad.stickX !== 0 || this.pad.stickZ !== 0;
    }
    command(tick: number): number {
      return this.pad.command(tick);
    }
  }

  it("counts only when it is the thing to do, so that nobody is punished for being keen", () => {
    for (const id of ["steal", "rebound"] as const) {
      const tour = begin(id);
      const { at } = tour;
      const n = run(tour, () => tour.at === at && tour.turn === Turn.Yours && !tour.missed, new Hammer());
      expect(tour.turn, `${id}: ${String(tour.tip)}`).toBe(Turn.Done);
      expect(happened(n, EventType.Foul), id).toBe(false);
    }
  });

  it("does nothing to the buttons a lesson is not about", () => {
    for (const id of ["move", "switch"] as const) {
      const tour = begin(id);
      const n = run(tour, (_, t) => t < 5, doing(() => HOLD, true));
      expect(happened(n, EventType.Takeoff, 0), id).toBe(false);
      expect(tour.missed, id).toBe(false);
    }
    for (const id of ["shoot", "guard", "steal", "block"] as const) {
      const tour = begin(id);
      const n = run(tour, (_, t) => t < 1.5, doing(() => packCommand(0, 0, false, PASS, 0)));
      expect(happened(n, EventType.Pass), id).toBe(false);
      expect(n.end.control[0], id).toBe(0);
    }
  });

  it("has only the controls on the screen that there is something to do with", () => {
    for (const step of TRIED) {
      const used = new Set<number>();
      const tour = begin(step.id);
      const { at } = tour;
      run(tour, () => (tour.cue && used.add(tour.cue.at), tour.at === at && tour.turn === Turn.Yours), new Newcomer(0.3));
      expect([...step.uses].sort(), step.id).toEqual([...used].sort());
      expect(step.uses[0], step.id).toBe([...used][0]);
    }
  });
});

describe("a miss", () => {
  it("is told why in a line that stays for the next go, and is run back within a second and a half", () => {
    const tour = begin("shoot");
    const { scene } = tour;
    const from = places(tour.match.state);
    const n = run(tour, () => !tour.missed, holdFor(IDEAL_TICK - 24));
    expect(n.seconds).toBeLessThan(3);
    expect(tour.words).toBe(TIPS.early);
    expect(tour.misses).toBe(1);
    expect(run(tour, () => tour.missed).seconds).toBeLessThan(1.6);
    expect(tour.scene).toBe(scene + 1);
    expect(places(tour.match.state)).toEqual(from);
    expect(tour.turn).toBe(Turn.Yours);
    expect(tour.match.state.holder).toBe(0);
    expect(tour.words).toBe(TIPS.early);
    run(tour, () => !tour.missed, holdFor(IDEAL_TICK + 18));
    expect(tour.words).toBe(TIPS.late);
    expect(tour.misses).toBe(2);
  });

  it("is followed by a showing the second time", () => {
    const tour = begin("shoot");
    for (let i = 0; i < 2; i++) {
      expect(tour.turn).toBe(Turn.Yours);
      run(tour, () => !tour.missed, holdFor(IDEAL_TICK - 24));
      run(tour, () => tour.missed);
    }
    expect(tour.turn).toBe(Turn.Watch);
    expect(tour.step?.id).toBe("shoot");
    // And then it is their go again, by itself.
    run(tour, () => tour.turn === Turn.Watch);
    expect(tour.turn).toBe(Turn.Yours);
  });

  it("never turns the picture round under somebody who is reading why", () => {
    // Hands up and never a jump: the shot goes in over them, and after a basket the ball changes ends.
    const tour = begin("block");
    const s = tour.match.state;
    let missed = 0;
    run(
      tour,
      () => {
        if (tour.missed) missed++;
        expect(s.phase).not.toBe(MatchPhase.Reset);
        return missed === 0 || tour.missed;
      },
      doing(() => HOLD, true),
    );
    expect(tour.misses).toBe(1);
    expect(missed).toBeGreaterThan(20);
  });
});

describe("once it is done", () => {
  it("is cheered for a moment, and goes on by itself", () => {
    for (const step of TRIED) {
      const tour = begin(step.id);
      tries(tour);
      expect(tour.turn, step.id).toBe(Turn.Done);
      expect(tour.done[stepOf(step.id)]).toBe(true);
      expect(tour.words, step.id).toBe(step.praise);
      const s = tour.match.state;
      const side = s.offence;
      const n = run(tour, () => {
        expect(s.phase, step.id).not.toBe(MatchPhase.Reset);
        // In a match the ball goes over after a basket, and the picture turns round to the other end.
        if (tour.turn === Turn.Done && s.phase === MatchPhase.Dead) expect(s.offence, step.id).toBe(side);
        return tour.turn === Turn.Done;
      });
      expect(n.seconds, step.id).toBeLessThan(1.8);
      expect(n.seconds, step.id).toBeGreaterThan(0.3);
      expect(tour.at).toBe(stepOf(step.id) + 1);
    }
  });

  it("is over after the last step, and going on from there changes nothing", () => {
    const tour = begin("fade");
    tries(tour);
    over(tour);
    expect(tour.over).toBe(true);
    expect(tour.step).toBeUndefined();
    tour.on();
    expect(tour.leaving).toBe(false);
    run(tour, (_, t) => t < 1);
    expect(tour.over).toBe(true);
    expect(tour.pace).toBeGreaterThan(0.99);
  });
});

describe("what is only told", () => {
  it("is the board and the rules, and waits for a tap, one thing at a time", () => {
    expect(TOLD.map((step) => step.id)).toEqual(["score", "foul"]);
    for (const step of TOLD) {
      const tour = begin(step.id);
      const said: unknown[] = [];
      while (tour.step?.id === step.id) {
        run(tour, () => !tour.told);
        run(tour, (_, t) => t < 8);
        // However long it takes to read, it waits.
        expect(tour.told, step.id).toBe(true);
        said.push(tour.words);
        tour.on();
        if (tour.leaving) tour.change();
      }
      expect(said, step.id).toEqual(step.show?.flatMap((b) => (b.say === undefined ? [] : [b.say])));
      expect(tour.done[stepOf(step.id)], step.id).toBe(true);
    }
  });

  it("has something on the screen to say from its first moment", () => {
    for (const step of TOLD) expect(begin(step.id).words, step.id).not.toBe("");
  });

  it("goes on at a touch, but not at one left over from before", () => {
    const tour = begin("score");
    run(tour, (_, t) => t < 0.05);
    tour.touch();
    expect(tour.hand.at).toBe(0);
    run(tour, (_, t) => t < 0.5);
    tour.touch();
    expect(tour.hand.at).toBe(1);
    tour.touch();
    expect(tour.hand.at).toBe(1);
  });
});

describe("going from one lesson to another", () => {
  it("works while everybody is on the way back: that is no time gone by, but none that comes again either", () => {
    for (const id of ["shoot", "dunk", "free"] as const) {
      const tour = open(id);
      const s = tour.match.state;
      run(tour, () => !tour.rewinding);
      const { tick } = s;
      // Half of the way back.
      run(tour, (_, seconds) => seconds < 0.25);
      expect(tour.rewinding).toBe(true);
      expect(s.tick).toBeLessThan(tick);
      tour.go(stepOf("pass"));
      expect(s.tick, id).toBeGreaterThanOrEqual(tick);
      run(tour, (_, seconds) => seconds < 1);
      expect(tour.step?.id).toBe("pass");
    }
  });

  it("goes on, back and over again when it is asked to", () => {
    const tour = begin("dunk");
    const then = (does: () => void): [string | undefined, Turn] => {
      does();
      if (tour.leaving) tour.change();
      else goesBack(tour);
      return [tour.step?.id, tour.turn];
    };
    expect(then(() => tour.watch())).toEqual(["dunk", Turn.Watch]);
    expect(then(() => tour.on())).toEqual(["dunk", Turn.Yours]);
    // Past it, for somebody who has had enough of it.
    expect(then(() => tour.on())).toEqual(["pass", Turn.Watch]);
    expect(then(() => tour.back())).toEqual(["dunk", Turn.Watch]);
    // There is nothing before the first, and nothing to do in it.
    tour.go(0);
    expect(then(() => tour.back())).toEqual(["game", Turn.Watch]);
    expect(then(() => tour.on())).toEqual(["move", Turn.Watch]);
  });

  it("waits for the page to cover it, and takes no second tap meanwhile", () => {
    const tour = begin("dunk");
    const { scene } = tour;
    tour.on();
    expect(tour.leaving).toBe(true);
    for (let i = 0; i < 50; i++) tour.run(HOLD);
    tour.on();
    tour.back();
    tour.watch();
    // Until then it is still the old one.
    expect([tour.step?.id, tour.scene, tour.rewinding]).toEqual(["dunk", scene, false]);
    tour.change();
    expect([tour.step?.id, tour.turn, tour.scene]).toEqual(["pass", Turn.Watch, scene + 1]);
    expect(tour.leaving).toBe(false);
    // There is nothing to change to.
    tour.change();
    expect(tour.scene).toBe(scene + 1);
  });

  it("takes no second tap while everybody goes back to their places", () => {
    const tour = open("dunk");
    run(tour, (_, t) => t < 1.5);
    tour.on();
    expect(tour.rewinding).toBe(true);
    tour.on();
    tour.back();
    expect(tour.leaving).toBe(false);
    goesBack(tour);
    expect([tour.step?.id, tour.turn]).toEqual(["dunk", Turn.Yours]);
  });

  it("goes to whatever is picked from the list, in the middle of anything", () => {
    const tour = open("dunk");
    run(tour, (_, t) => t < 1.5);
    tour.on();
    run(tour, (_, t) => t < 0.1);
    tour.go(stepOf("steal"));
    expect([tour.step?.id, tour.turn, tour.rewinding]).toEqual(["steal", Turn.Watch, false]);
    expect(places(tour.match.state)).toEqual(places(open("steal").match.state));
  });

  it("says something on the way only where the game changes: now they have the ball, or now come the rules", () => {
    const tour = begin("shoot");
    const said: string[] = [];
    for (const step of STEPS) {
      tour.go(stepOf(step.id));
      while (!tour.leaving) {
        if (tour.rewinding) goesBack(tour);
        else tour.on();
      }
      const { sign } = tour;
      tour.change();
      // Between the first steps and the rest it is said once they have chosen to go on.
      for (const words of [sign, tour.carryOn()]) if (words !== "") said.push(words);
    }
    expect(said).toEqual(STEPS.flatMap((step) => (step.sign === undefined ? [] : [step.sign])));
    expect(said).toHaveLength(5);
  });
});

describe("what passes a lesson", () => {
  it("is the thing it is about, and no other basket", () => {
    // Somebody who stops on the way and presses there would only shoot. The button waits until it says Dunk.
    const tour = begin("dunk");
    const near = (s: MatchState): number => Math.hypot(s.players[0]?.x ?? 0, HOOP_Z - Math.abs(s.players[0]?.z ?? 0));
    const stops = doing((s) => (near(s) > 5 ? packCommand(0, -7, false, 0, 0) : HOLD), true);
    const n = run(tour, (_, t) => t < 4, stops);
    expect(happened(n, EventType.Takeoff)).toBe(false);
    expect(tour.missed).toBe(false);
    expect(tour.cue?.does).toBe(Does.Drag);
    // And with the thumb down already it is one as soon as there is one to be had.
    run(tour, () => tour.match.state.players[0]?.act !== Act.Shoot, doing(() => packCommand(0, -7, true, 0, 0), true, true));
    expect(dunks(tour.match.state.players[0]?.kind ?? -1)).toBe(true);
  });

  it("asks for something of every skill there is", () => {
    const all: StepId[] = ["move", "shoot", "dunk", "pass", "steal", "block", "layup", "slam", "three", "cross", "fake", "guard", "switch", "rebound", "free", "stepback", "alleyoop", "fire", "spin", "round", "euro", "fade"];
    expect(TRIED.map((step) => step.id)).toEqual(all);
  });
});

describe("nobody gets stuck", () => {
  it("does not pass anybody who does nothing, and does not hurry them", () => {
    for (const step of TRIED) {
      const tour = begin(step.id);
      run(tour, (_, t) => {
        expect(tour.turn, step.id).not.toBe(Turn.Done);
        expect(tour.at).toBe(stepOf(step.id));
        return t < 15 && tour.turn === Turn.Yours;
      });
    }
  });

  it("sets the floor again whatever somebody has got up to on it", () => {
    let seed = 7;
    const random = (n: number): number => {
      seed = (Math.imul(seed, 48271) >>> 0) % 0x7fffffff;
      return seed % n;
    };
    for (const step of TRIED) {
      const tour = begin(step.id);
      const s = tour.match.state;
      let own = NEUTRAL;
      let next = 0;
      let idle = 0;
      let { scene } = tour;
      const who = {
        down: false,
        leaning: true,
        look: () => {
          if (next-- > 0) return;
          next = 12;
          own = packCommand(random(15) - 7, random(15) - 7, random(2) === 1, [0, 0, 1, -1, PASS][random(5)] ?? 0, 0);
          who.down = (own & (1 << 8)) !== 0;
        },
        command: () => {
          const now = own;
          own &= ~(3 << 9);
          return now;
        },
      };
      run(
        tour,
        (_, t) => {
          // The ball is dead, or gone from their hands with nobody after it.
          const dead = tour.turn === Turn.Yours && !tour.missed && (s.phase !== MatchPhase.Live || s.ballMode === BallMode.Dead) && s.phase !== MatchPhase.FreeThrow;
          idle = dead && scene === tour.scene ? idle + FRAME : 0;
          scene = tour.scene;
          expect(idle, `${step.id} came to a stop`).toBeLessThan(2);
          return t < 30 && tour.at === stepOf(step.id) && tour.turn !== Turn.Done;
        },
        who,
      );
    }
  });
});
