// What the Demo shows has to be true: every skill really comes off on the court, by the match's own rules
// and through the same two thumbs a person has.
import { describe, expect, it } from "vitest";
import { Kind } from "../../src/sim/finish";
import { attackSign } from "../../src/sim/match/court";
import { MatchPhase, Play } from "../../src/sim/match/state";
import { Grade } from "../../src/sim/shot";
import { STEPS, type StepId } from "../../src/tour/steps";
import { Main } from "../../src/ui/actions";
import { begin, EventType, first, happened, open, run, watch } from "./watch";

describe("what is shown before anything else", () => {
  it("is the game: the other side comes at one basket, the ball is taken off them, and they are beaten to the other", () => {
    const n = watch("game");
    const s = n.end;
    const order = n.events.filter((e) => e.type === EventType.Steal || e.type === EventType.Score);
    expect(order.map((e) => [e.type, e.by])).toEqual([
      [EventType.Steal, 0],
      [EventType.Score, 0],
    ]);
    expect(s.players[0]?.kind).toBe(Kind.Dunk);
    expect(s.score).toEqual([2, 0]);
    expect(happened(n, EventType.Foul)).toBe(false);
    // From one end of the court to the other, in less time than it takes to read about it.
    expect(n.seconds).toBeLessThan(6);
  });

  it("has everybody on the floor at it", () => {
    const tour = open("game");
    const s = tour.match.state;
    const from = s.players.map((p) => p.z);
    run(tour, () => tour.step?.id === "game" && !tour.leaving && tour.row < 3);
    // They have all run to the other end with the two of them, and nobody has been left standing.
    for (let i = 0; i < s.players.length; i++) expect(Math.abs((s.players[i]?.z ?? 0) - (from[i] ?? 0)), `player ${i}`).toBeGreaterThan(5);
  });

  it("has nobody run right behind the player it is about, where all there is to see would be a rival's back", () => {
    const tour = open("game");
    const s = tour.match.state;
    let since = 0;
    run(tour, () => {
      const me = s.players[0];
      if (!me || s.offence !== 0) return true;
      // They look from behind whoever has the ball, and from so high up that somebody further off than this hides nothing.
      const way = attackSign(0);
      if (++since > 40)
        for (const p of s.players) {
          const behind = way * (me.z - p.z);
          if (p === me || behind < 0 || behind > 3) continue;
          expect(Math.abs(p.x - me.x), `${since} pictures after the steal, ${behind.toFixed(1)} m behind`).toBeGreaterThan(0.9);
        }
      return tour.step?.id === "game" && tour.row < 3;
    });
    expect(since).toBeGreaterThan(100);
  });

  it("does not hang by a thread: it is the same whenever it comes in a match", () => {
    for (const later of [0, 1, 7, 13, 60, 777]) {
      const tour = open("game");
      tour.match.state.tick += later;
      tour.go(0);
      run(tour, () => tour.step?.id === "game" && tour.row < 3);
      expect(tour.match.state.score, `${later} steps later`).toEqual([2, 0]);
      expect(tour.match.state.players[0]?.kind, `${later} steps later`).toBe(Kind.Dunk);
    }
  });
});

describe("what is shown in attack", () => {
  it("runs to each of the lights", () => {
    const { tour, lights } = watch("move");
    expect(lights).toBe(tour.lights);
    expect(tour.lights).toBeGreaterThan(1);
  });

  it("shoots from a few metres out, perfectly timed, and scores two", () => {
    const n = watch("shoot");
    const s = n.end;
    expect(happened(n, EventType.Score)).toBe(true);
    expect(s.last.grade).toBe(Grade.Perfect);
    expect(s.players[0]?.kind).toBe(Kind.Jumper);
    expect(s.score).toEqual([2, 0]);
  });

  it("lays it up past somebody who is in the way", () => {
    const n = watch("layup");
    expect(n.buttons).toContain(Main.Layup);
    expect(n.end.players[0]?.kind).toBe(Kind.Layup);
    expect(n.end.score).toEqual([2, 0]);
  });

  it("dunks with a clear way to the ring", () => {
    const n = watch("dunk");
    expect(n.buttons).toContain(Main.Dunk);
    expect(n.end.players[0]?.kind).toBe(Kind.Dunk);
    expect(n.end.score).toEqual([2, 0]);
  });

  it("slams it with both hands from under the ring", () => {
    const n = watch("slam");
    expect(n.end.players[0]?.kind).toBe(Kind.Slam);
    expect(n.end.score).toEqual([2, 0]);
  });

  it("runs in from too far, past a long shot, to a three from behind the line", () => {
    const n = watch("three");
    const far = n.buttons.indexOf(Main.Far);
    const long = n.buttons.indexOf(Main.Long);
    const shoot = n.buttons.indexOf(Main.Shoot);
    expect(far).toBeGreaterThanOrEqual(0);
    expect(long).toBeGreaterThan(far);
    expect(shoot).toBeGreaterThan(long);
    expect(n.end.score).toEqual([3, 0]);
  });

  it("passes to the team-mate the stick points at, who has the ball from then on", () => {
    const n = watch("pass");
    const caught = n.events.find((e) => e.type === EventType.Catch);
    expect(happened(n, EventType.Pass, 0)).toBe(true);
    expect(caught?.by).toBeGreaterThan(0);
    expect(caught?.by).toBeLessThan(5);
    expect(n.end.control[0]).toBe(caught?.by);
    expect(happened(n, EventType.Steal)).toBe(false);
  });

  it("steps past a defender with a flick, and leaves them behind", () => {
    const n = watch("cross");
    const s = n.end;
    expect(happened(n, EventType.Cross, 0)).toBe(true);
    // Nearer to the ring than whoever stood in front, with the ball still in hand.
    expect(s.players[0]?.z ?? 0).toBeLessThan(s.players[5]?.z ?? 0);
    expect(happened(n, EventType.Steal)).toBe(false);
  });

  it("fakes a shot, has the defender jump at nothing, and scores past them", () => {
    const n = watch("fake");
    expect(happened(n, EventType.Fake, 0)).toBe(true);
    expect(happened(n, EventType.Leap, 5)).toBe(true);
    // They are on the way up by the time the ball has come down again.
    expect(Math.abs(first(n, EventType.Leap) - first(n, EventType.Fake))).toBeLessThan(24);
    expect(happened(n, EventType.Block)).toBe(false);
    expect(n.end.score).toEqual([2, 0]);
  });
});

