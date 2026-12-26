// The game's files are kept by a phone for a year (vercel.json), so the address of each carries a mark
// made of what is in it: a file that changes gets a new address. vite.config.ts hands the marks to the
// game (src/files.ts) and puts them into the page and its styles.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";

/** The folders of public that hold them. */
const FOLDERS = ["audio", "brand", "fonts", "models"];

/** The mark of each file: { "models/athlete3.glb": "1f0c9a2b", ... }. `dir` is the address of public. */
export function marksOf(dir) {
  const marks = {};
  for (const folder of FOLDERS)
    for (const name of readdirSync(new URL(`${folder}/`, dir)))
      marks[`${folder}/${name}`] = createHash("sha256").update(readFileSync(new URL(`${folder}/${name}`, dir))).digest("hex").slice(0, 8);
  return marks;
}

/** A page or a style sheet with the marks put into the addresses it names, those with the site's name in front too. */
export function marked(text, marks) {
  return text.replace(/(["'(](?:https:\/\/[\w.-]+)?\/)((?:audio|brand|fonts|models)\/[\w.-]+)(?=["')])/g, (all, open, file) => (marks[file] ? `${open}${file}?v=${marks[file]}` : all));
}
