// Who is first in a group, by the rule basketball is played by the world over: points, then the matches
// between those who are level, and then the whole group.
import { describe, expect, it } from "vitest";
import { type Played, standings } from "../../src/cup/table";
import type { TeamId } from "../../src/sim/match/teams";

const FOUR: readonly TeamId[] = ["dragons", "riptide", "cobras", "voltage"];
const [A, B, C, D] = FOUR as [TeamId, TeamId, TeamId, TeamId];
const match = (home: TeamId, away: TeamId, mine: number, theirs: number): Played => ({ home, away, score: [mine, theirs] });
const order = (played: readonly Played[]): TeamId[] => standings(FOUR, played).map((row) => row.team);

describe("a table", () => {
  it("gives two points for a win and one for a loss, and counts what was scored", () => {
    const rows = standings(FOUR, [match(A, B, 12, 9), match(C, D, 8, 14)]);
    expect(rows.find((r) => r.team === A)).toEqual({ team: A, played: 1, won: 1, lost: 0, scored: 12, against: 9, points: 2 });
    expect(rows.find((r) => r.team === C)).toEqual({ team: C, played: 1, won: 0, lost: 1, scored: 8, against: 14, points: 1 });
  });

  it("stands as it was drawn until anybody has played", () => {
    expect(order([])).toEqual([...FOUR]);
  });

  it("puts more points first", () => {
    const all = [match(A, B, 9, 12), match(C, D, 14, 8), match(A, C, 7, 12), match(B, D, 9, 8), match(A, D, 10, 9), match(B, C, 12, 8)];
    expect(order(all)).toEqual([B, C, A, D]);
  });

  it("splits two who are level by the match between them, however many the other has scored", () => {
    // A and B have two wins each. A has by far the better scores, and B beat A.
    const all = [match(A, B, 9, 10), match(A, C, 30, 2), match(A, D, 30, 2), match(B, C, 10, 9), match(B, D, 8, 9), match(C, D, 12, 9)];
    // C and D are level as well, and C beat D.
    expect(order(all)).toEqual([B, A, C, D]);
  });

  it("splits three who beat one another by the points between the three of them, and leaves the fourth out of it", () => {
    const all = [
      match(A, B, 12, 10), // +2
      match(B, C, 15, 10), // +5
      match(C, A, 11, 10), // +1
      // All three beat D, and C by a mile, which is not to count.
      match(A, D, 10, 9),
      match(B, D, 10, 9),
      match(C, D, 40, 0),
    ];
    // Between them: A +1, B +3, C -4.
    expect(order(all)).toEqual([B, A, C, D]);
  });

  it("places three at once if the points between them tell all three apart, as at the Olympic Games of 2024", () => {
    // C lost to all of them there. A finished in front of B by the points, and B in front of D, although D had beaten B.
    const all = [match(A, D, 92, 80), match(B, A, 77, 71), match(D, B, 84, 77), match(C, A, 93, 83), match(C, B, 86, 79), match(C, D, 88, 85)];
    expect(order(all)).toEqual([C, A, B, D]);
  });

  it("starts from the beginning with those who are still level once one of three is placed", () => {
    // The first two are level on the difference between the three and on what they scored there, and the third is not: they are split by their own match.
    const level = [
      match(A, B, 14, 12), // A by 2
      match(B, C, 12, 10), // B by 2
      match(C, A, 12, 10), // C by 2
      match(A, D, 10, 9),
      match(B, D, 10, 9),
      match(C, D, 30, 9),
    ];
    // All are at nought. Scored between them: A 24, B 24, C 22. C is placed last by that, and A beat B.
    expect(order(level)).toEqual([A, B, C, D]);
  });

  it("looks at the whole group where the matches between them say nothing", () => {
    const all = [
      match(A, B, 12, 10),
      match(B, C, 12, 10),
      match(C, A, 12, 10),
      match(A, D, 10, 9), // +1
      match(B, D, 12, 9), // +3
      match(C, D, 11, 9), // +2
    ];
    expect(order(all)).toEqual([B, C, A, D]);
    // With B in front and the other two level there as well, those two are split by their own match.
    const two = [...all.slice(0, 3), match(A, D, 10, 9), match(B, D, 12, 9), match(C, D, 10, 9)];
    expect(order(two)).toEqual([B, C, A, D]);
  });

  it("goes by the draw when everything is level, so that it always comes out the same", () => {
    const all = [match(A, B, 12, 10), match(B, C, 12, 10), match(C, A, 12, 10), match(A, D, 10, 9), match(B, D, 10, 9), match(C, D, 10, 9)];
    expect(order(all)[0]).toBe(A);
    expect(order(all)[3]).toBe(D);
    expect(order(all)).toEqual(order(all));
  });

  it("works half way through, when not all have played one another", () => {
    // A and B have a win each and have not met: the difference in the whole group.
    expect(order([match(A, C, 12, 10), match(B, D, 15, 9)])).toEqual([B, A, C, D]);
  });
});
