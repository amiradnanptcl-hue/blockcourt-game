// Many phones in one process, for tools/load.mjs: real connections to the match server that say in a match what a real
// phone says, as often as it says it. They do not play. Nothing here runs the game, so one computer can be a thousand phones.
import { randomBytes } from "node:crypto";
import { connect, type Socket } from "node:net";
import { NEUTRAL, packCommand } from "../../src/sim/match/command";
import { HASH_EVERY, MAX_REWIND, PROTOCOL } from "../../src/sim/match/online";
import { createFrame, FRAME_BYTES, Kind, nextFrame, type ServerMessage, writeAt, writeClientInput, writeHash } from "../../src/sim/match/wire";

const [port = 0, matches = 0, way = 0] = process.argv.slice(2).map(Number);
/** A screen that draws sixty pictures a second. */
const FRAME_MS = 1000 / 60;
const PING_MS = 2000;
/** A thumb moves for a while, and then is held still for a while. While it moves, something is news about this often. */
const TURN_MS = 90;

interface Parcel {
  due: number;
  phone: Phone;
  bytes: Buffer;
}

/** What is on its way, in either direction. It all takes as long, so it arrives in the order it was sent. */
const up: Parcel[] = [];
const down: Parcel[] = [];
const count = { sent: 0, heard: 0, trips: [] as number[], playing: 0, lost: 0 };

const out = new Uint8Array(FRAME_BYTES);
const view = new DataView(out.buffer);
const frame = createFrame();

class Phone {
  readonly socket: Socket;
  next: number;
  private rest: Buffer = Buffer.alloc(0);
  private hailed = false;
  private playing = false;
  private t0 = 0;
  private offset = 0;
  private quickest = Infinity;
  private pinged = 0;
  private sealed = -1;
  private every = 1;
  private fresh = 0;
  private told = 0;
  private hashed = 0;
  private seq = 0;
  private held = NEUTRAL;
  private turn = 0;

