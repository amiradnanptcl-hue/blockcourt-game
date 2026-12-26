// Makes the ten players' heads and puts them on the athlete. The pictures and the scans they are made
// from are in assets-src/heads (how they came about is in SOURCES.md, and the Python these scripts
// need is in assets-src/heads/venv).
//
//   npm run art:heads                 every head from its scan on, then all of them on to the body. Two minutes a head, three at once
//   npm run art:heads -- p2 p7        these again, then all of them on to the body
//   npm run art:heads -- sew          every head from its thin mesh on: after the skin round the neck was cut anew
//   npm run art:heads -- join         only on to the body: after its kit or its moves have changed
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ART_DIR, ROOT, SOURCE_DIR } from "./blender.mjs";

const HERE = join(ART_DIR, "heads");
const VENV = join(SOURCE_DIR, "heads", "venv");
const PYTHON = process.platform === "win32" ? join(VENV, "Scripts", "python.exe") : join(VENV, "bin", "python");
/** How many are worked on at once: each takes a core and about a gigabyte. */
const AT_ONCE = 3;

const run = (script, ...args) =>
  new Promise((done, failed) => {
    const child = spawn(PYTHON, [join(HERE, script), ...args], { cwd: ROOT, stdio: "inherit" });
    child.on("error", failed);
    child.on("close", (code) => (code === 0 ? done() : failed(new Error(`${script} ${args.join(" ")} stopped with code ${code}`))));
  });

if (!existsSync(PYTHON)) {
  console.error(`No Python at ${PYTHON}. tools/art/SOURCES.md says what goes in it.`);
  process.exit(2);
}
const asked = process.argv.slice(2);
const left = asked[0] === "join" ? [] : asked.length && asked[0] !== "sew" ? asked : Array.from({ length: 10 }, (_, n) => `p${n}`);
const scripts = [...(asked[0] === "sew" ? [] : ["scan.py"]), "thin.py", "paint.py", "express.py"];
const worker = async () => {
  for (let who = left.shift(); who; who = left.shift()) for (const script of scripts) await run(script, who);
};
try {
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  await run("join.py");
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
