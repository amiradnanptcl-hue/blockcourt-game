// Fails the build if the first playable screen downloads more than 8 MB (Brotli, as served), or if
// a venue that is only fetched once it is chosen adds more than 6 MB to that.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { brotliCompressSync, constants } from "node:zlib";

const DIST = new URL("../dist/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const BUDGET = 8 * 1024 * 1024;
const LATER_BUDGET = 6 * 1024 * 1024;
/** Venues that are not part of the first load, by how the names of their files begin. */
const LATER = { beach: ["models/beach_", "audio/beach."], street: ["models/street_", "audio/street."] };
/** Asked for by the app that shows a link to the game, and never by the game. And the page as an invited friend gets it: in the place of index.html, not on top of it. */
const OUTSIDE = ["brand/share.jpg", "join.html"];

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const first = { raw: 0, compressed: 0 };
const later = Object.fromEntries(Object.keys(LATER).map((name) => [name, { raw: 0, compressed: 0 }]));
const rows = [];
for (const file of walk(DIST)) {
  const buf = readFileSync(file);
  const br = brotliCompressSync(buf, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length;
  const name = relative(DIST, file).replaceAll("\\", "/");
  if (OUTSIDE.includes(name)) continue;
  const venue = Object.keys(LATER).find((one) => LATER[one].some((begins) => name.startsWith(begins)));
  const into = venue ? later[venue] : first;
  into.raw += buf.length;
  into.compressed += br;
  rows.push([name, buf.length, br]);
}
rows.sort((a, b) => b[2] - a[2]);
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
for (const [name, r, b] of rows) console.log(`  ${name.padEnd(40)} ${kb(r).padStart(10)} ${kb(b).padStart(10)} br`);
console.log(`First load: ${kb(first.raw)} raw, ${kb(first.compressed)} Brotli. Budget ${kb(BUDGET)}.`);
for (const [name, size] of Object.entries(later)) console.log(`The ${name}, on top of that: ${kb(size.raw)} raw, ${kb(size.compressed)} Brotli. Budget ${kb(LATER_BUDGET)}.`);
let over = false;
if (first.compressed > BUDGET) {
  console.error("Over the 8 MB first-load budget.");
  over = true;
}
for (const [name, size] of Object.entries(later)) {
  if (size.raw === 0) console.error(`No files of the ${name} found: has the way they are named changed?`);
  if (size.compressed > LATER_BUDGET) console.error(`The ${name} is over the 6 MB a later venue may add.`);
  over ||= size.raw === 0 || size.compressed > LATER_BUDGET;
}
if (over) process.exit(1);
