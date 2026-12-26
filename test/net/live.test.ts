// The match server where it really runs, met over a real line by what the game's phones have: `npm run cloud:check`, with
// the server's address and that of the page it lets in. Takes about a minute. The ordinary tests leave it out.
import { type IncomingMessage, request as plain } from "node:http";
import { request as secure } from "node:https";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { carried, NEUTRAL } from "../../src/sim/match/command";
import { HASH_EVERY, PROTOCOL } from "../../src/sim/match/online";
import { parseServerMessage, type ServerMessage, writeAt } from "../../src/sim/match/wire";
import { SIM_HZ } from "../../src/sim/constants";
import { Fidget } from "../match/fidget";
import { Phone, stopPhones, until } from "./phone";

const SERVER = process.env["MATCH_SERVER"] ?? "";
const PAGE = process.env["MATCH_PAGE"] ?? "";
/** There and back in this many milliseconds a match has to be as good as next door, and past it as good as it can be. */
const GOOD = 250;
/** Counted this many steps from where it was seen, 25 ms, nobody can tell. */
const NEAR = 3;
/** How long two phones play for, in seconds. */
const PLAY = Number(process.env["MATCH_PLAY"] ?? 20);
/** How long somebody is away to send an invitation, in seconds. The server is stopped when it has stood empty for a minute or two. */
const AWAY = Number(process.env["MATCH_AWAY"] ?? 3);
const AGENT = "Mozilla/5.0 (a check of the match server)";
/** A far server answers later than one on this computer. */
const SLOW = 15_000;

/** A page's own connection says which page it is from, which Node's leaves out. */
class PageSocket extends WebSocket {
  static readonly all: PageSocket[] = [];
  sent = 0;
  heard = 0;
  constructor(url: string | URL) {
    super(url, { headers: { origin: PAGE, "user-agent": AGENT } } as unknown as string[]);
    PageSocket.all.push(this);
    this.addEventListener("message", () => this.heard++);
  }
  override send(data: string | BufferSource | Blob): void {
    this.sent++;
    super.send(data);
  }
}

const count = (key: "sent" | "heard"): number => PageSocket.all.reduce((n, s) => n + s[key], 0);
const say = (line: string): void => void process.stdout.write(`    ${line}\n`);

/** Asks for a page, or with KNOCK for a connection. 101 is a yes to that. */
function ask(path: string, headers: Record<string, string> = {}): Promise<{ status: number; text: string }> {
  const url = new URL(path, SERVER.replace(/^ws/, "http"));
  return new Promise((resolve, reject) => {
    const req = (url.protocol === "https:" ? secure : plain)(url, { headers: { "user-agent": AGENT, ...headers } }, (res: IncomingMessage) => {
      let text = "";
      res.on("data", (part: Buffer) => (text += part.toString()));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text }));
    });
    req.on("upgrade", (_, socket) => {
      socket.destroy();
      resolve({ status: 101, text: "" });
    });
    req.on("error", reject);
    req.end();
  });
}
const KNOCK = { connection: "Upgrade", upgrade: "websocket", "sec-websocket-version": "13", "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==" };

/** A guest with no game behind it, who says whatever it is told to. With a token it says that it has been here before. */
async function stranger(token?: string): Promise<{ ws: WebSocket; texts: ServerMessage[]; token: string; shut: () => boolean }> {
  const ws = new PageSocket(SERVER);
  ws.binaryType = "arraybuffer";
  const texts: ServerMessage[] = [];
  let shut = false;
  ws.addEventListener("message", (e: MessageEvent) => {
    const m = typeof e.data === "string" ? parseServerMessage(e.data) : null;
    if (m) texts.push(m);
  });
  ws.addEventListener("close", () => (shut = true));
  await until(() => ws.readyState === WebSocket.OPEN, SLOW);
  ws.send(JSON.stringify({ t: "hello", v: PROTOCOL, ...(token === undefined ? {} : { token }) }));
  const welcome = (): ServerMessage | undefined => texts.find((m) => m.t === "welcome");
  await until(() => welcome() !== undefined, SLOW);
  const m = welcome();
  return { ws, texts, token: m?.t === "welcome" ? m.token : "", shut: () => shut };
}

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
/** What so large a part of these is no more than. */
const most = (all: readonly number[], part: number): number => [...all].sort((x, y) => x - y)[Math.floor(part * (all.length - 1))]!;
/** The day's requests as the server counts them. */
const spent = async (): Promise<number> => Number(/([\d,]+) of/.exec((await ask("/now")).text)?.[1]?.replaceAll(",", "") ?? NaN);

