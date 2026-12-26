// The last part of the Demo: the moves that open as somebody plays, each done once with their own thumbs.
import { describe, expect, it } from "vitest";
import { createPointing, pointAt } from "../../src/tour/pointing";
import { NEW_MOVES } from "../../src/progress/moves";
import { Kind } from "../../src/sim/finish";
import { NEUTRAL, packCommand } from "../../src/sim/match/command";
import { HOOP_Z } from "../../src/sim/match/court";
import { Act, type MatchState } from "../../src/sim/match/state";
import { onFire, Trick } from "../../src/sim/match/tricks";
import { Does, Point, Way } from "../../src/tour/script";
import { Part, STEPS, type StepId, TIPS } from "../../src/tour/steps";
import { Tour, Turn } from "../../src/tour/tour";
import { Page, restPage } from "../../src/ui/tourPage";
import { begin, doing, EventType, FRAME, happened, Newcomer, nobody, type Notes, open, run, stepOf, tries, watch } from "./watch";

const MOVES = STEPS.filter((step) => step.part === Part.Moves);
const HOLD = packCommand(0, 0, true, 0, 0);

/** Who did which of the tricks, in order. */
const tricks = (n: Notes): [trick: number, by: number][] => n.events.filter((e) => e.type === EventType.Trick).map((e) => [e.strength, e.by]);
const depth = (s: MatchState, i: number): number => HOOP_Z - Math.abs(s.players[i]?.z ?? 0);
const apart = (s: MatchState, i: number, k: number): number => Math.hypot((s.players[i]?.x ?? 0) - (s.players[k]?.x ?? 0), (s.players[i]?.z ?? 0) - (s.players[k]?.z ?? 0));
const over = (tour: Tour): void => void run(tour, () => tour.turn === Turn.Done);

describe("the lessons of the new moves", () => {
  it("are one for each, under its own name, in the order they open", () => {
    expect(MOVES.map((step) => [step.id, step.title])).toEqual(NEW_MOVES.map((move) => [move.lesson, move.title]));
  });

  it("have the move open that they are about and no other, and no other lesson has one", () => {
    for (const step of STEPS) {
      const move = NEW_MOVES.find((m) => m.lesson === step.id);
      for (const tour of [open(step.id), begin(step.id)]) expect([...tour.match.state.open], step.id).toEqual([move?.bit ?? 0, 0]);
    }
  });
});

describe("what is shown of the new moves", () => {
  it("hops back from whoever is close, and scores with nobody near", () => {
    const n = watch("stepback");
    const s = n.end;
    expect(tricks(n)).toEqual([[Trick.Back, 0]]);
    expect(s.players[0]?.kind).toBe(Kind.Jumper);
    expect(apart(begin("stepback").match.state, 0, 5)).toBeLessThan(1.4);
    expect(apart(s, 0, 5)).toBeGreaterThan(2.2);
    expect(s.last.contest).toBeLessThan(0.2);
    expect(s.score[0]).toBeGreaterThan(0);
  });

  it("throws it up over a defender to a team-mate, who is the one they are from then on, and dunks it", () => {
    const n = watch("alleyoop");
    const s = n.end;
    expect(happened(n, EventType.Pass, 0)).toBe(true);
    expect(tricks(n)).toEqual([[Trick.Lob, 1]]);
    expect(s.control[0]).toBe(1);
    expect(s.players[1]?.kind).toBe(Kind.Dunk);
    expect(happened(n, EventType.Steal)).toBe(false);
    expect(s.score).toEqual([2, 0]);
  });

  it("has the ball burning from the first moment, and makes a three with it", () => {
    expect(onFire(begin("fire").match.state, 0)).toBe(true);
    const n = watch("fire");
    expect(n.end.score).toEqual([3, 0]);
    expect(onFire(n.end, 0)).toBe(true);
  });

  it("spins round a defender on the run, and leaves them behind", () => {
    const n = watch("spin");
    const s = n.end;
    expect(tricks(n)).toEqual([[Trick.Spin, 0]]);
    expect(depth(s, 0)).toBeLessThan(depth(s, 5) - 0.2);
    expect(happened(n, EventType.Steal)).toBe(false);
  });

  it("turns all the way round in the air and dunks it", () => {
    const n = watch("round");
    expect(tricks(n)).toEqual([[Trick.Round, 0]]);
    expect(n.end.players[0]?.kind).toBe(Kind.Dunk);
    expect(n.end.score).toEqual([2, 0]);
  });

  it("goes wide of a defender on the way up to a lay-up", () => {
    const n = watch("euro");
    expect(tricks(n)).toEqual([[Trick.Euro, 0]]);
    expect(n.end.players[0]?.kind).toBe(Kind.Layup);
    expect(happened(n, EventType.Block)).toBe(false);
    expect(happened(n, EventType.Foul)).toBe(false);
    expect(n.end.score).toEqual([2, 0]);
  });

  it("falls away from a defender with their hands up, and scores over them", () => {
    const n = watch("fade");
    const s = n.end;
    expect(tricks(n)).toEqual([[Trick.Fade, 0]]);
    expect(s.players[0]?.kind).toBe(Kind.Jumper);
    expect(s.score).toEqual([2, 0]);
    expect(happened(n, EventType.Block)).toBe(false);
  });
});

