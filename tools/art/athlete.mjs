// Builds the athlete from its sources, step by step, with the steps that do not need each other
// running at the same time. Two to three minutes on a laptop, and eight more when the skin was cut anew:
// the ten heads are then sewn on to it again.
//
//   npm run art:athlete                 everything
//   npm run art:athlete -- --from lay   from one step on: body, fit, letters, cut, drape, dress, lay, bake, pictures, finishes, motion, export, heads
import { spawn } from "node:child_process";
import { createWriteStream, mkdirSync } from "node:fs";
import { join } from "node:path";
import { ART_DIR, BLENDER_USER, findBlender, ROOT, SOURCE_DIR } from "./blender.mjs";

const LOGS = join(SOURCE_DIR, "blender", "work", "logs");
const blend = (script, ...args) => ({ name: [script, ...args].join(" "), command: findBlender(), args: ["--background", "--factory-startup", "--python-exit-code", "1", "--python", join(ART_DIR, script), "--", ...args] });
const python = (script) => ({ name: script, command: process.platform === "win32" ? "python" : "python3", args: [join(ART_DIR, script)] });
const node = (script, ...args) => ({ name: [script, ...args].join(" "), command: process.execPath, args: [join(ART_DIR, script), ...args] });

/** In order. The jobs inside one step run side by side. */
const STEPS = [
  ["body", [blend("athlete.py")]],
  ["fit", [blend("anatomy.py")]],
  ["letters", [python("kit_letters.py")]],
  ["cut", [blend("kit.py")]],
  ["drape", [blend("kit.py", "--drape", "Vest"), blend("kit.py", "--drape", "Shorts")]],
  ["dress", [blend("kit.py", "--dress")]],
  ["lay", [blend("texture.py")]],
  ["bake", [blend("texture.py", "--bake", "lie"), blend("texture.py", "--bake", "shade"), blend("texture.py", "--bake", "colour"), blend("texture.py", "--meshes")]],
  ["pictures", [python("pictures.py")]],
  ["finishes", [node("finishes.mjs")]],
  ["motion", [blend("motion.py")]],
  ["export", [blend("export.py")]],
  ["heads", [node("heads.mjs", process.argv.some((a) => ["bake", "pictures", "finishes", "motion", "export", "heads"].includes(a)) ? "join" : "sew")]],
];

function run(job) {
  return new Promise((done, failed) => {
    const log = createWriteStream(join(LOGS, `${job.name.replace(/[^a-z0-9]+/gi, "_")}.log`));
    const child = spawn(job.command, job.args, { cwd: ROOT, env: { ...process.env, BLENDER_USER_RESOURCES: BLENDER_USER } });
    const hear = (data) => {
      log.write(data);
      for (const line of data.toString().split(/\r?\n/)) if (/^\[(art|heads)\] \S|Error|Traceback/.test(line)) console.log(line);
    };
    child.stdout.on("data", hear);
    child.stderr.on("data", hear);
    child.on("error", failed);
    child.on("close", (code) => (code === 0 ? done() : failed(new Error(`${job.name} stopped with code ${code}. Its log is in ${LOGS}`))));
  });
}

const wanted = process.argv.indexOf("--from");
const first = wanted < 0 ? 0 : STEPS.findIndex(([name]) => name === process.argv[wanted + 1]);
if (first < 0) {
  console.error(`No such step. They are: ${STEPS.map(([name]) => name).join(", ")}`);
  process.exit(2);
}
mkdirSync(LOGS, { recursive: true });
for (const [name, jobs] of STEPS.slice(first)) {
  const started = Date.now();
  try {
    await Promise.all(jobs.map(run));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  console.log(`== ${name}: ${((Date.now() - started) / 1000).toFixed(0)} s`);
}
