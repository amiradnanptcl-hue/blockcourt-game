// Starts the match server. What it is told comes from outside, in the environment:
//   PORT             where it listens
//   ALLOWED_ORIGINS  a comma-separated list of the web addresses the game is served from: only pages from those may connect
//   HALL             which hall this is, counted from 0: its place in the list of addresses the game is built with (VITE_MATCH_SERVER)
//   MOST_PHONES      how many people it takes at once, playing or not
//   MOST_MATCHES     and how many matches: tools/load.mjs says how many one processor carries
//   ADDRESS_HEADER   the header in which whatever stands in front of this server, such as the host's own way in, says where each
//                    phone is. Without it there is no limit to what one network may take up
//   COUNTRY          the country that everybody is in, as two letters, to see the season's tables of one
//   HALLS            so many halls on this machine, at most one for each processor, on the ports from PORT on and numbered from HALL on
import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import { serve } from "./serve";

/** A whole number from the environment, or `unset` when it is not there. */
function number(name: string, unset: number): number {
  const n = Number(process.env[name] ?? "");
  return process.env[name] !== undefined && Number.isInteger(n) && n >= 0 ? n : unset;
}

const port = number("PORT", 8787);
const hall = number("HALL", 0);
const halls = number("HALLS", 1);
/** A hall that has stopped is started again after this long. Its matches are lost, and its people come back by themselves. */
const AGAIN_MS = 1000;

function one(): void {
  // Whoever started this one is gone: nobody would be left to stop it.
  if (process.send) process.once("disconnect", () => process.exit(0));
  const origins = (process.env["ALLOWED_ORIGINS"] ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter((o) => o !== "");
  const phones = number("MOST_PHONES", 0);
  const matches = number("MOST_MATCHES", 0);
  const addressHeader = process.env["ADDRESS_HEADER"] ?? "";
  const country = process.env["COUNTRY"] ?? "";
  serve({ port, origins, country, ...(addressHeader === "" ? {} : { addressHeader }), room: { hall, ...(phones > 0 ? { phones } : {}), ...(matches > 0 ? { matches } : {}) } }).then(
    async (served) => {
      console.log(`BlockCourt match server, hall ${hall}, on port ${served.port}`);
      console.log(`Who comes back: http://localhost:${served.port}${await served.report()}`);
      if (origins.length === 0) console.warn("ALLOWED_ORIGINS is not set: any web page may connect. Set it before this is on the internet.");
    },
    (err: unknown) => {
      console.error(err);
      process.exit(1);
    },
  );
}

/** One process for each hall. None knows of the others, so that one which goes down takes nobody else's match with it. */
function several(): void {
  const running = new Set<ReturnType<typeof fork>>();
  let stopping = false;
  const start = (i: number): void => {
    const child = fork(fileURLToPath(import.meta.url), { env: { ...process.env, HALLS: "1", HALL: String(hall + i), PORT: String(port + i) } });
    running.add(child);
    child.on("exit", (code) => {
      running.delete(child);
      if (stopping) return;
      console.warn(`Hall ${hall + i} has stopped (${code}). It is started again.`);
      setTimeout(() => start(i), AGAIN_MS);
    });
  };
  for (let i = 0; i < halls; i++) start(i);
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      stopping = true;
      for (const child of running) child.kill();
      process.exit(0);
    });
  }
}

if (halls > 1) several();
else one();