  constructor(readonly index: number) {
    this.next = performance.now() + Math.random() * FRAME_MS;
    this.socket = connect({ port, host: "127.0.0.1", noDelay: true });
    this.socket.write(`GET / HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${randomBytes(16).toString("base64")}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
    this.socket.on("data", (bytes) => down.push({ due: performance.now() + way, phone: this, bytes }));
    this.socket.on("close", () => {
      count.lost++;
      if (this.playing) count.playing--;
      this.playing = false;
    });
    this.socket.on("error", () => {});
  }

  private send(opcode: number, payload: Uint8Array): void {
    count.sent++;
    // The mask is noughts: the server takes it off like any other.
    const bytes = Buffer.alloc((payload.length < 126 ? 6 : 8) + payload.length);
    bytes[0] = 0x80 | opcode;
    if (payload.length < 126) bytes[1] = 0x80 | payload.length;
    else {
      bytes[1] = 0x80 | 126;
      bytes.writeUInt16BE(payload.length, 2);
    }
    bytes.set(payload, bytes.length - payload.length);
    up.push({ due: performance.now() + way, phone: this, bytes });
  }

  private say(message: object): void {
    this.send(1, Buffer.from(JSON.stringify(message)));
  }

  take(bytes: Buffer): void {
    this.rest = this.rest.length === 0 ? bytes : Buffer.concat([this.rest, bytes]);
    if (!this.hailed) {
      const end = this.rest.indexOf("\r\n\r\n");
      if (end === -1) return;
      this.hailed = true;
      this.rest = this.rest.subarray(end + 4);
      this.say({ t: "hello", v: PROTOCOL });
      this.say({ t: "quick" });
    }
    for (;;) {
      if (this.rest.length < 2) return;
      let length = (this.rest[1] ?? 0) & 0x7f;
      let at = 2;
      if (length === 126) {
        if (this.rest.length < 4) return;
        length = this.rest.readUInt16BE(2);
        at = 4;
      }
      if (this.rest.length < at + length) return;
      const payload = this.rest.subarray(at, at + length);
      const text = ((this.rest[0] ?? 0) & 15) === 1;
      this.rest = this.rest.subarray(at + length);
      count.heard++;
      if (text) this.message(JSON.parse(payload.toString()) as ServerMessage);
      else this.frames(payload);
    }
  }

  private message(m: ServerMessage): void {
    if (m.t === "pong") {
      const now = performance.now();
      const trip = now - m.a;
      count.trips.push(trip - 2 * way);
      if (trip < this.quickest) {
        this.quickest = trip;
        this.offset = m.b - (m.a + now) / 2;
      }
    } else if (m.t === "start") {
      this.t0 = m.t0;
      if (!this.playing) count.playing++;
      this.playing = true;
      this.turn = performance.now() + Math.random() * 1000;
    }
  }

  private frames(bytes: Buffer): void {
    for (let at = 0; at < bytes.length; ) {
      at = nextFrame(bytes, at, frame);
      if (at === -1) throw new Error("The server said something that is not a frame");
      if (frame.kind !== Kind.Seal) continue;
      if (frame.tick > this.sealed) this.sealed = frame.tick;
      this.every = frame.every;
    }
  }

  /** One picture: what the match would have a phone do in it. */
  draw(now: number): void {
    if (now - this.pinged >= PING_MS && this.hailed) {
      this.pinged = now;
      this.say({ t: "ping", a: now });
    }
    if (!this.playing || this.quickest === Infinity) return;
    const clock = Math.floor(((now + this.offset - this.t0) * 120) / 1000);
    const last = Math.min(clock, this.sealed + 1 + MAX_REWIND);
    if (last <= this.fresh) return;
    this.fresh = last;
    for (; this.hashed + HASH_EVERY <= this.sealed + 1; ) {
      this.hashed += HASH_EVERY;
      this.send(2, out.subarray(0, writeHash(view, this.hashed, this.hashed)));
    }
    if (now >= this.turn) {
      this.turn = now + TURN_MS * (0.5 + Math.random()) + (Math.random() < 0.1 ? 900 : 0);
      this.held = packCommand(Math.floor(Math.random() * 15) - 7, Math.floor(Math.random() * 15) - 7, Math.random() < 0.15, 0, 0);
      this.told = this.fresh - 1;
      this.send(2, out.subarray(0, writeClientInput(view, ++this.seq, this.told, this.held)));
    }
    if (Math.floor(this.fresh / this.every) > Math.floor(this.told / this.every)) {
      this.told = this.fresh;
      this.send(2, out.subarray(0, writeAt(view, this.fresh)));
    }
  }
}

const phones: Phone[] = [];
/** Everybody comes in over a few seconds, two at a time, and not all at once. */
const opening = setInterval(() => {
  for (let k = 0; k < Math.max(2, Math.ceil(matches / 100)) && phones.length < 2 * matches; k++) phones.push(new Phone(phones.length));
  if (phones.length === 2 * matches) clearInterval(opening);
}, 16);

function post(queue: Parcel[], now: number, to: (p: Parcel) => void): void {
  let n = 0;
  while (n < queue.length && (queue[n]?.due ?? Infinity) <= now) {
    const p = queue[n++];
    if (p) to(p);
  }
  if (n > 0) queue.splice(0, n);
}

setInterval(() => {
  const now = performance.now();
  post(down, now, (p) => p.phone.take(p.bytes));
  for (const phone of phones) {
    if (now < phone.next) continue;
    phone.next = Math.max(phone.next + FRAME_MS, now);
    phone.draw(now);
  }
  post(up, performance.now(), (p) => {
    if (!p.phone.socket.destroyed) p.phone.socket.write(p.bytes);
  });
}, 1);

let read = 0;
let written = 0;
setInterval(() => {
  let r = 0;
  let w = 0;
  for (const { socket } of phones) {
    r += socket.bytesRead;
    w += socket.bytesWritten;
  }
  process.send?.({ ...count, read: r - read, written: w - written });
  read = r;
  written = w;
  count.sent = count.heard = 0;
  count.trips = [];
}, 1000);
