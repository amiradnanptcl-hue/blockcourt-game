// The match server on a real port, with real WebSockets: the part the other tests leave out.
import { connect } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { packCommand } from "../../src/sim/match/command";
import { PROTOCOL, START_DELAY_MS } from "../../src/sim/match/online";
import { type Frame, FULL, Kind, parseServerMessage, type ServerMessage, writeClientInput } from "../../src/sim/match/wire";
import { serve, type Served } from "../../server/serve";
import { framesOf } from "./table";

let served: Served | null = null;
const sockets: WebSocket[] = [];

afterEach(async () => {
  for (const s of sockets) s.close();
  sockets.length = 0;
  await served?.close();
  served = null;
});

/** What a browser says to open a WebSocket, for a test that then does what no browser would let it. */
const OPENING = "GET / HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n";

/** A phone: a WebSocket with what it has been sent, and a way to wait for something. */
class Phone {
  readonly texts: ServerMessage[] = [];
  readonly frames: Uint8Array[] = [];
  closed = false;
  private readonly waiters: (() => void)[] = [];
  readonly ws: WebSocket;

  constructor(port: number, origin?: string, more: Record<string, string> = {}) {
    // Node's WebSocket takes headers as a second argument's option; a browser sets Origin itself.
    this.ws = new WebSocket(`ws://127.0.0.1:${port}`, { headers: { ...more, ...(origin === undefined ? {} : { origin }) } } as unknown as string[]);
    this.ws.binaryType = "arraybuffer";
    sockets.push(this.ws);
    this.ws.onmessage = (e: MessageEvent) => {
      if (typeof e.data === "string") {
        const m = parseServerMessage(e.data);
        if (m) this.texts.push(m);
      } else this.frames.push(new Uint8Array(e.data as ArrayBuffer));
      this.wake();
    };
    this.ws.onclose = () => {
      this.closed = true;
      this.wake();
    };
    this.ws.onerror = () => {
      this.closed = true;
      this.wake();
    };
  }

  private wake(): void {
    for (const w of this.waiters.splice(0)) w();
  }

  /** Waits until `done` is true, or fails after two seconds. */
  async until(done: () => boolean): Promise<void> {
    const deadline = Date.now() + 2000;
    while (!done()) {
      if (Date.now() > deadline) throw new Error("Waited two seconds for the server");
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 50);
        this.waiters.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }

  async opened(): Promise<void> {
    await this.until(() => this.ws.readyState === WebSocket.OPEN || this.closed);
  }

  say(message: object): void {
    this.ws.send(JSON.stringify(message));
  }

  of<T extends ServerMessage["t"]>(t: T): Extract<ServerMessage, { t: T }> | undefined {
    return this.texts.find((m): m is Extract<ServerMessage, { t: T }> => m.t === t);
  }
}

