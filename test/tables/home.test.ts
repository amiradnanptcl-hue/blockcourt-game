// The season's server as it runs at home, over a real line: the same address as the match server's, one door further.
import { connect } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { serve, type Served } from "../../server/serve";
import { encodeRecord } from "../../src/sim/match/command";
import { ALL_OPEN } from "../../src/sim/match/rules";
import type { Played } from "../../src/sim/season/played";
import { type Answer, EDITION, type Known, lettersOf, MOST_LETTERS } from "../../src/sim/season/talk";
import { thumbsIn } from "../season/thumbs";

const PAGE = "https://game.example";
const ask = (more: object = {}): string => JSON.stringify({ edition: EDITION, key: "abcdefghijklmnopqrstu_", ...more });

let served: Served;
let at: string;
beforeAll(async () => {
  served = await serve({ port: 0, origins: [PAGE], country: "PH" });
  at = `http://127.0.0.1:${served.port}`;
});
afterAll(() => served.close());

const post = (body: string, path = "/season", origin = PAGE, more: Record<string, string> = {}): Promise<Response> => fetch(at + path, { method: "POST", body, headers: { origin, "content-type": "text/plain;charset=UTF-8", ...more } });
const said = async (response: Promise<Response>): Promise<Answer> => (await (await response).json()) as Answer;
/** A match as somebody would send it. Playing it takes a slow machine seconds, and the server hangs up on a line that says nothing for five: that is let through before the next word. */
const played = async (p: Played, { text, seed }: Known["tickets"][number]): Promise<object> => {
  const match = { ticket: text, played: p, record: lettersOf(encodeRecord(thumbsIn(p, seed).record)) };
  await new Promise((done) => setTimeout(done, 50));
  return match;
};

describe("the season's door at home", () => {
  it("answers a page of the game, and says that this page may read it", async () => {
    const response = await post(ask());
    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe(PAGE);
    expect(response.headers.get("vary")).toBe("Origin");
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ t: "ok", country: "PH" });
    expect(await said(post("{}"))).toEqual({ t: "no" });
    expect(await said(post(ask({ edition: 0 })))).toEqual({ t: "old" });
  });

  it("is shut to any other page, and to whoever only looks round", async () => {
    expect((await post(ask(), "/season", "https://other.example")).status).toBe(403);
    expect((await fetch(`${at}/season`, { method: "POST", body: ask() })).status).toBe(403);
    expect((await fetch(`${at}/season`)).status).toBe(404);
    expect((await post(ask(), "/season/match")).status).toBe(404);
    expect((await post(ask(), "/")).status).toBe(404);
  });

  it("does not listen for ever", async () => {
    // It may hang up before all of it has been sent.
    const status = await post("x".repeat(MOST_LETTERS + 1)).then((r) => r.status, () => 413);
    expect(status).toBe(413);
    expect((await post(ask())).status).toBe(200);
  });

  it("goes on when somebody hangs up in the middle of a word", async () => {
    await new Promise<void>((done) => {
      const line = connect(served.port, "127.0.0.1", () => {
        line.write(`POST /season HTTP/1.1\r\nHost: x\r\nOrigin: ${PAGE}\r\nContent-Length: 500\r\n\r\n{"edition"`);
        setTimeout(() => line.destroy(), 50);
      });
      line.on("close", () => setTimeout(done, 50));
    });
    expect((await post(ask())).status).toBe(200);
  });

  it("plays a match again a little at a time, and one after the other: whoever is playing here does not wait for that", async () => {
    const { tickets } = (await said(post(ask()))) as Known;
    const match = await played({ size: 5, step: 5, open: ALL_OPEN, court: "arena" }, tickets[0]!);
    let on = true;
    // It cannot have been over so soon. That is seen once it has been played again, all six times.
    const all = Promise.all(Array.from({ length: 6 }, () => said(post(ask({ match }))))).finally(() => (on = false));
    let heard = 0;
    while (on) {
      expect((await fetch(`${at}/`)).status).toBe(200);
      heard++;
    }
    expect(await all).toEqual(Array.from({ length: 6 }, () => ({ t: "no" })));
    expect(heard).toBeGreaterThan(12);
  });

  it("does not let more matches wait there than it can get through while a phone has patience", async () => {
    const { tickets } = (await said(post(ask()))) as Known;
    const match = await played({ size: 1, step: 5, open: ALL_OPEN, court: "street" }, tickets[0]!);
    const all = await Promise.all(Array.from({ length: 26 }, () => said(post(ask({ match })))));
    expect(all.filter((a) => a.t === "wait").length).toBeGreaterThan(0);
    expect(all.filter((a) => a.t === "no").length).toBeGreaterThan(10);
  });

  it("tells a network that asks too much to wait, where it can tell one from another", async () => {
    const other = await serve({ port: 0, origins: [PAGE], addressHeader: "x-from" });
    const from = (address: string): Promise<Answer> => said(fetch(`http://127.0.0.1:${other.port}/season`, { method: "POST", body: ask(), headers: { origin: PAGE, "x-from": address } }));
    const many = await Promise.all(Array.from({ length: 90 }, () => from("198.51.100.7")));
    expect(many.filter((a) => a.t === "ok").length).toBe(60);
    expect(many.filter((a) => a.t === "wait").length).toBe(30);
    expect((await from("198.51.100.8")).t).toBe("ok");
    await other.close();
  });

  it("waits only so long for a word that never ends, and leaves those alone who are playing", async () => {
    const other = await serve({ port: 0, origins: [PAGE], patience: 400 });
    /** How long it takes until the server hangs up on somebody who says no more than that, or null if it does not. */
    const cut = (first: string): Promise<number | null> =>
      new Promise((done) => {
        const from = performance.now();
        const line = connect(other.port, "127.0.0.1", () => line.write(first));
        const late = setTimeout(() => (done(null), line.destroy()), 2500);
        line.on("error", () => {});
        line.on("data", () => {});
        line.on("close", () => (clearTimeout(late), done(performance.now() - from)));
      });
    const slow = [
      `POST /season HTTP/1.1\r\nHost: a\r\nOrigin: ${PAGE}\r\nContent-Length: 900\r\n\r\n{"edition":`,
      "POST /season HTTP/1.1\r\nHost: a\r\nX-One: ",
      "",
    ];
    const upgrade = `GET / HTTP/1.1\r\nHost: a\r\nOrigin: ${PAGE}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${"A".repeat(22)}==\r\n\r\n`;
    const [body, head, nothing, playing] = await Promise.all([...slow, upgrade].map(cut));
    for (const took of [body, head, nothing]) expect(took).toBeLessThan(1500);
    expect(playing).toBeNull();
    await other.close();
  });

  it("shows how many come back only to whoever knows the way", async () => {
    expect((await fetch(`${at}/season/report`)).status).toBe(404);
    expect((await fetch(`${at}/season/report/${"0".repeat(32)}`)).status).toBe(404);
    const page = await fetch(at + (await served.report()));
    expect(page.status).toBe(200);
    expect(page.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(await page.text()).toContain("Who comes back");
  });
});
