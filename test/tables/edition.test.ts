// A server plays a match again by the rules that it has, and a phone has played it by its own. EDITION (src/sim/season/talk.ts)
// tells whether they are the same: the server asks a phone with another one to load the game anew. So once a number is out
// there, any change to how a match against the computer comes out, or to what it counts, has to raise it. As with PROTOCOL
// (test/match/onlineRules.test.ts), whoever changes something is reminded here, and shown whether it makes a difference.
import { expect, it } from "vitest";
import { InputRecord } from "../../src/sim/match/command";
import { ALL_OPEN } from "../../src/sim/match/rules";
import { dayOf, SEASON_ONE, weekOf } from "../../src/sim/season/calendar";
import { playAgain, type Played } from "../../src/sim/season/played";
import { EDITION } from "../../src/sim/season/talk";
import { Fidget } from "../match/fidget";
import { written } from "../match/written";

/** For each EDITION how the rules were written, comments and layout aside, and what these matches come to by them. */
const RULES: Record<number, { written: string; played: string }> = {
  1: {
    written: "0ca5f0170b05d1d7",
    played: "11399.a7c8cf6a 22429 0:20 0+0, 11399.a6a0c293 22576 0:15 0+10, 11399.22e67cee 22560 0:22 0+1, 11444.d1619d97 23932 0:18 0+0",
  },
};

/** What phones and servers say to each other has numbers and tests of its own. */
const COUNTS = (file: string): boolean => !["match/wire.ts", "match/online.ts", "season/talk.ts"].includes(file);

const DAY = dayOf(SEASON_ONE) + 3;
const MATCHES: readonly Played[] = [
  { size: 1, step: 0, open: 0, court: "street" },
  { size: 3, step: 6, open: ALL_OPEN, court: "beach" },
  { size: 5, step: 14, open: ALL_OPEN, court: "arena" },
  { week: weekOf(DAY), cup: 1 },
];

/** Thumbs that do everything there is to do, for a while. */
function thumbs(seed: number): InputRecord {
  const f = new Fidget(seed);
  const r = new InputRecord(2);
  for (let tick = 0; tick < 24_000; tick++) r.set(0, tick, f.at(tick));
  return r;
}

it("the rules are written as they were for this EDITION", () => {
  const now = written(COUNTS);
  if (now === RULES[EDITION]?.written) return;
  expect.fail(`The rules are not as they were for EDITION ${EDITION}. If a match can come out or count in any other way by them, and ${EDITION} has been published, raise EDITION in src/sim/season/talk.ts, and publish the season's server and the game together. For the number that it has then, put in RULES: written: "${now}"`);
});

it("the same matches come to the same as they did for this EDITION", () => {
  const played = MATCHES.map((p, i) => {
    const again = playAgain(p, i + 1, thumbs(i + 1), DAY + i);
    return `${again?.mark} ${again?.ticks} ${again?.finished.score.join(":")} ${again?.finished.counts.join("+")}`;
  }).join(", ");
  if (played === RULES[EDITION]?.played) return;
  expect.fail(`A match does not come to what it did for EDITION ${EDITION}: see above. For the number that it has then, put in RULES: played: "${played}"`);
});
