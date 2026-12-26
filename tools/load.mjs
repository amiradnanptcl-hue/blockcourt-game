// How many matches one match server can carry: `node tools/load.mjs 100 400 1000`, with the number of matches for each try.
//
// Starts the real server in a process of its own, and other processes full of phones with real connections to it. For each
// number of matches it says how much of one processor the server needed, how long a message waited in it, and what
// went over the line. Only ever against this machine: it takes no address.
//
// With BUILT=1 it takes what an earlier run has built, and needs nothing but Node: copied to a machine with tools/load.mjs,
// tools/load/gauge.mjs and dist-server, it says what that machine carries. HALLS is how many servers share the matches.
import { fork } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const tries = process.argv.slice(2).map(Number).filter((n) => n > 0);
const PORT = Number(process.env.PORT ?? 8790);
/** The way to the server and back takes twice this, in milliseconds. */
const WAY = Number(process.env.WAY ?? 20);
const SECONDS = Number(process.env.SECONDS ?? 12);
const HALLS = Number(process.env.HALLS ?? 1);
/** One process of phones for so many matches. */
const EACH = 250;

if (process.env.BUILT !== "1") {
  const { build } = await import("vite");
  const ssr = (entry, outDir) => build({ root, logLevel: "warn", build: { ssr: entry, outDir, emptyOutDir: true } });
  await ssr("server/main.ts", "dist-server");
  await ssr("tools/load/phones.ts", "dist-server/load");
}

const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const mean = (list) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
const share = (list, p) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * p))] ?? 0;

for (const matches of tries.length > 0 ? tries : [100, 400, 1000]) {
  const heard = [];
  const each = Math.ceil(matches / HALLS);
  const servers = Array.from({ length: HALLS }, (_, hall) => {
    const server = fork(fileURLToPath(new URL("../dist-server/main.js", import.meta.url)), {
      env: { ...process.env, HALLS: "1", HALL: String(hall), PORT: String(PORT + hall), MOST_PHONES: String(2 * each + 10), MOST_MATCHES: String(each + 5), ALLOWED_ORIGINS: "" },
      execArgv: ["--import", pathToFileURL(fileURLToPath(new URL("load/gauge.mjs", import.meta.url))).href],
      stdio: ["ignore", "ignore", "ignore", "ipc"],
    });
    server.on("message", (m) => heard.push(m));
    return server;
  });
  await pause(800);
  const said = [];
  const crowd = [];
  for (let hall = 0; hall < HALLS; hall++) {
    for (let left = Math.min(each, matches - hall * each); left > 0; left -= EACH) {
      const phones = fork(fileURLToPath(new URL("../dist-server/load/phones.js", import.meta.url)), [String(PORT + hall), String(Math.min(EACH, left)), String(WAY)]);
      const mine = [];
      said.push(mine);
      phones.on("message", (m) => mine.push(m));
      crowd.push(phones);
    }
  }
  const playing = () => said.reduce((n, list) => n + (list.at(-1)?.playing ?? 0), 0);
  for (let k = 0; k < 40 && playing() < 2 * matches; k++) await pause(500);
  // The match itself starts three seconds after two phones have been put together.
  await pause(4000);
  heard.length = 0;
  for (const list of said) list.length = 0;
  await pause(SECONDS * 1000);
  const all = said.flat();
  const seconds = mean(said.map((list) => list.length));
  const sum = (key) => all.reduce((n, m) => n + m[key], 0) / seconds;
  const trips = all.flatMap((m) => m.trips);
  const busy = mean(heard.map((m) => m.busy));
  console.log(
    `${String(matches).padStart(5)} matches (${playing() / 2} on)${HALLS > 1 ? ` in ${HALLS} halls` : ""}: ${HALLS > 1 ? "each" : "server"} ${(100 * busy).toFixed(0)}% of one processor (${(100 * mean(heard.map((m) => m.system))).toFixed(0)}% in the system), ${((1e6 * busy * HALLS) / (sum("sent") + sum("heard"))).toFixed(1)} microseconds a message; ` +
      `loop late by ${mean(heard.map((m) => m.half)).toFixed(1)} ms, 1 in 100 ${mean(heard.map((m) => m.most)).toFixed(1)}, worst ${Math.max(...heard.map((m) => m.worst)).toFixed(0)}; ` +
      `there and back ${share(trips, 0.5).toFixed(1)} ms over the line's own, 1 in 100 ${share(trips, 0.99).toFixed(0)}; ` +
      `${((sum("sent") + sum("heard")) / matches).toFixed(0)} messages a second a match (${(sum("sent") / matches).toFixed(0)} in, ${(sum("heard") / matches).toFixed(0)} out), ${((sum("read") + sum("written")) / matches / 1000).toFixed(2)} kB/s before packing; memory ${Math.max(...heard.map((m) => m.memory)).toFixed(0)} MB; lost ${all.at(-1)?.lost ?? 0}`,
  );
  for (const child of [...crowd, ...servers]) child.kill();
  await pause(500);
}