describe.skipIf(SERVER === "")(`the match server at ${SERVER}`, () => {
  beforeAll(() => {
    globalThis.WebSocket = PageSocket;
  });
  afterEach(stopPhones);

  it("lets in the game's own page and no other, and shows those who look round nothing", async () => {
    const [home, now, env, none, other, own] = await Promise.all([
      ask("/"),
      ask("/now"),
      ask("/.env"),
      ask("/", KNOCK),
      ask("/", { ...KNOCK, origin: "https://elsewhere.example" }),
      ask("/", { ...KNOCK, origin: PAGE }),
    ]);
    expect([home.status, now.status, env.status, none.status, other.status, own.status]).toEqual([200, 200, 404, 403, 403, 101]);
    expect(home.text).toBe("BlockCourt match server\n");
    expect(now.text).toMatch(/online, \d+ match/);
    say(now.text.trim().replaceAll("\n", " | "));
  }, SLOW);

  it("holds a match that both phones agree on, and has a phone back in it whose line was cut", async () => {
    const before = await spent();
    const [a, b] = [new Phone(SERVER), new Phone(SERVER)];
    await until(() => a.lobby.connected && b.lobby.connected, SLOW);
    // By invitation: whoever else is waiting for anyone at all is not to be drawn into this.
    a.lobby.invite();
    await until(() => a.lobby.code !== "", SLOW);
    b.lobby.join(a.lobby.code);
    await until(() => a.match !== null && b.match !== null, SLOW);
    // Each does something new every now and then, and it is noted which step they saw as they did.
    const did = [a, b].map((p, i) => {
      const thumbs = new Fidget(11 + i);
      const steps: number[] = [];
      let last = NEUTRAL;
      p.thumbs = (tick) => {
        const c = thumbs.at(tick);
        if (c !== last) steps.push(tick);
        last = carried(c);
        return c;
      };
      return steps;
    });
    a.play();
    b.play();
    const sure = (p: Phone): number => p.match!.session.sure.state.tick;
    await until(() => sure(a) > HASH_EVERY, SLOW);
    const from = { at: performance.now(), sent: count("sent"), heard: count("heard") };
    await pause(PLAY * 1000);
    const s = (performance.now() - from.at) / 1000;
    say(`there and back ${a.link.rtt.toFixed(0)} and ${b.link.rtt.toFixed(0)} ms; each phone sends ${((count("sent") - from.sent) / 2 / s).toFixed(1)} and hears ${((count("heard") - from.heard) / 2 / s).toFixed(1)} messages a second`);
    for (const [i, p] of [a, b].entries()) {
      const until = sure(p);
      const steps = did[i]!.filter((tick) => tick > HASH_EVERY && tick < until);
      const counted = p.match!.session["final"].entries(p.starts[0]!.slot).ticks;
      const later = steps.map((tick) => (counted.find((c) => c >= tick) ?? Infinity) - tick);
      const [exact, near] = [0, NEAR].map((d) => later.filter((by) => by <= d).length / steps.length);
      const old = [0, 0.5, 0.9, 0.99, 1].map((part) => most(p.behind, part));
      say(`${"ab"[i]}: of ${steps.length} things done ${(100 * exact!).toFixed(0)}% counted at the step they were seen at and ${(100 * near!).toFixed(0)}% within 25 ms of it; the picture was ${old[1]!.toFixed(1)} steps old half the time, up to ${old[2]!.toFixed(1)} for nine tenths of it and ${old[3]!.toFixed(1)} for all but a hundredth (from ${old[0]!.toFixed(1)} to ${old[4]!.toFixed(1)})`);
      if (p.link.rtt > GOOD) continue;
      expect(near).toBeGreaterThan(0.9);
      expect(old[1]).toBeLessThan(5);
    }

    const { ups } = b;
    PageSocket.all.at(-1)!.close();
    await until(() => b.ups > ups && b.starts.length === 2, SLOW);
    expect(b.starts[1]!.resume).toBe(true);
    const back = sure(a);
    await until(() => sure(a) > back + 4 * HASH_EVERY && sure(b) > back + 4 * HASH_EVERY, SLOW);
    for (const p of [a, b]) {
      expect(p.match!.session.broken).toBe(false);
      expect(p.other.filter((m) => m.t === "void")).toEqual([]);
      // Neither runs ahead of the server's clock. What it takes that to say may be out by half a journey at the very most.
      expect(Math.min(...p.behind)).toBeGreaterThan(-3 - (p.link.rtt / 2) * (SIM_HZ / 1000));
    }
    say(`${((await spent()) - before).toFixed(0)} requests of the day's allowance for ${((sure(a) / 120)).toFixed(0)} seconds of play`);
  }, 60_000 + 1000 * PLAY);

  it("keeps an invitation while the phone that sent it is away", async () => {
    const a = new Phone(SERVER);
    await until(() => a.lobby.connected, SLOW);
    a.lobby.invite();
    await until(() => a.lobby.code !== "", SLOW);
    const { code } = a.lobby;
    const name = a.lobby.me!.name;
    a.link.close();
    // Somebody who asked for nothing is only remembered by a server that has been up all the while.
    const other = await stranger();
    other.ws.close();
    await pause(AWAY * 1000);
    say(`after ${AWAY} seconds with nobody there ${(await stranger(other.token)).token === other.token ? "the same server answers" : "a new one answers: the last had been stopped"}`);
    const b = new Phone(SERVER, undefined, code);
    await until(() => b.lobby.heldBy !== "" || b.lobby.refused !== "", SLOW);
    expect([b.lobby.heldBy, b.lobby.refused]).toEqual([name, ""]);
    a.link.open();
    await until(() => a.starts.length === 1 && b.starts.length === 1, SLOW);
    expect(a.starts[0]!.names).toEqual([name, b.lobby.me!.name]);
  }, 60_000 + 1000 * AWAY);

  it("hangs up on whoever floods it or sends far too much, and goes on answering the others", async () => {
    const [much, long, quiet] = await Promise.all([stranger(), stranger(), stranger()]);
    long.ws.send("x".repeat(5000));
    const frame = new Uint8Array(5);
    writeAt(new DataView(frame.buffer), 1);
    for (let i = 0; i < 1000; i++) much.ws.send(frame);
    await until(() => much.shut() && long.shut(), SLOW);
    quiet.ws.send(JSON.stringify({ t: "ping", a: 1 }));
    await until(() => quiet.texts.some((m) => m.t === "pong"), SLOW);
    expect(quiet.shut()).toBe(false);
    quiet.ws.close();
  }, 2 * SLOW);

  it.skipIf(process.env["MATCH_KNOCK"] !== "1")("turns away an address that knocks too often", async () => {
    const answers = await Promise.all(Array.from({ length: 90 }, () => ask("/now")));
    const no = answers.filter((a) => a.status === 429).length;
    say(`${no} of 90 at once were turned away`);
    expect(no).toBeGreaterThan(0);
  }, SLOW);
});
