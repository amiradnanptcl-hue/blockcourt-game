// A link to the game that is sent to a friend shows a picture and two lines of text in the chat. The
// chat's own server reads them from the page's head: it runs no code, and it knows no short addresses.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { invitationLink } from "../src/platform/guestLobby";
import { invitation } from "../tools/invitation.mjs";
import { marked, marksOf } from "../tools/marks.mjs";

const PUBLIC = new URL("../public/", import.meta.url);
const HOME = "https://blockcourt.vercel.app/";
/** The address to share. A chat remembers a link as it first saw it, so a new picture gets a new address. */
const SHARED = `${HOME}slam`;
/** Those that were sent round before, and have to lead to the game for good. */
const BEFORE = ["/dunk", "/game", "/play"];
const host = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")) as {
  trailingSlash?: boolean;
  rewrites?: { source: string; has?: { type: string; key: string }[]; destination: string }[];
  headers: { headers: { key: string }[] }[];
};
const page = marked(readFileSync(new URL("../index.html", import.meta.url), "utf8"), marksOf(PUBLIC));
const head = page.slice(0, page.indexOf("</head>"));

/** What the page says under a name, whichever way round the tag is written. */
function said(name: string, of = head): string {
  const tags = [...of.matchAll(/<meta\s[^>]*>/g)].map(([tag]) => tag).filter((tag) => new RegExp(`(?:name|property)="${name}"`).test(tag));
  expect(tags.length, name).toBe(1);
  return /content="([^"]*)"/.exec(tags[0] as string)?.[1] ?? "";
}

/** How wide and how high a JPEG is, from the file itself. */
function size(file: Buffer): [number, number] {
  expect(file.readUInt16BE(0)).toBe(0xffd8);
  for (let at = 2; at < file.length; at += 2 + file.readUInt16BE(at + 2)) {
    const kind = file.readUInt16BE(at);
    if (kind >= 0xffc0 && kind <= 0xffc3) return [file.readUInt16BE(at + 7), file.readUInt16BE(at + 5)];
  }
  throw new Error("Not a picture");
}

const picture = () => new URL(said("og:image")).pathname.slice(1);

