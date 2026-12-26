// What the page of the Demo offers at every turn: the two buttons, how what is said is lit, and what a thumb is to do.
import { describe, expect, it } from "vitest";
import { packCommand } from "../../src/sim/match/command";
import { attackSign, HOOP_Z } from "../../src/sim/match/court";
import { Does, Point } from "../../src/tour/script";
import { STEPS } from "../../src/tour/steps";
import { type Tour, Turn } from "../../src/tour/tour";
import { LABELS } from "../../src/ui/labels";
import { createCall, createOffer, keysFor, Leads, MODES, Mood, namesOn, offer, PAGES, Page, tell, Tone } from "../../src/ui/tourPage";
import { asTheRuleSays } from "../ui/rule";
import { begin, doing, Newcomer, nobody, open, run, stepOf, TRIED, tries } from "./watch";

function offered(tour: Tour): ReturnType<typeof createOffer> {
  const out = createOffer();
  offer(tour, out);
  return out;
}

describe("the buttons of the Demo", () => {
  it("keep quiet on somebody's own turn, where the thumbs are busy: shown again, or passed over", () => {
    for (const step of TRIED) expect(offered(begin(step.id)), step.id).toEqual({ tone: Tone.Yours, next: LABELS.skipStep, loud: false, back: LABELS.showMe });
  });

  it("are out of the way of whatever is being shown, but for whoever has seen enough of it", () => {
    for (const step of STEPS) if (step.next) expect(offered(open(step.id)), step.id).toEqual({ tone: Tone.Watch, next: LABELS.skipStep, loud: false, back: "" });
  });

  it("are those of what is coming while everybody goes back to their places", () => {
    const tour = open("shoot");
    run(tour, (_, t) => t < 1);
    tour.on();
    expect(tour.rewinding).toBe(true);
    expect(offered(tour)).toEqual({ tone: Tone.Yours, next: LABELS.skipStep, loud: false, back: LABELS.showMe });
    run(tour, () => tour.rewinding);
    tour.watch();
    expect(offered(tour)).toEqual({ tone: Tone.Watch, next: LABELS.skipStep, loud: false, back: "" });
  });

  it("have a word over them for whose turn it is", () => {
    expect(MODES[Tone.Watch]).toBe(LABELS.watch);
    expect(MODES[Tone.Yours]).toBe(LABELS.yourTurn);
    // Nothing is taken away from anybody for a miss: it is still theirs.
    expect(MODES[Tone.Tip]).toBe(LABELS.yourTurn);
    expect(MODES[Tone.Done]).toBe(LABELS.done);
  });

  it("lead on from what is only told, and back to the lesson before", () => {
    expect(offered(begin("score"))).toEqual({ tone: Tone.Watch, next: LABELS.next, loud: true, back: LABELS.back });
  });

  it("are not in the way while somebody is cheered, or reads why it did not come off", () => {
    const done = begin("switch");
    tries(done);
    expect(done.turn).toBe(Turn.Done);
    expect(offered(done)).toEqual({ tone: Tone.Done, next: "", loud: false, back: "" });
    const missed = begin("shoot");
    // Held for ever, the ball is let go far too late.
    run(missed, () => !missed.missed, doing(() => packCommand(0, 0, true, 0, 0), true));
    expect(offered(missed)).toEqual({ tone: Tone.Tip, next: "", loud: false, back: "" });
  });
});

describe("what is said beside the control", () => {
  /** Each thing a thumb is told to do, one after another. */
  const told = (id: Parameters<typeof begin>[0]): number[] => {
    const tour = begin(id);
    const out: number[] = [];
    run(
      tour,
      () => {
        if (tour.cue && out.at(-1) !== tour.cue.does) out.push(tour.cue.does);
        return tour.turn === Turn.Yours;
      },
      new Newcomer(0.3),
    );
    return out;
  };

  it("is one thing after another, in the order it is done", () => {
    expect(told("move")).toEqual([Does.Drag]);
    expect(told("shoot")).toEqual([Does.Hold, Does.LetGo]);
    expect(told("dunk")).toEqual([Does.Drag, Does.Hold, Does.LetGo]);
    expect(told("pass")).toEqual([Does.Drag, Does.Tap]);
    expect(told("cross")).toEqual([Does.Flick, Does.Drag]);
    expect(told("fake")).toEqual([Does.Tap, Does.Hold, Does.LetGo]);
    expect(told("switch")).toEqual([Does.Tap]);
    expect(told("block")).toEqual([Does.Hold, Does.LetGo]);
    expect(told("round")).toEqual([Does.Drag, Does.Hold, Does.Slide, Does.Hold, Does.LetGo]);
    // It is a matter of waiting for the ball to come down.
    expect(told("steal").slice(-2)).toEqual([Does.Wait, Does.Tap]);
    expect(told("rebound").slice(-2)).toEqual([Does.Wait, Does.Tap]);
  });
});

