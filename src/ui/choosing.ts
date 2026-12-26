// Choosing the two teams of a match: which side is being chosen for, and what each has. The page that
// shows it is teamsPage.ts.
import type { Clubs } from "../levels/matchUp";
import { TEAM_IDS, type TeamId } from "../sim/match/teams";

export class Choosing {
  /** The person's own team, and then the computer's. They are never the same. */
  clubs: Clubs;
  /** Whose team a crest that is pressed now is for: 0 for the person's own, 1 for the computer's. */
  side: 0 | 1 = 0;

  constructor(clubs: Clubs) {
    this.clubs = clubs;
  }

  turn(side: 0 | 1): void {
    this.side = side;
  }

  /** Gives a team to the side that is being chosen. If the other has it, the two swap. False if it was there already. */
  pick(team: TeamId): boolean {
    const mine = this.clubs[this.side];
    if (team === mine) return false;
    const other = this.clubs[this.side === 0 ? 1 : 0];
    const left = team === other ? mine : other;
    this.clubs = this.side === 0 ? [team, left] : [left, team];
    return true;
  }

  /** Two teams at random, neither of them where it was. `chance` gives a number from 0 up to 1. */
  surprise(chance: () => number): void {
    const one = (not: readonly TeamId[]): TeamId => {
      const left = TEAM_IDS.filter((team) => !not.includes(team));
      return left[Math.floor(chance() * left.length)] as TeamId;
    };
    const [mine, theirs] = this.clubs;
    const own = one([mine]);
    this.clubs = [own, one([theirs, own])];
  }
}
