// What the game's page may do and what others may do with it. The page says itself whose code it runs and whom it talks to
// (tools/policy.mjs, written in when it is built), and the host says the rest with every file it gives out (vercel.json).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { describe, expect, it } from "vitest";
import { invitation } from "../tools/invitation.mjs";
import { guarded } from "../tools/policy.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const { VITE_MATCH_SERVER = "", VITE_SEASON_SERVER = "" } = loadEnv("production", root, "VITE_");
const servers = `${VITE_MATCH_SERVER} ${VITE_SEASON_SERVER}`;

/** The page's own rules, by name. */
function rules(html: string): Record<string, string[]> {
  const tags = [...html.matchAll(/<meta http-equiv="Content-Security-Policy" content="([^"]*)" \/>/g)];
  expect(tags.length).toBe(1);
  return Object.fromEntries((tags[0]?.[1] ?? "").split("; ").map((rule) => rule.split(" ")).map(([name = "", ...whom]) => [name, whom]));
}
const inline = (html: string): string[] => [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(([, code = ""]) => code);

describe("the page's own rules", () => {
  const built = guarded(page, servers);
  const own = rules(built);

  it("let it run its own code and nobody else's, whatever words may come to stand in it", () => {
    const hashes = inline(page).map((code) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`);
    expect(hashes.length).toBeGreaterThan(0);
    expect(own["script-src"]).toEqual(["'self'", ...hashes]);
  });

  it("stand before the first thing that they are for", () => {
    const at = built.indexOf("http-equiv");
    for (const thing of ["<script", "<link", "<style", "<img"]) expect(built.indexOf(thing), thing).toBeGreaterThan(at);
  });

  it("are kept by the page itself, which has no code in its pictures and buttons", () => {
    // A browser that goes by the rules would leave such code out, without a word to anybody who plays.
    expect([...page.matchAll(/<[a-z][^>]*\s(on[a-z]+)=/gi)].map(([, name]) => name)).toEqual([]);
    expect(page).not.toMatch(/javascript:/i);
  });

  it("let it talk to its own host, the match server and the season's, and to nobody else", () => {
    for (const one of [VITE_MATCH_SERVER, VITE_SEASON_SERVER]) expect(one).not.toBe("");
    expect(own["connect-src"]).toEqual(["'self'", "blob:", "data:", ...servers.split(/[\s,]+/)]);
    for (const address of servers.split(/[\s,]+/)) expect(address).toMatch(/^(wss|https):\/\/[a-z0-9.-]+\.blockcourt\.workers\.dev(:\d+)?$/);
  });

  it("leave everything out that they do not name", () => {
    expect(own["default-src"]).toEqual(["'none'"]);
    expect(own["base-uri"]).toEqual(["'none'"]);
    expect(own["form-action"]).toEqual(["'none'"]);
    // Nothing else is from outside.
    for (const [name, whom] of Object.entries(own)) {
      if (name === "connect-src" || name === "script-src") continue;
      for (const who of whom) expect(["'self'", "'none'", "data:", "blob:", ...(name === "style-src" ? ["'unsafe-inline'"] : [])], name).toContain(who);
    }
  });

  it("are the same for a friend who is invited", () => {
    expect(rules(invitation(built))).toEqual(own);
  });

  it("let a game that is played at home find both servers on the same machine, and a build without one find none", () => {
    for (const auto of ["auto", "auto auto"]) expect(rules(guarded(page, auto))["connect-src"]).toEqual(["'self'", "blob:", "data:", "ws://*:8787", "wss://*:8787", "http://*:8787", "https://*:8787"]);
    expect(rules(guarded(page, ""))["connect-src"]).toEqual(["'self'", "blob:", "data:"]);
    // Several halls have a comma between them, and the ways into one a space.
    expect(rules(guarded(page, "wss://a.example:8443 wss://a.example, wss://b.example"))["connect-src"]?.slice(3)).toEqual(["wss://a.example:8443", "wss://a.example", "wss://b.example"]);
  });

  it("cannot be widened by what somebody writes for the match server's address", () => {
    for (const bad of ["*", "https:", "data:", "https://*", "https://a.example/path", "wss://a.example; script-src *", 'wss://a.example" />', "wss://*"]) expect(() => guarded(page, bad), bad).toThrow();
  });
});

describe("what the host says with every file", () => {
  interface Rule {
    source: string;
    has?: unknown;
    headers: { key: string; value: string }[];
  }
  const { headers } = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")) as { headers: Rule[] };
  const said = (path: string, key: string): string[] =>
    headers
      .filter((rule) => rule.has === undefined && new RegExp(`^${rule.source}$`).test(path))
      .flatMap((rule) => rule.headers)
      .filter((h) => h.key === key)
      .map((h) => h.value);
  const ALL = ["/", "/slam", "/join.html", "/assets/index-1a2b.js", "/models/athlete.glb", "/brand/share.jpg"];

  it("lets nobody put the game into a page of their own, where a tap could be led astray", () => {
    // The Atoshi app needs no word here if it opens the game as a page. If it puts it into a frame in a page of its own, that page's address belongs here.
    for (const path of ALL) expect(said(path, "Content-Security-Policy"), path).toEqual(["frame-ancestors 'self'"]);
  });

  it("has every file taken for what it is, and tells nobody where a visitor came from", () => {
    for (const path of ALL) {
      expect(said(path, "X-Content-Type-Options"), path).toEqual(["nosniff"]);
      expect(said(path, "Referrer-Policy"), path).toEqual(["same-origin"]);
      expect(said(path, "Cross-Origin-Opener-Policy"), path).toEqual(["same-origin"]);
    }
  });

  it("gives up what the game never asks a phone for", () => {
    for (const path of ALL) {
      const [allowed = ""] = said(path, "Permissions-Policy");
      for (const what of ["camera", "microphone", "geolocation", "payment", "usb", "serial", "bluetooth", "midi", "hid", "display-capture", "accelerometer", "gyroscope", "magnetometer"]) expect(allowed.split(", "), path).toContain(`${what}=()`);
      // Sound from the start, sending an invitation and keeping the screen on have to stay.
      expect(allowed).not.toMatch(/autoplay|web-share|clipboard|wake-lock|fullscreen/);
    }
  });

  it("keeps other websites from using the game's files as theirs, but for the picture that chats show", () => {
    for (const path of ["/assets/index-1a2b.js", "/models/athlete.glb", "/audio/crowd.m4a", "/fonts/x.woff2"]) expect(said(path, "Cross-Origin-Resource-Policy"), path).toEqual(["same-origin"]);
    for (const path of ["/brand/share.jpg", "/", "/slam"]) expect(said(path, "Cross-Origin-Resource-Policy"), path).toEqual([]);
  });
});