describe("the word beside the control", () => {
  const says = (tour: Tour, touch = true): ReturnType<typeof createCall> => {
    const out = createCall();
    tell(tour, touch, out);
    return out;
  };

  it("is what a thumb does with it, or a finger with its key", () => {
    expect(says(begin("shoot"))).toEqual({ word: "Hold", at: Point.Main, mood: Mood.Go });
    expect(says(begin("cross"))).toEqual({ word: "Flick", at: Point.Flick, mood: Mood.Go });
    expect(says(begin("cross"), false).word).toBe("Tap");
    expect(says(begin("move")).word).toBe("Drag");
    expect(says(begin("move"), false).word).toBe("Hold");
    expect(says(begin("switch"))).toEqual({ word: "Tap", at: Point.Second, mood: Mood.Go });
  });

  it("is said quietly while somebody else's thumbs are at it", () => {
    const tour = open("dunk");
    const said: string[] = [];
    run(tour, () => {
      const { word, mood } = says(tour);
      if (word !== "") expect(mood).toBe(Mood.Wait);
      if (word !== "" && said.at(-1) !== word) said.push(word);
      return !tour.rewinding;
    });
    expect(said).toEqual(["Drag", "Hold", "Let Go"]);
    expect(says(tour).word).toBe("");
    // Nobody is to press anything in what is only seen.
    const game = open("game");
    run(game, () => {
      if (game.step?.id !== "game") return false;
      expect(says(game).word).toBe("");
      return true;
    });
  });

  it("is loudest while time stands still for it", () => {
    const tour = begin("shoot");
    const who = new Newcomer(0.3);
    run(tour, () => tour.cue?.does !== Does.LetGo, who);
    expect(says(tour)).toEqual({ word: "Let Go", at: Point.Main, mood: Mood.Now });
  });

  it("is quiet when there is nothing to do but wait", () => {
    const tour = begin("steal");
    run(tour, () => tour.cue?.does !== Does.Wait, new Newcomer(0.2));
    expect(says(tour)).toEqual({ word: "Wait", at: Point.Main, mood: Mood.Wait });
  });

  it("says that they have got it while they run the way they should, and asks again once they stop", () => {
    const tour = begin("move");
    const runs = doing(() => packCommand(0, 0, false, 0, 0), false, true);
    run(tour, (_, t) => t < 0.3, runs);
    expect(says(tour)).toEqual({ word: "Drag", at: Point.Stick, mood: Mood.Good });
    run(tour, (_, t) => t < 1, nobody);
    expect(says(tour).mood).toBe(Mood.Go);
  });

  it("says so as well while they hold the button down, until it is time to let go", () => {
    for (const id of ["shoot", "block"] as const) {
      const tour = begin(id);
      expect(says(tour), id).toEqual({ word: "Hold", at: Point.Main, mood: Mood.Go });
      const moods: number[] = [];
      run(
        tour,
        () => {
          const { word, mood } = says(tour);
          if (word !== "" && moods.at(-1) !== mood) moods.push(mood);
          return tour.turn === Turn.Yours;
        },
        new Newcomer(0.3),
      );
      // Go, right so, now, and it is done.
      expect(moods.slice(0, 3), id).toEqual([Mood.Go, Mood.Good, Mood.Now]);
    }
  });

  it("is gone once there is nothing more to do", () => {
    const tour = begin("switch");
    tries(tour);
    expect(tour.turn).toBe(Turn.Done);
    expect(says(tour).word).toBe("");
    expect(says(begin("score")).word).toBe("");
  });
});

describe("the page with the list of lessons", () => {
  it("says so once somebody knows enough to play, and lets them choose", () => {
    const { head, go, out, goes, leaves } = PAGES[Page.Enough];
    expect([head, go, out]).toEqual([LABELS.enough, LABELS.play, LABELS.more]);
    expect([goes, leaves]).toEqual([Leads.Match, Leads.On]);
  });

  it("leads on from the middle of the Demo, and to a match from the end of it", () => {
    expect(PAGES[Page.List].goes).toBe(Leads.On);
    expect(PAGES[Page.List].leaves).toBe(Leads.Home);
    expect(PAGES[Page.Over].goes).toBe(Leads.Match);
    expect(PAGES[Page.Over].leaves).toBe(Leads.Home);
  });

  it("follows the rule for headings and buttons, and says anything more in a sentence", () => {
    for (const { head, note, go, out } of Object.values(PAGES)) {
      for (const words of [head, go, out]) expect(words).toBe(asTheRuleSays(words));
      expect(note).not.toMatch(/\.$/);
    }
  });
});

