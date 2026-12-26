// Runs Blender in the background for the art scripts in this folder. Nobody opens Blender by
// hand: every asset is made by a script, so it can be made again from its sources.
//
//   node tools/art/blender.mjs athlete.py -- --lod 1
//
// Blender keeps its add-ons, asset packs and settings for this project in assets-src/blender/user,
// so the build never reads or changes the user's own Blender settings.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const ART_DIR = join(ROOT, "tools", "art");
export const SOURCE_DIR = join(ROOT, "assets-src");
export const BLENDER_USER = join(SOURCE_DIR, "blender", "user");

/** The Blender to use: BLENDER if set, else the newest one in the usual place for this system. */
export function findBlender() {
  if (process.env.BLENDER) return process.env.BLENDER;
  if (process.platform === "win32") {
    const base = join(process.env.ProgramFiles ?? "C:\\Program Files", "Blender Foundation");
    if (existsSync(base)) {
      const versions = readdirSync(base)
        .filter((name) => existsSync(join(base, name, "blender.exe")))
        .sort((a, b) => parseFloat(b.replace("Blender ", "")) - parseFloat(a.replace("Blender ", "")));
      if (versions[0]) return join(base, versions[0], "blender.exe");
    }
  }
  if (process.platform === "darwin") {
    const app = "/Applications/Blender.app/Contents/MacOS/Blender";
    if (existsSync(app)) return app;
  }
  return "blender";
}

/** Runs Blender with `args`, with its user files kept inside the project. Returns the exit code. */
export function blender(args, options = {}) {
  mkdirSync(BLENDER_USER, { recursive: true });
  const result = spawnSync(findBlender(), args, {
    cwd: ROOT,
    stdio: options.quiet ? ["ignore", "pipe", "pipe"] : "inherit",
    env: { ...process.env, BLENDER_USER_RESOURCES: BLENDER_USER },
    encoding: "utf8",
  });
  if (result.error) throw new Error(`Blender did not start (${result.error.message}). Set BLENDER to its path.`);
  return options.quiet ? result : (result.status ?? 1);
}

/** Runs one script from tools/art in the background. Everything after the script's name goes to it. */
export function runScript(script, scriptArgs = []) {
  return blender(["--background", "--factory-startup", "--python-exit-code", "1", "--python", isAbsolute(script) ? script : join(ART_DIR, script), "--", ...scriptArgs]);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [script, ...rest] = process.argv.slice(2);
  if (!script) {
    console.error("Usage: node tools/art/blender.mjs <script.py> [-- arguments]");
    process.exit(2);
  }
  process.exit(runScript(script, rest[0] === "--" ? rest.slice(1) : rest));
}
