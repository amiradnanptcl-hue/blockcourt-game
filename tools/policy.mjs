// The page says itself what it may do, and a browser holds it to that: run the game's own code and nobody else's, and talk to
// the host it is from, the match server and the season's. Should somebody's words ever get into the page as code, they are not run, and
// nothing can be sent anywhere. It is written in when the game is built (vite.config.ts), as those servers' addresses are.
// What a page cannot say of itself, such as who may put it into one of theirs, the host says for it (vercel.json).
import { createHash } from "node:crypto";

/** On the machine that the page is from, wherever that is (src/match.ts). */
const AT_HOME = ["ws://*:8787", "wss://*:8787", "http://*:8787", "https://*:8787"];
const ADDRESS = /^(ws|http)s?:\/\/[a-z0-9.-]+(:\d+)?$/;

/** The servers' addresses: all the ways into all of them. */
function addresses(servers) {
  const all = servers.split(/[\s,]+/).filter((address) => address !== "");
  for (const address of all) if (address !== "auto" && !ADDRESS.test(address)) throw new Error(`Not the address of a server: ${address}`);
  return [...new Set(all.flatMap((address) => (address === "auto" ? AT_HOME : address)))];
}

export function guarded(page, servers) {
  // The code that stands in the page itself is known by what is in it: with one letter changed it is not run.
  const own = [...page.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(([, code]) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`);
  const rules = [
    "default-src 'none'",
    ["script-src 'self'", ...own].join(" "),
    // Many places of the page have a measure of their own in their tag.
    "style-src 'self' 'unsafe-inline'",
    // The pictures inside a model come to the page as a blob.
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "media-src 'self' blob:",
    ["connect-src 'self' blob: data:", ...addresses(servers)].join(" "),
    // Two guests in one window, to try online play: the game with itself in a frame.
    "frame-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
  ];
  const charset = /<meta charset="[^"]*"[^>]*>/;
  if (!charset.test(page)) throw new Error("The page does not say how it is written, so its rules have no place in it.");
  return page.replace(charset, (tag) => `${tag}\n    <meta http-equiv="Content-Security-Policy" content="${rules.join("; ")}" />`);
}