describe("the light to run to", () => {
  it("is where the lesson puts it, one after the other, and nowhere else", () => {
    const at = { x: 0, z: 0 };
    const tour = begin("move");
    const lights = STEPS[stepOf("move")]?.lights ?? [];
    const way = attackSign(tour.match.state.offence);
    const seen: number[] = [];
    run(
      tour,
      () => {
        if (tour.step?.id !== "move" || tour.turn !== Turn.Yours) return false;
        if (tour.light(at)) {
          const now = lights[tour.reached];
          expect(at.x).toBeCloseTo(-way * (now?.[0] ?? 99));
          expect(at.z).toBeCloseTo(way * (HOOP_Z - (now?.[1] ?? 99)));
          if (seen.at(-1) !== tour.reached) seen.push(tour.reached);
        } else expect(tour.reached).toBe(lights.length);
        return true;
      },
      new Newcomer(0.3),
    );
    expect(seen).toEqual([0, 1]);
    expect(begin("shoot").light(at)).toBe(false);
  });

  it("leads to where the first shot is taken from", () => {
    const last = STEPS[stepOf("move")]?.lights?.at(-1);
    const [, right, out] = STEPS[stepOf("shoot")]?.places[0] ?? [];
    expect(last).toEqual([right, out]);
  });
});

describe("the names on the court", () => {
  it("say who is who and where the ball has to go, before anything else is learnt", () => {
    const tags = (id: Parameters<typeof stepOf>[0]): number[] => (STEPS[stepOf(id)]?.tags ?? []).map(([point]) => point);
    expect(tags("game")).toEqual([Point.Me, Point.Ring]);
    expect(tags("move")).toContain(Point.Me);
    expect(tags("shoot")).toContain(Point.Ring);
    // The first time the other side has the ball.
    expect(tags("steal")).toEqual([Point.Me, Point.Rival]);
    for (const step of STEPS) expect(step.tags?.length ?? 0, step.id).toBeLessThanOrEqual(2);
  });

  it("follow the ball through the game that is only seen: who they are, and where to score once it is theirs", () => {
    const tour = open("game");
    const s = tour.match.state;
    const seen: number[][] = [];
    run(tour, () => {
      if (tour.step?.id !== "game") return false;
      const now = namesOn(tour).map(([point]) => point);
      if (String(seen.at(-1)) !== String(now)) seen.push(now);
      if (now.includes(Point.Ring)) expect(s.offence).toBe(0);
      return true;
    });
    // Once it is in there is nothing left to say about the ring.
    expect(seen).toEqual([[Point.Me], [Point.Me, Point.Ring], [Point.Me]]);
  });

  it("are out of the way as soon as it is the ball that matters", () => {
    const tour = begin("steal");
    const who = new Newcomer(0.2);
    expect(namesOn(tour)).toHaveLength(2);
    run(tour, () => tour.cue?.at === Point.Stick, who);
    // It is about to hit the floor, right where a name would be.
    expect(tour.cue?.at).toBe(Point.Main);
    expect(namesOn(tour)).toHaveLength(0);
  });

  it("stay for as long as the first thing is still to be done, and no longer", () => {
    const tour = begin("shoot");
    const who = new Newcomer(0.2);
    run(tour, () => tour.cue?.does !== Does.LetGo, who);
    expect(namesOn(tour)).toHaveLength(1);
    run(tour, () => tour.cue !== null, who);
    expect(namesOn(tour)).toHaveLength(0);
  });
});

describe("the keys that are lit", () => {
  const { up, left, down, right } = { up: 0, left: 1, down: 2, right: 3 };
  const lit = (r: number, u: number): number[] => {
    const out = [false, false, false, false];
    keysFor({ right: r, up: u }, out);
    return out.flatMap((on, i) => (on ? [i] : []));
  };

  it("are the ones that send a player that way", () => {
    expect(lit(0, 1)).toEqual([up]);
    expect(lit(-1, 0)).toEqual([left]);
    expect(lit(0, -1)).toEqual([down]);
    expect(lit(1, 0)).toEqual([right]);
    expect(lit(0.7, 0.7)).toEqual([up, right]);
    expect(lit(-0.7, -0.7)).toEqual([left, down]);
  });

  it("are the nearest, for a way no key goes", () => {
    expect(lit(0.2, 0.98)).toEqual([up]);
    expect(lit(0.94, 0.34)).toEqual([right]);
    // A stick half way over leans the same way.
    expect(lit(0.35, 0.35)).toEqual([up, right]);
  });

  it("are none while nobody is steering", () => {
    expect(lit(0, 0)).toEqual([]);
  });
});
