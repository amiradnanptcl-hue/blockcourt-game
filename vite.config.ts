import { readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadEnv, type Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { invitation } from "./tools/invitation.mjs";
import { marked, marksOf } from "./tools/marks.mjs";
import { guarded } from "./tools/policy.mjs";

const PUBLIC = new URL("./public/", import.meta.url);
const MODELS = new URL("models/", PUBLIC);
const sizes = Object.fromEntries(readdirSync(MODELS).map((file) => [file, statSync(new URL(file, MODELS)).size]));
const marks = marksOf(PUBLIC);

/** Puts the marks of the game's files into the page and its styles, as src/files.ts does for the rest. */
const addresses: Plugin = {
  name: "addresses",
  enforce: "pre",
  transformIndexHtml: { order: "pre", handler: (page) => marked(page, marks) },
  transform: (code, id) => (/\.css$/.test(id) ? marked(code, marks) : null),
};

/**
 * When all that stands in the page is there, the rules that a browser is to hold it to are written in. Then the page once
 * more, for a friend who is invited to a match: a chat shows other words for it.
 */
const pages = (servers: string): Plugin => ({
  name: "pages",
  generateBundle: {
    order: "post",
    handler(_, bundle) {
      const page = bundle["index.html"];
      if (page?.type !== "asset") return;
      page.source = guarded(String(page.source), servers);
      this.emitFile({ type: "asset", fileName: "join.html", source: invitation(page.source) });
    },
  },
});

/** Everybody the page is to talk to (src/env.d.ts). */
const serversOf = (mode: string): string => {
  const { VITE_MATCH_SERVER = "", VITE_SEASON_SERVER = "" } = loadEnv(mode, fileURLToPath(new URL(".", import.meta.url)), "VITE_");
  return `${VITE_MATCH_SERVER} ${VITE_SEASON_SERVER}`;
};

export default defineConfig(({ isSsrBuild, mode }) => ({
  // How big each file is, for the loading bar. The server does not say once it has compressed them (src/render/downloads.ts).
  define: { __MODEL_SIZES__: JSON.stringify(sizes), __FILE_MARKS__: JSON.stringify(marks) },
  plugins: [addresses, pages(serversOf(mode))],
  build: {
    target: "es2022",
    // The match server is built with `--ssr` into one file for Node. It wants none of the game's models.
    copyPublicDir: !isSsrBuild,
    assetsInlineLimit: 0,
    reportCompressedSize: true,
    // three.js alone is about 550 KB minified (about 115 KB Brotli). The 8 MB budget is checked in tools/check-size.mjs.
    chunkSizeWarningLimit: 900,
  },
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    // Many tests play whole matches, and a laptop on its battery takes three times as long over them. None
    // of them is about speed: this is only here to stop one that would never end.
    testTimeout: 600_000,
  },
}));
