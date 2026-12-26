// How a match is counted towards its two goals.
import { describe, expect, it } from "vitest";
import { goalsFor, type Goal, type GoalId, KINDS } from "../../src/goals/goals";
import { Tally } from "../../src/goals/tally";
import { EventType, type SimEvent } from "../../src/sim/events";
import { Kind } from "../../src/sim/finish";
import { Trick } from "../../src/sim/match/tricks";
import { HOT_STREAK } from "../../src/sim/shot";
import { Court } from "../match/harness";
import { FIVE_STILL } from "../match/rules";

const event = (type: number, strength: number, by: number): SimEvent => ({ type, x: 0, y: 0, z: 0, strength, by });
const goal = (id: GoalId, need = 1): Goal => ({ id, need, bit: KINDS[id].bit ?? 0 });

/** A court, a count of these goals on it, and a way to let somebody score. It says which of them that has brought further: 1 the first, 2 the second, 3 both. */
function counting(...goals: [Goal, Goal]): { c: Court; tally: Tally; scores: (by: number, kind: number, points?: number) => number; does: (type: number, strength: number, by: number) => number } {
  const c = Court.live(FIVE_STILL);
  const tally = new Tally(goals);
  const does = (type: number, strength: number, by: number): number => tally.onEvent(event(type, strength, by), c.s);
  return {
    c,
    tally,
    does,
    scores: (by, kind, points = 2) => {
      c.player(by).kind = kind as Kind;
      c.s.last.by = by;
      c.s.last.team = c.player(by).team;
      return does(EventType.Score, points, by);
    },
  };
}

describe("counting towards the goals of a match", () => {
  it("counts dunks, threes, lay-ups and baskets of the person's own team, and nobody else's", () => {
    const { tally, scores } = counting(goal("dunk", 2), goal("three", 2));
    expect(scores(1, Kind.Dunk)).toBe(1);
    expect(scores(7, Kind.Dunk)).toBe(0);
    expect(scores(1, Kind.Jumper, 3)).toBe(2);
    expect(tally.rows.map((r) => [r.have, r.done])).toEqual([[1, false], [1, false]]);
    expect(scores(2, Kind.Slam)).toBe(1);
    expect(tally.rows[0]!.done).toBe(true);
    expect(tally.won).toBe(1);
    // More of it than it takes is not said again.
    expect(scores(2, Kind.Dunk)).toBe(0);
    expect(tally.rows[0]!.have).toBe(2);
  });

  it("does not take a free throw for a basket", () => {
    const { scores } = counting(goal("basket", 3), goal("steal"));
    expect(scores(0, Kind.Jumper, 1)).toBe(0);
    expect(scores(0, Kind.Jumper, 2)).toBe(1);
  });

  it("counts one basket towards both where it is both", () => {
    const { tally, scores } = counting(goal("basket", 3), goal("layup"));
    expect(scores(0, Kind.Layup)).toBe(3);
    expect(tally.rows.map((r) => r.have)).toEqual([1, 1]);
  });

  it("knows a basket by the move it came from, if that was not long before", () => {
    for (const [id, trick] of [["back", Trick.Back], ["lob", Trick.Lob], ["spin", Trick.Spin], ["round", Trick.Round], ["euro", Trick.Euro], ["fade", Trick.Fade]] as const) {
      const { c, tally, does, scores } = counting(goal(id), goal("steal"));
      does(EventType.Trick, trick, 1);
      expect(scores(2, Kind.Jumper), `${id} by somebody else`).toBe(0);
      c.s.tick += 1000;
      expect(scores(1, Kind.Jumper), `${id} long ago`).toBe(0);
      does(EventType.Trick, trick, 1);
      c.s.tick += 200;
      expect(scores(1, Kind.Jumper), id).toBe(1);
      expect(tally.rows[0]!.done).toBe(true);
    }
  });

  it("counts a basket off a pass, when whoever caught it scored with it", () => {
    const { c, does, scores } = counting(goal("assist"), goal("steal"));
    does(EventType.Catch, 0, 3);
    expect(scores(2, Kind.Jumper)).toBe(0);
    does(EventType.Catch, 0, 3);
    c.s.tick += 1200;
    expect(scores(3, Kind.Jumper)).toBe(0);
    does(EventType.Catch, 0, 3);
    c.s.tick += 240;
    expect(scores(3, Kind.Jumper)).toBe(1);
  });

  it("counts three in a row from what the match keeps", () => {
    const { c, scores } = counting(goal("fire"), goal("steal"));
    c.s.run[0] = HOT_STREAK - 1;
    expect(scores(1, Kind.Jumper)).toBe(0);
    c.s.run[0] = HOT_STREAK;
    expect(scores(1, Kind.Jumper)).toBe(1);
  });

  it("counts steals, blocks, rebounds, passes and perfect releases as the page after the match does", () => {
    for (const [id, stat] of [["steal", "steals"], ["block", "blocks"], ["rebound", "rebounds"], ["pass", "passes"], ["gold", "perfects"]] as const) {
      const { c, tally } = counting(goal(id, 2), goal("dunk"));
      expect(tally.look(c.s)).toBe(0);
      c.s.stats[1]![stat] = 5;
      expect(tally.look(c.s), `${id} by the others`).toBe(0);
      c.s.stats[0]![stat] = 1;
      expect(tally.look(c.s), id).toBe(1);
      expect(tally.look(c.s), `${id} again`).toBe(0);
      c.s.stats[0]![stat] = 4;
      expect(tally.look(c.s)).toBe(1);
      expect(tally.rows[0]).toMatchObject({ have: 2, done: true });
    }
  });

  it("can be done, each of them, by somebody who is at it for a whole match", () => {
    // Every goal there is belongs to something that is counted.
    for (const size of [1, 5]) for (let n = 0; n < 80; n++) for (const g of goalsFor(n, size, 2)) expect(Tally.counts(g.id), g.id).toBe(true);
  });
});
