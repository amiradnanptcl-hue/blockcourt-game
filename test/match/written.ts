// The simulation in one short number, whatever it says about itself and however it is laid out. With any change to what
// it does it is another one.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "../../src/sim");
const comments = /\/\*[\s\S]*?\*\//g;

/** Of the files that `counts` says yes to, by their names from src/sim. */
export function written(counts: (file: string) => boolean): string {
  const files = readdirSync(ROOT, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts")).map((f) => f.replaceAll("\\", "/")).sort();
  const sum = createHash("sha256");
  for (const file of files.filter(counts)) {
    const code = readFileSync(join(ROOT, file), "utf8");
    sum.update(file);
    sum.update(code.replace(comments, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/.*$/gm, "").replace(/export const (PROTOCOL|EDITION) = \d+;/, "").replace(/\s+/g, " "));
  }
  return sum.digest("hex").slice(0, 16);
}
