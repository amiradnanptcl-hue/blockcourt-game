// A browser window nobody sees, and a desk where its page hands over pictures. For the film camera and the studio of the advert.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createReadStream, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
export const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const KINDS = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", glb: "model/gltf-binary", json: "application/json" };

/** Takes in pictures under /keep/ and gives out those of `plates` under /plates/. Only this computer can reach it, and nothing is read or written outside the two folders. */
export async function openDesk(out, plates) {
  const desk = { kept: 0, port: 0 }, NAME = /^[\w-]+(\/[\w-]+)?\.(jpg|png|webp|glb|json)$/;
  const server = createServer((q, a) => {
    a.setHeader("access-control-allow-origin", "*");
    const [, way, ...rest] = decodeURIComponent(q.url).split("/"), name = rest.join("/");
    if (!NAME.test(name)) { a.statusCode = 404; a.end(); return; }
    if (q.method === "GET" && way === "plates" && plates) {
      const from = join(resolve(plates), name); if (!existsSync(from)) { a.statusCode = 404; a.end(); return; }
      a.setHeader("content-type", KINDS[name.split(".").pop()]); createReadStream(from).pipe(a); return;
    }
    if (q.method !== "POST" || way !== "keep") { a.statusCode = 404; a.end(); return; }
    const parts = []; q.on("data", (b) => parts.push(b)); q.on("end", () => { const to = join(resolve(out), name); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, Buffer.concat(parts)); desk.kept++; a.end("ok"); });
  });
  desk.port = await new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server.address().port)));
  desk.close = () => { server.close(); server.closeAllConnections?.(); };
  return desk;
}

/** `run(code)` runs a piece of code in the page and gives back what it returns. */
export async function openWindow({ width = 540, height = 960, scale = 1, fast = false, before = [] } = {}) {
  const port = await new Promise((ok) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
  const home = join(process.env.TEMP, `ad-${port}-${Date.now()}`);
  const browser = spawn(EDGE, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${home}`, "--no-first-run", "--no-default-browser-check", "--mute-audio", "--hide-scrollbars", "--use-angle=d3d11", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", ...(fast ? ["--force_high_performance_gpu"] : []), `--window-size=${width},${height}`, "about:blank"], { stdio: "ignore" });
  let socket, id = 0; const waiting = new Map(), said = new Set();
  const close = async () => { socket?.close(); browser.kill(); await pause(600); try { rmSync(home, { recursive: true, force: true }); } catch {} };
  const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, { ok, no, method }); socket.send(JSON.stringify({ id, method, params })); });
  const run = async (code) => {
    const r = await send("Runtime.evaluate", { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const wait = async (test, what, long = 90000) => { const until = Date.now() + long; while (Date.now() < until) { await pause(200); if (await run(`return !!(${test})`).catch(() => false)) return; } throw new Error(what); };
  try {
    let page;
    for (let i = 0; i < 80 && !page; i++) { await pause(150); page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((all) => all.find((t) => t.type === "page")).catch(() => undefined); }
    if (!page) throw new Error("the browser did not start");
    socket = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => socket.addEventListener("open", r));
    socket.addEventListener("message", (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waiting.has(m.id)) { const { ok, no, method } = waiting.get(m.id); waiting.delete(m.id); if (m.error) no(new Error(`${method}: ${m.error.message}`)); else ok(m.result); return; }
      const text = m.method === "Runtime.consoleAPICalled" && /error|warning/.test(m.params.type) ? m.params.args.map((x) => x.value ?? x.description ?? "").join(" ").slice(0, 700) : m.method === "Runtime.exceptionThrown" ? m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text : "";
      if (text && !said.has(text) && !/WebSocket|vibrate/.test(text)) { said.add(text); console.log("page:", text); }
    });
    await send("Page.enable"); await send("Runtime.enable"); await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: true }); await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    for (const source of before) await send("Page.addScriptToEvaluateOnNewDocument", { source });
  } catch (e) { await close(); throw e; }
  return { send, run, wait, close, open: (url) => send("Page.navigate", { url }) };
}