describe("what passes one of them", () => {
  /** Holds until so many steps into the shot. */
  const shoots = (steps: number): ReturnType<typeof doing> =>
    doing((s) => ((s.players[0]?.t ?? 0) >= steps && s.players[0]?.act === Act.Shoot ? NEUTRAL : HOLD), true);

  it("is the move, and no other way of scoring", () => {
    // Somebody who takes no notice of the flick: with nothing to do for the button, it does nothing.
    const straight = begin("stepback");
    const n = run(straight, (_, t) => t < 3 && straight.turn === Turn.Yours, shoots(66));
    expect(straight.turn).toBe(Turn.Yours);
    expect(happened(n, EventType.Release)).toBe(false);
    // One who dunks it with no turn in it has only done what they could do already.
    for (const [id, tip] of [
      ["round", TIPS.plain],
      ["euro", TIPS.plain],
    ] as const) {
      const tour = begin(id);
      const who = new Newcomer(0.2);
      const { look } = who;
      who.look = (t, ms) => {
        if (t.cue?.does !== Does.Slide) look.call(who, t, ms);
      };
      run(tour, () => tour.turn === Turn.Yours && !tour.missed, who);
      expect(tour.turn, id).toBe(Turn.Yours);
      expect(tour.tip, id).toEqual(tip);
      expect(happened(run(tour, () => tour.missed, nobody), EventType.Foul), id).toBe(false);
    }
  });

  it("is a spin on the way past: whoever only runs round them is told what to do on the way", () => {
    const tour = begin("spin");
    const wide = doing((s) => packCommand(depth(s, 0) > 7 ? -7 : 0, -7, false, 0, 0), false, true);
    run(tour, (_, t) => t < 12 && tour.turn === Turn.Yours && !tour.missed, wide);
    expect(tour.turn).toBe(Turn.Yours);
    expect(tour.tip).toEqual(TIPS.spin);
  });

  it("is a ball thrown down as it gets there, and why it was not is said in the same breath", () => {
    const tour = begin("alleyoop");
    const who = new Newcomer(0.3);
    run(tour, () => tour.cue?.at === Point.Second, who);
    // Nobody taps again, and the ball is let go far too late.
    run(tour, () => tour.turn === Turn.Yours && !tour.missed, nobody);
    expect(tour.turn).toBe(Turn.Yours);
    expect(tour.tip).toEqual(TIPS.lobLate);
  });
});

describe("the thumb in them", () => {
  /** What there is to do, one thing after another, and which way. */
  const told = (id: StepId): [does: number, way: number | undefined][] => {
    const tour = begin(id);
    const out: [number, number | undefined][] = [];
    run(
      tour,
      () => {
        const { cue } = tour;
        const last = out.at(-1);
        if (cue && (last?.[0] !== cue.does || last[1] !== cue.way)) out.push([cue.does, cue.way]);
        return tour.turn === Turn.Yours;
      },
      new Newcomer(0.3),
    );
    return out;
  };

  it("has one thing to do after another, and is told which way", () => {
    expect(told("stepback")).toEqual([
      [Does.Flick, Way.Down],
      [Does.Hold, undefined],
      [Does.LetGo, undefined],
    ]);
    expect(told("spin")).toEqual([
      [Does.Drag, undefined],
      [Does.Flick, Way.Up],
      [Does.Drag, undefined],
    ]);
    expect(told("alleyoop")).toEqual([
      [Does.Tap, undefined],
      [Does.Wait, undefined],
      [Does.Tap, undefined],
    ]);
    for (const id of ["round", "euro"] as const) {
      const all = told(id);
      expect(all.map(([does]) => does), id).toEqual([Does.Drag, Does.Hold, Does.Slide, Does.Hold, Does.LetGo]);
      expect([Way.Left, Way.Right], id).toContain(all[2]?.[1]);
    }
    expect(told("fade").map(([does]) => does)).toEqual([Does.Hold, Does.Drag, Does.Hold, Does.LetGo]);
  });

  it("has all the time it needs for the part of it that is over in a moment", () => {
    for (const [id, does] of [
      ["spin", Does.Flick],
      ["round", Does.Slide],
      ["euro", Does.Slide],
      ["alleyoop", Does.Tap],
      ["fade", Does.Drag],
    ] as const) {
      const tour = begin(id);
      run(tour, () => tour.cue?.does !== does, new Newcomer(0.2));
      // They look for it for three seconds, and it is still there to be done.
      let going = NEUTRAL;
      const { down } = { down: tour.match.state.players[0]?.act === Act.Shoot };
      if (down) going = HOLD;
      if (id === "spin") going = packCommand(0, -7, false, 0, 0);
      run(tour, (_, t) => t < 3, doing(() => going, down, id === "spin"));
      expect(tour.cue?.does, id).toBe(does);
      tries(tour, 0.1);
      expect(tour.turn, `${id}: ${String(tour.tip)}`).toBe(Turn.Done);
    }
  });

  it("may take its time over a flick, and is not a press for that", () => {
    const slow = (id: StepId): boolean => begin(id).unhurried;
    expect(slow("cross")).toBe(true);
    expect(slow("stepback")).toBe(true);
    expect(slow("shoot")).toBe(false);
    expect(slow("dunk")).toBe(false);
    const tour = begin("round");
    run(tour, () => tour.cue?.does !== Does.Slide, new Newcomer(0.2));
    // It is down already, and slides from where it is.
    expect(tour.unhurried).toBe(false);
  });
});