describe("a link to the game in a chat", () => {
  it("says what the game is", () => {
    expect(said("og:type")).toBe("website");
    expect(said("og:site_name")).toBe("BlockCourt");
    expect(said("og:url")).toBe(SHARED);
    expect(said("og:title")).toMatch(/^BlockCourt/);
    // A chat cuts a longer title in two, and most of a longer description away.
    expect(said("og:title").length).toBeLessThanOrEqual(60);
    expect(said("og:description").length).toBeGreaterThan(40);
    expect(said("og:description").length).toBeLessThanOrEqual(155);
    expect(said("description")).toBe(said("og:description"));
  });

  it("shows a large picture", () => {
    expect(said("twitter:card")).toBe("summary_large_image");
    expect(said("og:image:type")).toBe("image/jpeg");
    const file = readFileSync(new URL(picture(), PUBLIC));
    expect(size(file)).toEqual([1200, 630]);
    expect([said("og:image:width"), said("og:image:height")]).toEqual(["1200", "630"]);
    // WhatsApp turns down anything over 600 KB, and is said to have been stricter than that.
    expect(file.length).toBeLessThan(300 * 1024);
    expect(said("og:image:alt").length).toBeGreaterThan(20);
  });

  it("reads out the words in the picture to whoever cannot see it", () => {
    expect(said("og:image:alt")).toMatch(/^ATOSHI Presents BlockCourt\b/);
  });

  it("gives the picture's whole address, and a new one when the picture changes", () => {
    // Every app keeps the picture it has once fetched under that address.
    expect(said("og:image")).toBe(`${HOME}${picture()}?v=${marksOf(PUBLIC)[picture()]}`);
  });

  it("is the game at the address made for sharing, and at those from before", () => {
    for (const source of [new URL(SHARED).pathname, ...BEFORE]) expect(host.rewrites).toContainEqual({ source, destination: "/index.html" });
  });

  it("is the game at any other single word too, so that no link is ever without its picture", () => {
    // An address may be handed round before it is published, and a chat that finds nothing there shows nothing.
    const last = host.rewrites?.at(-1);
    expect(last?.destination).toBe("/index.html");
    const word = new RegExp(`^${last?.source.replace(/^\/:\w+/, "/")}$`);
    for (const path of ["/slam", "/finals", "/the-cup", "/2027"]) expect(word.test(path), path).toBe(true);
    // A file that is gone has to be missed as a file. The page in its place would be kept for a year under its name.
    for (const path of ["/assets/index-1a2b.js", "/brand/share.jpg", "/favicon.ico", "/robots.txt", "/a/b"]) expect(word.test(path), path).toBe(false);
    // With a slash at its end the page would look for its own files one folder too deep.
    expect(host.trailingSlash).toBe(false);
  });

  it("says the same in X's own tags, which Telegram's reader goes by as well", () => {
    for (const name of ["title", "description", "image", "image:alt"]) expect(said(`twitter:${name}`), name).toBe(said(`og:${name}`));
  });

  it("turns search engines away by name, and nobody else", () => {
    for (const engine of ["googlebot", "bingbot", "yandex", "baiduspider"]) expect(said(engine), engine).toBe("noindex, nofollow");
    expect(head).not.toMatch(/name="robots"/);
    expect(host.headers.flatMap((one) => one.headers.map(({ key }) => key.toLowerCase()))).not.toContain("x-robots-tag");
  });

  it("is told near the top of the page, before anything large", () => {
    expect(head.indexOf('property="og:image"')).toBeGreaterThan(0);
    expect(Buffer.byteLength(head.slice(0, head.indexOf('property="og:image"')))).toBeLessThan(4096);
  });

  it("promises only what is there, in the game's own way of writing", () => {
    const words = ["og:title", "og:description", "og:image:alt"].map((name) => said(name)).join(" ");
    expect(words).not.toMatch(/\u2014|\bfriends?\b|\bonline\b|\bearn|\bwin (ATOS|money|prizes)/i);
  });

  it("is not something the game itself downloads", () => {
    const own = (dir: URL): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? own(new URL(`${e.name}/`, dir)) : /\.(ts|css)$/.test(e.name) ? [readFileSync(new URL(e.name, dir), "utf8")] : []));
    const name = picture().split("/").pop() as string;
    expect(own(new URL("../src/", import.meta.url)).filter((text) => text.includes(name.replace(/\.\w+$/, "")) && text.includes(name))).toEqual([]);
  });
});

describe("an invitation to a match in a chat", () => {
  const invited = invitation(page);
  const top = invited.slice(0, invited.indexOf("</head>"));

  it("says that it is one, and to what", () => {
    expect(said("og:title", top)).toBe("Your Friend Wants to Play You");
    expect(said("og:site_name", top)).toBe("BlockCourt");
    expect(said("og:description", top)).toMatch(/\bBlockCourt\b/);
    expect(said("og:description", top).length).toBeLessThanOrEqual(155);
    expect(said("og:description", top)).not.toContain("\u2014");
    for (const name of ["title", "description"]) expect(said(`twitter:${name}`, top), name).toBe(said(`og:${name}`, top));
  });

  it("names no other address as its own", () => {
    // Facebook takes all links that name the same one for one page, and there the invitation's code would be missing.
    expect(top).not.toContain("og:url");
  });

  it("is the game in everything else, picture and all", () => {
    const rest = (html: string): string => html.replace(/<meta\s[^>]*"(?:og:url|(?:og|twitter):(?:title|description))"[^>]*>/g, "").replace(/\s+/g, " ");
    expect(rest(invited)).toBe(rest(page));
    expect(rest(page).length).toBeGreaterThan(page.length / 2);
  });

  it("is what the host gives for any address of one word with a code to it", () => {
    expect(host.rewrites?.[0]).toEqual({ source: host.rewrites?.at(-1)?.source, has: [{ type: "query", key: "join" }], destination: "/join.html" });
  });

  it("is where the game sends a friend", () => {
    // The host gives a file where there is one before it goes by its rules, and at the bare address there is the game's own page.
    expect(invitationLink("https://blockcourt.vercel.app", "/", "AAV42HQ")).toBe("https://blockcourt.vercel.app/play?join=AAV42HQ");
    expect(invitationLink("https://blockcourt.vercel.app", "/slam", "AAV42HQ")).toBe("https://blockcourt.vercel.app/slam?join=AAV42HQ");
  });
});
