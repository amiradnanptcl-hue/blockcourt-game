// Tries out a match server where it really runs: `npm run cloud:check -- wss://address https://page`. Without addresses it is
// the one that `npm run cloud` runs on this computer. What is tried is in test/net/live.test.ts.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const [server = "ws://localhost:8787", page = "http://localhost:5173"] = process.argv.slice(2);
const root = fileURLToPath(new URL("..", import.meta.url));
const { status } = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "test/net/live.test.ts", "--reporter=verbose", "--disable-console-intercept"], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, MATCH_SERVER: server, MATCH_PAGE: page },
});
process.exitCode = status ?? 1;