describe("what is shown in defence", () => {
  it("stays in front with hands up, and the shot is spoiled", () => {
    const n = watch("guard");
    const s = n.end;
    const shot = n.events.find((e) => e.type === EventType.Release);
    expect(shot?.by).toBe(5);
    expect(s.last.contest).toBeGreaterThan(0.5);
    expect(happened(n, EventType.Score)).toBe(false);
    expect(s.score).toEqual([0, 0]);
    expect(happened(n, EventType.Foul)).toBe(false);
  });

  it("switches to the team-mate nearest the ball", () => {
    const n = watch("switch");
    const s = n.end;
    const own = s.control[0] ?? -1;
    expect(own).toBeGreaterThan(0);
    const from = (i: number): number => Math.hypot((s.players[i]?.x ?? 0) - s.ball.x, (s.players[i]?.z ?? 0) - s.ball.z);
    for (let i = 0; i < 5; i++) expect(from(own)).toBeLessThanOrEqual(from(i) + 1e-9);
  });

  it("steals the ball as it hits the floor, with no foul", () => {
    const n = watch("steal");
    expect(happened(n, EventType.Steal, 0)).toBe(true);
    expect(happened(n, EventType.Foul)).toBe(false);
    expect(n.end.offence).toBe(0);
  });

  it("blocks a jump shot, with no foul", () => {
    const n = watch("block");
    expect(happened(n, EventType.Block, 0)).toBe(true);
    expect(happened(n, EventType.Foul)).toBe(false);
    expect(n.end.score).toEqual([0, 0]);
  });

  it("jumps for a miss and comes down with it", () => {
    const n = watch("rebound");
    expect(happened(n, EventType.Miss)).toBe(true);
    expect(n.buttons).toContain(Main.Jump);
    expect(happened(n, EventType.Leap, 0)).toBe(true);
    expect(happened(n, EventType.Pickup, 0)).toBe(true);
    expect(n.end.last.kind).toBe(Play.Rebound);
  });
});

describe("what is shown of the rules", () => {
  it("gives a foul away by reaching while the ball is in the hand", () => {
    const n = watch("foul");
    expect(happened(n, EventType.Reach, 0)).toBe(true);
    expect(happened(n, EventType.Foul, 0)).toBe(true);
    expect(n.end.fouls[0]).toBe(1);
  });

  it("makes a free throw, worth one", () => {
    expect(begin("free").match.state.phase).toBe(MatchPhase.FreeThrow);
    const n = watch("free");
    expect(happened(n, EventType.Score)).toBe(true);
    expect(n.end.score).toEqual([1, 0]);
  });
});

describe("every showing", () => {
  /** How a showing goes that begins so many steps later in the match: whether it comes off, and how many steps of the match that takes. */
  const shown = (id: StepId, later: number, frame: number): { row: number; steps: number } => {
    const tour = open(id);
    const s = tour.match.state;
    s.tick += later;
    tour.go(tour.at);
    const from = s.tick;
    const { at } = tour;
    run(tour, () => tour.at === at && !tour.past && !tour.leaving, undefined, frame);
    return { row: tour.row, steps: s.tick - from };
  };

  it("comes off whenever it comes in a match", () => {
    for (const step of STEPS) {
      if (!step.next) continue;
      for (const later of [1, 7, 60, 777]) expect(shown(step.id, later, 1 / 60).row, `${step.id}, ${later} steps later`).toBe(step.rows.length);
    }
  });

  it("is the very same on a slow phone and on a fast one", () => {
    for (const step of STEPS) {
      if (!step.next) continue;
      const as = shown(step.id, 0, 1 / 60);
      for (const rate of [120, 40, 24]) {
        const { row, steps } = shown(step.id, 0, 1 / rate);
        expect(row, `${step.id} at ${rate} pictures a second`).toBe(step.rows.length);
        // Seen at the next picture, which may be a few steps on.
        expect(Math.abs(steps - as.steps), `${step.id} at ${rate} pictures a second`).toBeLessThanOrEqual(6);
      }
    }
  });
});

describe("the whole of it", () => {
  it("shows every word the button can say and every way of putting the ball up", () => {
    const said = new Set<number>();
    const kinds = new Set<number>();
    for (const step of STEPS) {
      const n = watch(step.id);
      for (const word of n.buttons) said.add(word);
      for (const e of n.events) if (e.type === EventType.Release && e.by === 0) kinds.add(n.end.players[0]?.kind ?? -1);
    }
    for (const [name, word] of Object.entries(Main)) if (word !== Main.None) expect(said, `The button never says ${name}`).toContain(word);
    // A dunk that falls short is one gone wrong, and no way of scoring.
    for (const [name, kind] of Object.entries(Kind)) if (kind !== Kind.Short) expect(kinds, `Nobody shows a ${name}`).toContain(kind);
  });

  it("is the same each time it is shown", () => {
    for (const id of ["shoot", "block", "rebound"] as const) {
      const a = watch(id);
      const b = watch(id);
      expect(b.events).toEqual(a.events);
    }
  });
});
