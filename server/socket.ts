// A WebSocket connection to one phone, on Node's own modules and nothing else. It does only
// what this server needs: short messages in, short messages and one long one out, no
// extensions. Anything out of the ordinary from the other end closes the connection.
import { createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Socket } from "node:net";

export interface Peer {
  text(message: string): void;
  bytes(frame: Uint8Array): void;
  /** `code` is what the other end is told of why, from 4000 up. */
  close(code?: number): void;
}

export interface Handlers {
  text(message: string): void;
  bytes(frame: Uint8Array): void;
  /** Called once, however the connection ends. */
  closed(): void;
}

const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const TEXT = 1;
const BINARY = 2;
const CLOSE = 8;
const PING = 9;
const PONG = 10;
/** The longest message a phone may send, in bytes. Nothing it has to say comes near this. */
const LONGEST_IN = 4096;
/** A phone that has let this much pile up unsent is not keeping up, and is dropped. */
const MOST_WAITING = 1 << 20;
/** A phone asks the time every ten seconds at least (src/net/link.ts). One silent for this long has gone. */
const SILENCE_MS = 30_000;
/** How long a phone that has been told goodbye is given to hang up itself. */
const GOODBYE_MS = 2000;

function frame(opcode: number, payload: Uint8Array): Buffer {
  const n = payload.length;
  const head = n < 126 ? 2 : n < 65536 ? 4 : 10;
  const out = Buffer.allocUnsafe(head + n);
  out[0] = 0x80 | opcode;
  if (n < 126) out[1] = n;
  else if (n < 65536) {
    out[1] = 126;
    out.writeUInt16BE(n, 2);
  } else {
    out[1] = 127;
    out.writeUInt32BE(0, 2);
    out.writeUInt32BE(n, 6);
  }
  out.set(payload, head);
  return out;
}

/**
 * Turns a line away. It may be torn off before it has heard why, which must not take the server down with it, and
 * it is not kept for an end that never hangs up.
 */
export function refuse(socket: Socket, why: string): void {
  socket.on("error", () => {});
  socket.end(`HTTP/1.1 ${why}\r\nConnection: close\r\n\r\n`);
  setTimeout(() => socket.destroy(), GOODBYE_MS).unref();
}

/**
 * Answers a request to open a WebSocket. Returns the connection, or null if the request was
 * not a proper one, in which case the socket has been closed.
 */
export function accept(request: IncomingMessage, socket: Socket, head: Buffer, handlers: Handlers): Peer | null {
  const key = request.headers["sec-websocket-key"];
  if (request.method !== "GET" || request.headers.upgrade?.toLowerCase() !== "websocket" || typeof key !== "string" || request.headers["sec-websocket-version"] !== "13") {
    refuse(socket, "400 Bad Request");
    return null;
  }
  const answer = createHash("sha1").update(key + GUID).digest("base64");
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${answer}\r\n\r\n`);
  socket.setNoDelay(true);
  socket.setTimeout(SILENCE_MS);

  let open = true;
  let waiting: Buffer = Buffer.alloc(0);
  // A message that arrives in pieces: its kind and what has come so far.
  let pieces: Buffer[] = [];
  let piecesKind = 0;
  let piecesSize = 0;

  const gone = (): void => {
    open = false;
    waiting = Buffer.alloc(0);
    pieces = [];
    try {
      handlers.closed();
    } catch (err) {
      console.error(err);
    }
  };
  const end = (): void => {
    if (!open) return;
    socket.destroy();
    gone();
  };
  /** Says why, and only then hangs up. A line that is cut while something the phone sent is still unread takes back what was said last. */
  const goodbye = (why: Uint8Array): void => {
    if (!open) return;
    socket.end(frame(CLOSE, why));
    setTimeout(() => socket.destroy(), GOODBYE_MS).unref();
    gone();
  };
  const send = (opcode: number, payload: Uint8Array): void => {
    if (!open) return;
    if (socket.writableLength > MOST_WAITING) {
      end();
      return;
    }
    socket.write(frame(opcode, payload));
  };
  const deliver = (kind: number, payload: Buffer): void => {
    try {
      if (kind === TEXT) handlers.text(payload.toString("utf8"));
      else handlers.bytes(payload);
    } catch (err) {
      // A fault in handling one phone's message must not take the server down with it.
      console.error(err);
      end();
    }
  };
  const take = (chunk: Buffer): void => {
    if (!open) return;
    waiting = waiting.length === 0 ? chunk : Buffer.concat([waiting, chunk]);
    while (open) {
      if (waiting.length < 2) return;
      const b0 = waiting[0] ?? 0;
      const b1 = waiting[1] ?? 0;
      const opcode = b0 & 0x0f;
      const last = (b0 & 0x80) !== 0;
      let length = b1 & 0x7f;
      let at = 2;
      // No extensions were agreed, a phone always masks, and nothing it sends is long.
      if ((b0 & 0x70) !== 0 || (b1 & 0x80) === 0 || length === 127 || (opcode >= CLOSE && (!last || length > 125))) return end();
      if (length === 126) {
        if (waiting.length < 4) return;
        length = waiting.readUInt16BE(2);
        at = 4;
      }
      if (length > LONGEST_IN) return end();
      if (waiting.length < at + 4 + length) return;
      const payload = Buffer.allocUnsafe(length);
      for (let i = 0; i < length; i++) payload[i] = (waiting[at + 4 + i] ?? 0) ^ (waiting[at + (i & 3)] ?? 0);
      waiting = waiting.subarray(at + 4 + length);
      switch (opcode) {
        case TEXT:
        case BINARY:
          if (pieces.length > 0) return end();
          if (last) deliver(opcode, payload);
          else {
            pieces = [payload];
            piecesKind = opcode;
            piecesSize = length;
          }
          break;
        case 0:
          if (pieces.length === 0) return end();
          piecesSize += length;
          if (piecesSize > LONGEST_IN) return end();
          pieces.push(payload);
          if (last) {
            const whole = Buffer.concat(pieces);
            pieces = [];
            deliver(piecesKind, whole);
          }
          break;
        case PING:
          send(PONG, payload);
          break;
        case PONG:
          break;
        case CLOSE:
          return goodbye(new Uint8Array(0));
        default:
          return end();
      }
    }
  };

  // What came along with the request is heard after this returns, when whoever asked for the connection knows of it.
  if (head.length > 0) socket.unshift(head);
  socket.on("data", take);
  // Sockets of Node's web server stay half open when the other end hangs up without a goodbye. It has no more to say.
  socket.on("end", end);
  socket.on("close", end);
  socket.on("error", end);
  socket.on("timeout", end);

  const encoder = new TextEncoder();
  return {
    text: (message) => send(TEXT, encoder.encode(message)),
    bytes: (bytes) => send(BINARY, bytes),
    close: (code) => goodbye(code === undefined ? new Uint8Array(0) : Uint8Array.of(code >> 8, code & 0xff)),
  };
}
