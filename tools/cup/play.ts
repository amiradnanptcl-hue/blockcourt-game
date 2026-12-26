// Plays matches between two computer teams that are as good as each other, and prints how they came out.
// tools/cup-scores.mjs builds this and runs several at once: which cup, the first seed, and how many.
import { fiveASide, teamRules } from "../../src/levels/fiveASide";
import { STEPS } from "../../src/levels/steps";
import { Match } from "../../src/sim/match/match";
import { MatchPhase } from "../../src/sim/match/state";

const [rank, first, count] = process.argv.slice(2).map(Number) as [number, number, number];
/** As good as the computer is in the middle of the level this cup is played at. */
const skill = fiveASide[rank]?.steps[STEPS >> 1]?.skills[1];
if (!skill) throw new Error(`No cup ${rank}`);
const rules = { ...teamRules(skill), skills: [skill, skill], mates: [skill, skill], guide: 0 };

const scores: string[] = [];
for (let seed = first; seed < first + count; seed++) {
  const match = new Match(seed, rules);
  while (match.state.phase !== MatchPhase.Over) {
    match.step();
    match.events.count = 0;
  }
  const [a = 0, b = 0] = match.state.score;
  scores.push(`${Math.max(a, b)}-${Math.min(a, b)}`);
}
process.stdout.write(scores.join(" "));
