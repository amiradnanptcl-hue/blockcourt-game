// The whole game for the phones in the house: `npm run home`.
//
// Builds the game with online play switched on, and the match server with it, starts both on
// this machine, and prints the address to open on a phone on the same Wi-Fi. But for that one
// switch it is the build everyone else gets, so what a phone shows here is what it will show
// there. It is for a home network only: the match server takes no page but the ones from here.
//
// It uses port 80, which leaves nothing to type after the address. `npm run home -- 4180` uses another.
import { createSocket } from "node:dgram";
import { fileURLToPath } from "node:url";
import { build, preview } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const GAME = "dist-home";
const wanted = Number(process.argv[2] ?? 80);

/** This machine's address on the network that leads out of the house, as a phone there would call it. */
function address() {
  return new Promise((resolve, reject) => {
    const socket = createSocket("udp4");
    socket.once("error", () => reject(new Error("This machine is not on a network. Join the Wi-Fi and try again.")));
    // Pointing a UDP socket somewhere only picks the way out: nothing is sent. The address is one kept for examples.
    socket.connect(9, "192.0.2.1", () => {
      resolve(socket.address().address);
      socket.close();
    });
  });
}

const ip = await address();
process.env.VITE_MATCH_SERVER = "auto";
process.env.VITE_SEASON_SERVER = "auto";
await build({ root, logLevel: "warn", build: { outDir: GAME, emptyOutDir: true } });
await build({ root, logLevel: "warn", build: { ssr: "server/main.ts", outDir: "dist-server", emptyOutDir: true } });

// If something else has that port, the next free one up is taken.
const game = await preview({ root, logLevel: "warn", build: { outDir: GAME }, preview: { host: true, port: wanted, strictPort: false } });
const { port } = game.httpServer.address();
const end = port === 80 ? "" : `:${port}`;
process.env.ALLOWED_ORIGINS = [`http://${ip}${end}`, `http://localhost${end}`].join(",");
// Where a game built with "auto" looks for the match server (src/match.ts).
process.env.PORT = "8787";
await import("../dist-server/main.js");

console.log(`\nOn each phone, on the same Wi-Fi as this computer, open\n\n    http://${ip}${end}\n\nKeep this running while you play. Ctrl+C stops it.\n`);
