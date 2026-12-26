// Takes the still pictures of the front page, and the pictures of its three phones that play.
//   node tools/page/plates.mjs <folder with film/, phone/, screens/ and the finished film's pictures in final/> <folder for the pictures> [<plate> …]
// The game's local server has to be running (PORT if it is not 5173). tools/page/media.py makes the page's files of them.
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openDesk, openWindow } from "../ad/window.mjs";

const [from, to, ...only] = process.argv.slice(2), folders = { film: "film", phone: "phone", page: "screens", cut: "final" };
const desks = Object.fromEntries(await Promise.all(Object.entries(folders).map(async ([k, f]) => [k, await openDesk(to, join(from, f))])));
const w = await openWindow({ width: 1680, height: 1000, scale: 1 }); mkdirSync(to, { recursive: true });
const take = async (file, kind = "png") => writeFileSync(join(to, `${file}.${kind}`), Buffer.from((await w.send("Page.captureScreenshot", kind === "png" ? { format: "png" } : { format: "jpeg", quality: 95 })).data, "base64"));
try {
  const pages = readdirSync(join(from, "screens")).map((n) => n.replace(".png", "")).join(","), ports = Object.entries(desks).map(([k, d]) => `${k}=${d.port}`).join("&");
  await w.open(`http://localhost:${process.env.PORT ?? 5173}/tools/page/plates.html?${ports}&pages=${pages}`); await w.wait("window.plates", "the page did not open", 30000);
  await w.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
  for (const name of only.length ? only : await w.run("return plates.names")) {
    const [width, height] = await w.run(`return plates.show(${JSON.stringify(name)})`), scale = name === "play" || name === "watch" ? 2 : name.startsWith("phone-") ? 1.25 : name === "trio" ? 0.8 : 1;
    await w.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: true });
    const still = "await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))";
    if (name !== "trio") { await w.run(still); await take(name); console.log(name, width, height); continue; }
    mkdirSync(join(to, name), { recursive: true }); const n = readdirSync(join(from, "phone", "arena")).length;
    for (let k = 0; k < n; k++) { await w.run(`await plates.draw("trio", ${k}); ${still}`); await take(`${name}/${String(k).padStart(4, "0")}`, "jpg"); }
    console.log(name, n, "pictures");
  }
} catch (e) { console.log("failed:", e.message.slice(0, 900)); process.exitCode = 1; } finally { for (const d of Object.values(desks)) d.close(); await w.close(); }
