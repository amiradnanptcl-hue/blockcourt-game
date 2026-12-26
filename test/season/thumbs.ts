// Somebody's thumbs in a whole match, written down the way a phone does it, for tests of what a server makes of that.
import { InputRecord } from "../../src/sim/match/command";
import type { MatchState } from "../../src/sim/match/state";
import { type Played, rulesOf, seedOf } from "../../src/sim/season/played";
import { playInTeam, type TeamPerson } from "../match/teamPerson";

export const GOOD: TeamPerson = { spread: 6, late: 45, passes: true };

export function thumbsIn(match: Played, seed: number, person: TeamPerson = GOOD): { record: InputRecord; state: MatchState } {
  const record = new InputRecord(2);
  let at = 0;
  // It is told after each step, with the command that the step was made with.
  const state = playInTeam(rulesOf(match), seedOf(match, seed), person, (c) => record.set(0, at++, c.cmd[0] ?? 0));
  return { record, state };
}
