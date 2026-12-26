// How the matches nobody watches come out: a real result between two computer teams, picked by a seeded
// draw (pool.ts). All eight teams are equally strong, so either side may be the one that won it.
import { createRng, nextU32 } from "../sim/rng";
import { POOL } from "./pool";
import type { Score } from "./table";

const RESULTS: readonly (readonly Score[])[] = POOL.map((line) =>
  line.split(" ").map((s): Score => {
    const [won = 1, lost = 0] = s.split("-").map(Number);
    return [won, lost];
  }),
);

/** Far enough apart that the draws of two matches have nothing to do with each other. */
const APART = 0x9e3779b1;

/** How match `id` of the championship drawn from `seed` came out, with nobody on the court but the computer. */
export function drawScore(rank: number, seed: number, id: number): Score {
  const results = RESULTS[rank] ?? RESULTS[0]!;
  const r = createRng((seed ^ Math.imul(id + 1, APART)) >>> 0);
  const [won, lost] = results[nextU32(r) % results.length]!;
  return (nextU32(r) & 0x10000) === 0 ? [won, lost] : [lost, won];
}
