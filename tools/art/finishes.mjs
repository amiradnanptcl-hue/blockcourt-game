// Hands the game's own lay-up and dunks to Blender: for every step, how high the leap is and where the
// hands have the ball. moves.py builds the motion to these, so the picture and the physics agree.
//
//   node tools/art/finishes.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const out = join(root, "assets-src/blender/work/finishes.json");
const server = await createServer({ root, server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true } });
try {
  const sim = await server.ssrLoadModule("/src/sim/finish.ts");
  const table = {};
  for (const [name, kind] of [["layup", sim.Kind.Layup], ["dunk", sim.Kind.Dunk], ["slam", sim.Kind.Slam]]) {
    const at = { f: 0, s: 0, y: 0 };
    const clock = sim.timing(kind);
    const spot = { x: 0, z: 0 };
    sim.bodySpot(kind, 0, 5, spot);
    const steps = [];
    for (let t = 0; t <= clock.end + 40; t++) {
      sim.carried(kind, t, at);
      const up = sim.rise(kind, t);
      // the ball's height is given from the feet, as the hands know it
      steps.push([up, at.f, at.s, at.y - up].map((v) => Math.round(v * 1e5) / 1e5));
    }
    table[name] = { ...clock, spot: spot.z, grab: sim.DUNK_GRAB, drop: sim.DUNK_DROP, steps };
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(table));
  console.log("wrote", out);
} finally {
  await server.close();
}
