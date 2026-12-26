// The scores of the matches in a championship that nobody watches: `node tools/cup-scores.mjs [matches for each cup]`.
//
// They are real ones. For each of the three cups the simulation plays that many matches between two computer
// teams as good as the ones the person meets there, and src/cup/pool.ts is written from how they came out. In
// a championship src/cup/scores.ts draws from it. To be run again whenever the play has changed a good deal.
import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { build } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const each = Number(process.argv[2] ?? 160);
/** Side by side. Half of what an ordinary machine has, so that it can still be used. */
const AT_ONCE = 4;
const PART = Math.ceil(each / AT_ONCE);

await build({ root, logLevel: "warn", build: { ssr: "tools/cup/play.ts", outDir: "dist-server/cup", emptyOutDir: true } });
const run = promisify(execFile);
const cups = [];
for (const rank of [0, 1, 2]) {
  const parts = await Promise.all(
    Array.from({ length: AT_ONCE }, (_, i) => run(process.execPath, ["dist-server/cup/play.js", String(rank), String(1 + 100000 * rank + i * PART), String(PART)], { cwd: root })),
  );
  const scores = parts.map((p) => p.stdout).join(" ").split(" ").slice(0, each);
  const of = (at) => scores.map((s) => Number(s.split("-")[at]));
  const mean = (list) => (list.reduce((a, b) => a + b, 0) / list.length).toFixed(1);
  console.log(`cup ${rank}: ${scores.length} matches, ${mean(of(0))} to ${mean(of(1))}, from ${Math.min(...of(1))} to ${Math.max(...of(0))}`);
  cups.push(scores);
}
const lines = cups.map((scores) => `  "${scores.join(" ")}",`).join("\n");
await writeFile(
  new URL("../src/cup/pool.ts", import.meta.url),
  `// Written by tools/cup-scores.mjs: how ${each} matches between two computer teams came out at each of the three\n// levels a cup is played at, whoever won first. Easy for the Bronze Cup, Medium for the Silver and Hard for the Gold.\nexport const POOL = [\n${lines}\n] as const;\n`,
);
