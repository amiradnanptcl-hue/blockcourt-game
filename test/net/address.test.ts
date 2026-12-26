// The game on the public link and the match server on Cloudflare are put up one by one. This holds them together: the
// address the game is built with, the name the server has there, and whom the server lets in.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadEnv } from "vite";
import { Halls } from "../../src/net/halls";

const read = (file: string): string => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const root = new URL("../..", import.meta.url).pathname.replace(/^\/([A-Z]:)/i, "$1");
/** What a build of this kind is told, as Vite reads it. */
const built = (mode: string, which = "VITE_MATCH_SERVER"): string => loadEnv(mode, root, "VITE_")[which] ?? "";
interface Settings {
  name: string;
  account_id: string;
  vars: { ORIGINS: string; REGION: string };
  ratelimits: { namespace_id: string }[];
  observability: { logs: { invocation_logs: boolean } };
  workers_dev: boolean;
  preview_urls: boolean;
}
const settings = (file: string): Settings => JSON.parse(read(`server/cloud/${file}`).replace(/^\s*\/\/.*$/gm, "")) as Settings;
const server = settings("wrangler.jsonc");

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the match server's address in the game on the public link", () => {
  const ways = (): URL[] => new Halls(built("production").split(",").map((hall) => hall.trim())).ways.map((way) => new URL(way));

  it("is that of the server on Cloudflare, over a line nobody can listen to", () => {
    for (const way of ways()) {
      expect(way.protocol).toBe("wss:");
      expect(way.hostname).toBe(`${server.name}.blockcourt.workers.dev`);
      expect(way.pathname).toBe("/");
    }
    // And that server lets in the pages of the public link, whose address index.html carries for those who share it.
    const page = /property="og:url" content="([^"]+)"/.exec(read("index.html"))?.[1] ?? "";
    expect(server.vars.ORIGINS.split(",")).toContain(new URL(page).origin);
  });

  it("has two ways in: one where browsers do not hide the server's name, which some networks cut off, and the usual one", () => {
    // The ports that Cloudflare opens for this besides the usual one: https://developers.cloudflare.com/fundamentals/reference/network-ports/
    const ports = ways().map((way) => way.port);
    expect(ports).toHaveLength(2);
    expect(["2053", "2083", "2087", "2096", "8443"]).toContain(ports[0]);
    expect(ports[1]).toBe("");
  });

  it("is that of the season's server too, by the same ways in, and it lets the same pages in", () => {
    const season = settings("season.jsonc");
    const its = built("production", "VITE_SEASON_SERVER").split(" ").map((way) => new URL(way));
    for (const way of its) {
      expect(way.protocol).toBe("https:");
      expect(way.hostname).toBe(`${season.name}.blockcourt.workers.dev`);
      expect(way.pathname).toBe("/");
    }
    expect(its.map((way) => way.port)).toEqual(ways().map((way) => way.port));
    // In the same account, but apart from the hall, and knocks at the one do not count at the other.
    expect(season.name).not.toBe(server.name);
    expect(season.ratelimits[0]?.namespace_id).not.toBe(server.ratelimits[0]?.namespace_id);
    for (const same of ["account_id", "workers_dev", "preview_urls"] as const) expect(season[same]).toBe(server[same]);
    expect(season.vars).toEqual(server.vars);
    // Who asked, and from where, is not written down.
    expect(season.observability.logs.invocation_logs).toBe(false);
  });

  it("is in the repository and goes up with the game, and what is secret does neither", () => {
    for (const file of [".gitignore", ".vercelignore"]) {
      const lines = read(file).split(/\r?\n/);
      expect(lines, file).toContain(".env*");
      expect(lines.indexOf("!.env.production"), file).toBeGreaterThan(lines.indexOf(".env*"));
      expect(lines.filter((line) => line.startsWith("!.env") && !/^!\.env\.(development|production)$/.test(line)), file).toEqual([]);
    }
    // Three settings and no more: where the two servers are, and whether the season's pages speak of ATOS (src/platform/atoshi.ts).
    const known = [/^VITE_MATCH_SERVER=/, /^VITE_SEASON_SERVER=/, /^VITE_REWARDS="(planned|test|hidden)"$/];
    expect(read(".env.production").split("\n").filter((line) => line !== "" && !line.startsWith("#") && !known.some((one) => one.test(line)))).toEqual([]);
  });

  it("goes up without the notes on the game, the pictures of its making and what is only tried out", () => {
    const lines = read(".vercelignore").split(/\r?\n/);
    for (const what of [".claude", ".vercel", "assets-src", "docs", "*.md", "test/scratch", ".vitest", ".dev.vars*"]) expect(lines).toContain(what);
  });

  it("gives way to that of a server at home, as `npm run home` sets it", () => {
    vi.stubEnv("VITE_MATCH_SERVER", "auto");
    expect(built("production")).toBe("auto");
  });
});