describe("the match server on a real port", () => {
  it("has a page that finds it full told so, which it could not read from a door that stays shut", async () => {
    served = await serve({ port: 0, origins: [], room: { phones: 1 } });
    const a = new Phone(served.port);
    await a.opened();
    a.say({ t: "hello", v: PROTOCOL });
    await a.until(() => a.of("welcome") !== undefined);
    const b = new Phone(served.port);
    let code = 0;
    b.ws.addEventListener("close", (e) => (code = e.code));
    await b.opened();
    b.say({ t: "hello", v: PROTOCOL });
    await b.until(() => b.closed);
    expect(code).toBe(FULL);
  });

  it("puts two phones in a match and passes an input from one to both", async () => {
    served = await serve({ port: 0, origins: [] });
    const a = new Phone(served.port);
    const b = new Phone(served.port);
    await a.opened();
    await b.opened();
    a.say({ t: "hello", v: PROTOCOL });
    b.say({ t: "hello", v: PROTOCOL });
    await a.until(() => a.of("welcome") !== undefined);
    await b.until(() => b.of("welcome") !== undefined);
    expect(a.of("welcome")!.name).toMatch(/^Guest \d{4}$/);
    expect(a.of("welcome")!.token).toMatch(/^AA[A-Za-z0-9_-]{22}$/);
    a.say({ t: "quick" });
    await a.until(() => a.of("queued") !== undefined);
    b.say({ t: "quick" });
    await a.until(() => a.of("start") !== undefined);
    await b.until(() => b.of("start") !== undefined);
    expect(b.of("start")!.seed).toBe(a.of("start")!.seed);

    // The first step is three seconds off. Nothing a phone says counts until just before it.
    await new Promise((resolve) => setTimeout(resolve, START_DELAY_MS - 300));
    const buffer = new Uint8Array(16);
    const command = packCommand(7, -7, true, 0, 4);
    a.ws.send(buffer.subarray(0, writeClientInput(new DataView(buffer.buffer), 1, 0, command)));
    const input = (p: Phone): Frame | undefined => p.frames.flatMap(framesOf).find((f) => f.kind === Kind.ServerInput);
    for (const p of [b, a]) {
      await p.until(() => input(p) !== undefined);
      expect(input(p)).toMatchObject({ slot: 0, seq: 1, tick: 0, command });
    }
  });

  it("answers a ping with its time", async () => {
    served = await serve({ port: 0, origins: [] });
    const a = new Phone(served.port);
    await a.opened();
    a.say({ t: "hello", v: PROTOCOL });
    a.say({ t: "ping", a: 3.25 });
    await a.until(() => a.of("pong") !== undefined);
    expect(a.of("pong")!.a).toBe(3.25);
    expect(a.of("pong")!.b).toBeGreaterThan(0);
  });

  it("sends a long frame whole", async () => {
    served = await serve({ port: 0, origins: [] });
    const a = new Phone(served.port);
    await a.opened();
    a.say({ t: "hello", v: PROTOCOL });
    await a.until(() => a.of("welcome") !== undefined);
    // Straight through the lobby's own way out, as the record goes to a phone coming back.
    const long = new Uint8Array(70_000);
    for (let i = 0; i < long.length; i++) long[i] = (i * 31) & 255;
    (served.lobby as unknown as { out: { bytes(conn: number, frame: Uint8Array): void } }).out.bytes(1, long);
    await a.until(() => a.frames.length > 0);
    expect(a.frames[0]!.length).toBe(70_000);
    expect(Array.from(a.frames[0]!.subarray(69_990))).toEqual(Array.from(long.subarray(69_990)));
  });

  it("closes a connection that sends something far too long", async () => {
    served = await serve({ port: 0, origins: [] });
    const a = new Phone(served.port);
    await a.opened();
    a.ws.send("x".repeat(20_000));
    await a.until(() => a.closed);
    expect(a.closed).toBe(true);
  });

  it("closes a connection that does not mask what it sends, as every browser does", async () => {
    served = await serve({ port: 0, origins: [] });
    const port = served.port;
    const closed = await new Promise<boolean>((resolve) => {
      const raw = connect(port, "127.0.0.1", () => {
        raw.write(OPENING);
      });
      let shook = false;
      raw.on("data", (chunk) => {
        if (shook) return;
        shook = true;
        expect(chunk.toString()).toContain("s3pPLMBiTxaQ9kYGzzhZRbK+xOo=");
        raw.write(Buffer.from([0x81, 0x02, 0x68, 0x69]));
      });
      raw.on("close", () => resolve(true));
      setTimeout(() => resolve(false), 2000);
    });
    expect(closed).toBe(true);
  });

  it("lets go of a line that breaks the rules in the same breath as its greeting", async () => {
    served = await serve({ port: 0, origins: [] });
    const { lobby, port } = served;
    for (let i = 0; i < 5; i++) {
      const raw = connect(port, "127.0.0.1", () => raw.write(Buffer.concat([Buffer.from(OPENING), Buffer.from([0x81, 0x02, 0x68, 0x69])])));
      raw.on("error", () => {});
      raw.resume();
      await new Promise((resolve) => raw.once("close", resolve));
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(lobby.online).toBe(0);
  });

  it("lets a phone go at once when its line ends without a goodbye, as when its browser is shut down", async () => {
    served = await serve({ port: 0, origins: [] });
    const { lobby, port } = served;
    const raw = connect(port, "127.0.0.1", () => raw.write(OPENING));
    await new Promise((resolve) => raw.once("data", resolve));
    expect(lobby.online).toBe(1);
    raw.end();
    // Left in the lobby, it could be picked for somebody's quick match.
    const deadline = Date.now() + 2000;
    while (lobby.online > 0 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    expect(lobby.online).toBe(0);
  });

  it("is heard when it says why it hangs up, even by a phone that has just sent something it will not read", async () => {
    served = await serve({ port: 0, origins: [] });
    const out = (served.lobby as unknown as { out: { close(conn: number, code: number): void } }).out;
    const raw = connect(served.port, "127.0.0.1", () => raw.write(OPENING));
    let heard = "";
    const over = new Promise((resolve) => raw.on("close", resolve));
    raw.on("error", () => {});
    await new Promise((resolve) => raw.once("data", resolve));
    raw.pause();
    raw.on("data", (chunk) => (heard += chunk.toString("hex")));
    // It sends something in the moment that it is hung up on, and only then reads what it was told.
    out.close(1, 4001);
    raw.write(Buffer.from([0x81, 0x82, 0, 0, 0, 0, 0x7b, 0x7d]));
    await new Promise((resolve) => setTimeout(resolve, 200));
    raw.resume();
    await over;
    expect(heard).toBe("88020fa1");
  });

  it("lets in only pages from the addresses it is told, once it is told any", async () => {
    served = await serve({ port: 0, origins: ["https://game.example"] });
    const stranger = new Phone(served.port, "https://elsewhere.example");
    await stranger.until(() => stranger.closed);
    expect(stranger.of("welcome")).toBeUndefined();
    const friend = new Phone(served.port, "https://game.example");
    await friend.opened();
    friend.say({ t: "hello", v: PROTOCOL });
    await friend.until(() => friend.of("welcome") !== undefined || friend.closed);
    expect(friend.of("welcome")).toBeDefined();
  });

  it("takes only so many from one network, where it is told how to know it", async () => {
    served = await serve({ port: 0, origins: [], room: { phones: 20 }, addressHeader: "X-Phone-Address" });
    const { port, lobby } = served;
    // Whoever stands in front writes the last of them. Those before it are anybody's word.
    const from = (address: string): Phone => new Phone(port, undefined, { "x-phone-address": `203.0.113.${sockets.length}, ${address}` });
    const some = [from("192.0.2.7"), from("192.0.2.7")];
    for (const phone of some) await phone.opened();
    const third = from("192.0.2.7");
    await third.until(() => third.closed);
    const other = from("192.0.2.8");
    await other.opened();
    expect([...some, other].every((phone) => !phone.closed)).toBe(true);
    expect(lobby.online).toBe(3);
    some[0]!.ws.close();
    await some[0]!.until(() => some[0]!.closed);
    const again = from("192.0.2.7");
    await again.opened();
    expect(again.closed).toBe(false);
  });

  it("does not take all who come by way of this machine for one", async () => {
    served = await serve({ port: 0, origins: [], room: { phones: 20 } });
    const all = Array.from({ length: 10 }, () => new Phone(served!.port));
    for (const phone of all) await phone.opened();
    expect(served.lobby.online).toBe(10);
  });

  // Nobody was listening for what became of a line once it was refused, so that one torn off ended the server for everybody.
  const refused: [string, string][] = [
    ["from a page it does not know", OPENING],
    ["that asks in the wrong way", OPENING.replace("Version: 13", "Version: 8\r\nOrigin: https://game.example")],
  ];

  it.each(refused)("goes on when a line %s is torn off", async (_, opening) => {
    served = await serve({ port: 0, origins: ["https://game.example"] });
    for (let i = 0; i < 5; i++) {
      const raw = connect(served.port, "127.0.0.1", () => raw.write(opening));
      raw.on("error", () => {});
      const said = await new Promise<Buffer>((resolve) => raw.once("data", resolve));
      expect(said.toString()).toMatch(/^HTTP\/1\.1 40[03] /);
      raw.resetAndDestroy();
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect((await fetch(`http://127.0.0.1:${served.port}/`)).status).toBe(200);
  });

  it.each(refused)("does not leave a line %s open for as long as a stranger likes", async (_, opening) => {
    served = await serve({ port: 0, origins: ["https://game.example"] });
    const raw = connect({ port: served.port, host: "127.0.0.1", allowHalfOpen: true }, () => raw.write(opening));
    raw.on("error", () => {});
    let over = false;
    raw.on("close", () => (over = true));
    await new Promise((resolve) => raw.once("data", resolve));
    // It never hangs up itself, and finds out that the other end has by talking on.
    const deadline = Date.now() + 4000;
    while (!over && Date.now() < deadline) {
      raw.write("x");
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    raw.destroy();
    expect(over).toBe(true);
  });

  it("answers a plain request with how busy it is, for a host's health check", async () => {
    served = await serve({ port: 0, origins: [] });
    const reply = await fetch(`http://127.0.0.1:${served.port}/`);
    expect(reply.status).toBe(200);
    expect(await reply.text()).toContain("0 online, 0 matches");
    expect((await fetch(`http://127.0.0.1:${served.port}/else`)).status).toBe(404);
  });
});