describe("the hands in them", () => {
  /** Every way the right hand has flicked, and whether it was down on the glass as it did. */
  const flicks = (id: StepId, shown: boolean): { way: number; down: boolean }[] => {
    const tour = shown ? open(id) : begin(id);
    const at = createPointing();
    const out: { way: number; down: boolean }[] = [];
    const does = id === "round" || id === "euro" ? Does.Slide : Does.Flick;
    if (!shown) run(tour, () => tour.cue?.does !== does, new Newcomer(0.2));
    run(
      tour,
      (_, t) => {
        pointAt(tour, at);
        if (at.flick !== 0) out.push({ way: at.flick, down: at.down });
        return shown ? !tour.rewinding : t < 2;
      },
      // The thumb that is to slide is down on the button already.
      !shown && does === Does.Slide ? doing(() => HOLD, true) : nobody,
    );
    return out;
  };

  it("flick the way the thumb has to go, and slide without leaving the button", () => {
    for (const shown of [true, false]) {
      for (const [id, way] of [
        ["stepback", Way.Down],
        ["spin", Way.Up],
      ] as const) {
        const all = flicks(id, shown);
        expect(all.length, id).toBeGreaterThanOrEqual(1);
        for (const f of all) expect(f, `${id}, ${shown ? "shown" : "their own go"}`).toEqual({ way, down: false });
      }
      for (const id of ["round", "euro"] as const) {
        const all = flicks(id, shown);
        expect(all.length, id).toBeGreaterThanOrEqual(1);
        for (const f of all) {
          expect([Way.Left, Way.Right], id).toContain(f.way);
          expect(f.down, id).toBe(true);
        }
      }
    }
  });

  it("are both at work where a stick is pulled with the button down", () => {
    for (const shown of [true, false]) {
      const tour = shown ? open("fade") : begin("fade");
      const at = createPointing();
      let both = 0;
      let back = 0;
      run(
        tour,
        (_, t) => {
          pointAt(tour, at);
          if (at.left && at.right === Point.Main && at.down) both += FRAME;
          if (at.left && at.drag) back = Math.min(back, at.lean.up);
          return t < (shown ? 6 : 3) && !(shown && tour.rewinding);
        },
        // They hold the button, and have not seen that there is a stick to pull as well.
        shown ? nobody : doing(() => HOLD, true),
      );
      expect(both, shown ? "shown" : "their own go").toBeGreaterThan(0.1);
      expect(back).toBeLessThan(-0.8);
    }
  });
});

describe("the way there and back", () => {
  it("rests between the rules and the new moves: that is the whole game, and the rest opens in time", () => {
    const tour = begin("free");
    tries(tour);
    over(tour);
    expect(tour.step?.part).toBe(Part.Moves);
    expect(tour.rests).toBe(true);
    expect(restPage(tour)).toBe(Page.Whole);
    expect(tour.carryOn()).toBe("New Moves");
    const first = begin("block");
    first.on();
    first.change();
    expect(first.rests).toBe(true);
    expect(restPage(first)).toBe(Page.Enough);
  });

  it("goes on from one to the next for whoever is going through them all", () => {
    const tour = begin("stepback");
    tries(tour);
    over(tour);
    expect(tour.step?.id).toBe("alleyoop");
    expect(tour.rests).toBe(false);
  });

  it("leads back to the game for whoever came for one of them", () => {
    for (const move of NEW_MOVES) {
      const tour = new Tour();
      tour.go(stepOf(move.lesson as StepId), true);
      run(tour, () => tour.turn === Turn.Watch);
      // To see it once more is not to have had enough of it.
      tour.watch();
      run(tour, () => tour.rewinding || tour.turn === Turn.Watch);
      expect(tour.rests, move.lesson).toBe(false);
      tries(tour);
      expect(tour.turn, move.lesson).toBe(Turn.Done);
      over(tour);
      expect(tour.rests || tour.over, move.lesson).toBe(true);
      expect(restPage(tour), move.lesson).toBe(Page.Learnt);
    }
    // The next time they come for all of it.
    const tour = new Tour();
    tour.go(stepOf("spin"), true);
    tour.go(stepOf("spin"));
    tour.on();
    run(tour, () => tour.turn === Turn.Watch);
    tour.on();
    tour.change();
    expect(tour.rests).toBe(false);
    tour.go(STEPS.length);
    expect(restPage(tour)).toBe(Page.Over);
  });
});
