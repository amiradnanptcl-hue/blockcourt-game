// What the championship says of itself, on the home screen, on its own pages and after a match. Names of
// things follow the rule of the buttons (ui/labels.ts), and everything else is one short sentence.
import { fiveASide } from "../levels/fiveASide";
import { TEAMS } from "../levels/teams";
import { TEAM_IDS, type TeamId } from "../sim/match/teams";
import { champion, type Cup, CUPS, DAYS, type Fixture, nextMatch, out, placeOf, roundOf, Stage } from "./cup";
import { type Cups, easing, isOpen } from "./cupStore";
import type { Row } from "./table";

export const CUP_LABELS = ["Bronze Cup", "Silver Cup", "Gold Cup"] as const;
export const ROUND_LABELS = ["Day 1", "Day 2", "Day 3", "Semi-Finals", "Finals"] as const;
export const GROUP_LABELS = ["Group A", "Group B"] as const;
/** How it can end, from the first place down. The last is for whoever did not get past the group. */
export const PLACE_LABELS = ["Champions", "Second Place", "Third Place", "Fourth Place", "Out in the Groups"] as const;

const cupName = (rank: number): string => CUP_LABELS[rank] ?? CUP_LABELS[0];
const team = (id: TeamId): string => `the ${TEAMS[id].name}`;
const start = (line: string): string => line.charAt(0).toUpperCase() + line.slice(1);

/** One match by its name. */
export function matchName(f: Fixture): string {
  if (f.stage === Stage.Group) return ROUND_LABELS[f.round] ?? "";
  return f.stage === Stage.Semi ? "Semi-Final" : f.stage === Stage.Third ? "Third Place" : "Final";
}

/** Whether its page opens on the tables: for as long as the groups go on, and once more to see how the person's own ended. `was` is how it stood before the match they come from. */
export const groupsFirst = (cup: Cup, was: Cup | null): boolean => roundOf(was ?? cup) < DAYS;

/** On the button that begins it. */
export function playLabel(f: Fixture): string {
  if (f.stage === Stage.Group) return `Play ${matchName(f)}`;
  return f.stage === Stage.Third ? "Play for Third Place" : `Play the ${matchName(f)}`;
}

/** Who is to have a place in the knock-out that nobody has yet: the team named first, or the second. */
export function seat(f: Fixture, side: 0 | 1): string {
  if (f.stage === Stage.Third) return "Semi-Final Loser";
  if (f.stage === Stage.Final) return "Semi-Final Winner";
  const group = GROUP_LABELS[f.id % 2 === side ? 0 : 1];
  return `${side === 0 ? "1st" : "2nd"} in ${group}`;
}

/** A row of a table, for whoever has it read out. `at` counts from nought. */
export function rowLabel(row: Row, at: number): string {
  const by = row.scored - row.against;
  const lead = by === 0 ? "level" : by > 0 ? `${by} up` : `${-by} down`;
  return `${["1st", "2nd", "3rd", "4th"][at]}, ${TEAMS[row.team].name}: ${row.won} won, ${row.lost} lost, ${lead}, ${row.points} ${row.points === 1 ? "point" : "points"}`;
}

/** How many cups there are in the cabinet: one of each for every team. */
export const ALL_CUPS = CUPS.length * TEAM_IDS.length;
export const cupsWon = (s: Cups): number => s.won.reduce((n, teams) => n + teams.length, 0);
const yours = (n: number): string => `${n} of ${ALL_CUPS} cups ${n === 1 ? "is" : "are"} yours`;

/** Under the button that leads here, which is half as wide as a phone: what is next, or what there is to win. */
export function homeLine(s: Cups): string {
  const next = s.cup && nextMatch(s.cup);
  if (next) return `Next: ${matchName(next)}`;
  const n = cupsWon(s);
  return n > 0 ? `${n} of ${ALL_CUPS} cups won` : "Eight teams, one cup";
}

/** Under the cups on the shelf, of the one that is picked. */
export function pickLine(s: Cups, rank: number): string {
  if (!isOpen(s, rank)) return `Win the ${cupName(rank - 1)} to open this one`;
  const five = `Five matches on ${fiveASide[rank]?.name ?? ""}`;
  if (easing(s) > 0) return `${five}. The computer holds back a little this time`;
  if (rank + 1 < CUPS.length && !isOpen(s, rank + 1)) return `${five}. Win it to open the ${cupName(rank + 1)}`;
  return `${five}, each harder than the last`;
}

/** On the page after a match: what it was worth. `cup` is the championship with that match in it. */
export function afterLine(cup: Cup): string {
  const us = team(cup.team);
  const place = placeOf(cup, cup.team);
  if (place === 1) return start(`${us} win the ${cupName(cup.rank)}`);
  if (place > 0) return `${["", "", "Second", "Third", "Fourth"][place]} place for ${us}`;
  if (out(cup)) return start(`${us} are out of the ${cupName(cup.rank)}`);
  const next = nextMatch(cup);
  if (next?.stage === Stage.Semi) return start(`${us} are through to the semi-finals`);
  if (next?.stage === Stage.Final) return start(`${us} are in the final`);
  if (next?.stage === Stage.Third) return start(`${us} play for third place`);
  // Still in the groups: what the table has given them.
  return wonLast(cup) ? `Two points for ${us}` : `One point for ${us}`;
}

/** Whether the person won the last of their matches in the groups. */
function wonLast(cup: Cup): boolean {
  const round = roundOf(cup) - 1;
  const at = 4 * round;
  const day = cup.scores.slice(at, at + 4);
  const own = ownMatch(cup, round);
  const score = day[own.index];
  return score !== undefined && (own.first ? score[0] > score[1] : score[1] > score[0]);
}

/** Which match of a day in the groups is theirs, and whether they are named first in it. */
function ownMatch(cup: Cup, round: number): { index: number; first: boolean } {
  // The same draw with nothing played after that day begins: its next match is the one.
  const next = nextMatch({ ...cup, scores: cup.scores.slice(0, 4 * round) });
  return { index: next ? next.id - 4 * round : 0, first: next?.home === cup.team };
}

/** Over the page at the end of a championship. */
export function endTitle(cup: Cup): string {
  const place = placeOf(cup, cup.team);
  return PLACE_LABELS[place === 0 ? 4 : place - 1] ?? "";
}

/** And under it. */
export function endLine(s: Cups): string {
  const { cup } = s;
  if (!cup) return "";
  const first = champion(cup);
  if (first !== cup.team) return `${first ? start(team(first)) : ""} won it. The computer holds back a little next time`;
  if (cup.rank === CUPS.length - 1) return `Nobody plays better. ${yours(cupsWon(s))}`;
  // The first of its kind opens the next.
  return s.won[cup.rank]?.length === 1 ? `The ${cupName(cup.rank + 1)} is open` : yours(cupsWon(s));
}
