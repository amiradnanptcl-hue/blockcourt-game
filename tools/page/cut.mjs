// Puts the front page's film together, picture by picture, from the takes of film.mjs, the phones of phone.mjs and the pages of screens.mjs.
//   node tools/page/cut.mjs <folder with film/, phone/ and screens/> <folder for the pictures> [<first> <last> | at <picture> …]
// The game's local server has to be running (PORT if it is not 5173). DRAFT=1 takes half-size pictures.
// What comes when is in plan.json, and the sound to it is made by tools/page/sound.py.
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openDesk, openWindow } from "../ad/window.mjs";

const [from, to, ...rest] = process.argv.slice(2), single = rest[0] === "at" ? rest.slice(1).map(Number) : null;
const desks = await Promise.all(["film", "phone", "screens"].map((f) => openDesk(to, join(from, f)))), [film, phone, page] = desks.map((d) => d.port);
const counts = readdirSync(join(from, "film")).map((n) => `${n}:${readdirSync(join(from, "film", n)).length}`).join(",");
const w = await openWindow({ width: 1920, height: 1080, scale: process.env.DRAFT ? 0.5 : 1 }); mkdirSync(to, { recursive: true });
try {
  await w.open(`http://localhost:${process.env.PORT ?? 5173}/tools/page/cut.html?film=${film}&phone=${phone}&page=${page}&counts=${counts}`);
  await w.wait("window.ready", "the cutting room did not open", 30000);
  const said = await w.run("return JSON.stringify({ end: film.end, seconds: film.seconds, problems: film.problems })"), { end, problems } = JSON.parse(said); if (!single) console.log(said); else for (const p of problems) console.log(p);
  const [a, b] = single ? [0, 0] : [Number(rest[0] ?? 0), Math.min(end, Number(rest[1] ?? end))], began = Date.now();
  // What the name is doing depends on what it did: the end is always played from its beginning.
  const last = JSON.parse(await w.run("return JSON.stringify(film.clips.at(-1))")).first, list = single ?? Array.from({ length: b - a }, (_, i) => a + i);
  if (list[0] > last) for (let k = last; k < list[0]; k++) await w.run(`await film.draw(${k})`);
  let had = list[0];
  for (const k of list) {
    if (single && k > last) for (let i = Math.max(last, had); i < k; i++) await w.run(`await film.draw(${i})`);
    had = k; await w.run(`await film.draw(${k}); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
    const { data } = await w.send("Page.captureScreenshot", { format: "jpeg", quality: 96 }); writeFileSync(join(to, `${String(k).padStart(4, "0")}.jpg`), Buffer.from(data, "base64"));
  }
  console.log(`${list.length} pictures in ${((Date.now() - began) / 1000).toFixed(1)} s`);
} catch (e) { console.log("failed:", e.message.slice(0, 900)); process.exitCode = 1; } finally { for (const d of desks) d.close(); await w.close(); }
