// The match server on the network: an HTTP server that answers a health check and opens a
// WebSocket to each phone, and a clock that keeps the lobby and its matches moving. The season's server
// is behind the same address, at /season. Here it keeps everything in memory: it is for trying things out.
import { randomBytes, randomInt } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { Lobby, ROOM, type Room, voidLine } from "./lobby";
import { networkOutside } from "./network";
import { check, type Checked } from "./season/checker";
import { heed, Office } from "./season/office";
import { reportPage } from "./season/report";
import { MemoryShelf } from "./season/shelf";
import { Tables } from "./season/tables";
import { accept, type Peer, refuse } from "./socket";
import { type Answer, MOST_LETTERS, type SentMatch } from "../src/sim/season/talk";

export interface Served {
  readonly port: number;
  readonly lobby: Lobby;
  /** Where the page is that says who comes back. */
  report(): Promise<string>;
  close(): Promise<void>;
}

export interface ServeOptions {
  /** 0 picks any free port. */
  port: number;
  /** The web addresses a page may come from to use this server. Empty lets any page in, which is for development only. */
  origins: readonly string[];
  /** Which hall this is, and how much it holds. */
  room?: Partial<Room>;
  /**
   * The header in which something that stands in front of this server says where each phone is, as the host's own way in does.
   * Without it nobody can be told from anybody else there, and there are no limits for one network (server/network.ts).
   */
  addressHeader?: string;
  /** The country that everybody is in, as two letters. At home nobody says where a phone is. */
  country?: string;
  /** So long it waits for whoever does not finish what they are saying, in milliseconds. */
  patience?: number;
}

/**
 * How often the lobby's clock runs: about once a step. On a long line the steps are made final by this clock,
 * and on a very long one a phone has to wait for them: its picture then moves no more evenly than the clock does.
 */
export const TICK_MS = 8;

/** So often one network may ask something of the season's server in a minute, as on Cloudflare (cloud/season.jsonc). */
const ASKS = 60;
/** So many matches may wait to be played again. Each takes a fifth of a second or so, and a phone waits nine (src/net/post.ts). */
const WAITING = 20;
const PATIENCE = 15_000;
const DAY = 86_400_000;

const say = (response: ServerResponse, status: number, text: string, headers: Record<string, string> = {}): void => {
  response.writeHead(status, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...headers });
  response.end(text);
};

/** The share of all phones that may come from one network at once. A telephone company may have hundreds of its people behind one address. */
const SHARE = 0.1;
/** Matches that somebody has made void on purpose are not written down for ever. */
const MOST_VOIDS = 50;

export function serve(options: ServeOptions): Promise<Served> {
  const peers = new Map<number, Peer>();
  /** How many there are from each network that is known. */
  const networks = new Map<string, number>();
  const room = { ...ROOM, ...options.room };
  const each = Math.ceil(room.phones * SHARE);
  const header = options.addressHeader?.toLowerCase() ?? "";
  // More than the hall holds: each phone that finds it full comes in for a moment, to be told so in a way a page can read.
  const most = Math.ceil(room.phones * 1.25) + 100;
  let conns = 0;
  let voids = 0;
  const now = (): number => performance.now();
  const fromOf = (request: IncomingMessage): string => {
    // Where it has come by way of several, the last has added its word at the end. What stands before that is anybody's.
    const said = header === "" ? undefined : String(request.headers[header] ?? "").split(",").at(-1)?.trim();
    return networkOutside(said || (request.socket.remoteAddress ?? ""));
  };
  const lobby = new Lobby(
    {
      text: (conn, message) => peers.get(conn)?.text(message),
      bytes: (conn, frame) => peers.get(conn)?.bytes(frame),
      close: (conn, code) => {
        const peer = peers.get(conn);
        peers.delete(conn);
        peer?.close(code);
      },
    },
    { random: () => randomInt(0, 0x1_0000_0000), token: () => randomBytes(16).toString("base64url") },
    room,
  );

  // The day is only so long on Cloudflare. Here there is as much of it as anybody wants.
  const tables = new Tables(new MemoryShelf(), { requests: Infinity, rows: Infinity });
  const office = new Office(tables);
  /** How often each network that is known has asked in this minute. */
  const asks = new Map<string, number>();
  let minute = -1;
  /** Matches are played again one after the other and a little at a time, since whoever is playing one here is served by the same machine. */
  let last: Promise<unknown> = Promise.resolve();
  let waiting = 0;
  const others = (): Promise<void> => new Promise((go) => setImmediate(go));
  const again = (match: SentMatch, at: number): Promise<Checked | null> => {
    waiting++;
    const done = last.then(() => check(match, at, others)).finally(() => waiting--);
    last = done.catch(() => {});
    return done;
  };
  const answer = async (text: string, from: string): Promise<Answer> => {
    const at = Date.now();
    const ask = heed(text);
    if (typeof ask === "string") return { t: ask };
    if (Math.floor(at / 60_000) !== minute) asks.clear();
    minute = Math.floor(at / 60_000);
    const asked = (asks.get(from) ?? 0) + 1;
    if (from !== "") asks.set(from, asked);
    if (asked > ASKS || (ask.match && waiting >= WAITING)) return { t: "wait" };
    return office.hear(ask, options.country ?? "", at, ask.match ? await again(ask.match, at) : null);
  };
  const report = async (): Promise<string> => `/season/report/${await office.password()}`;

  const patience = options.patience ?? PATIENCE;
  const limits = { headersTimeout: patience, requestTimeout: patience, connectionsCheckingInterval: Math.ceil(patience / 3) };
  const http: Server = createServer(limits, (request, response) => {
    const { method, url = "" } = request;
    if (method === "GET" && url === "/") say(response, 200, `BlockCourt match server\n${lobby.online} online, ${lobby.matches} matches\n`);
    // Whoever hangs up in the middle of a word is let go.
    else if (method === "POST" && url === "/season") hear(request, response).catch(() => response.destroy());
    else if (method === "GET" && url.startsWith("/season/report/")) {
      void report().then((path) => {
        const read = tables.report(Date.now());
        if (url === path && read !== "closed") say(response, 200, reportPage(read, Date.now()), { "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" });
        else say(response, 404, "Not found\n");
      });
    } else say(response, 404, "Not found\n");
  });

  /** A phone asks something of the season's server. */
  async function hear(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const { origin } = request.headers;
    if (options.origins.length > 0 && (origin === undefined || !options.origins.includes(origin))) {
      say(response, 403, "Not from there\n");
      return;
    }
    let text = "";
    request.setEncoding("utf8");
    for await (const part of request) {
      text += part as string;
      if (text.length > MOST_LETTERS) {
        say(response, 413, "Too long\n", { connection: "close" });
        request.destroy();
        return;
      }
    }
    say(response, 200, JSON.stringify(await answer(text, fromOf(request))), { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": origin ?? "*", vary: "Origin" });
  }
  http.on("upgrade", (request, socket: Socket, head) => {
    const origin = request.headers.origin;
    const from = fromOf(request);
    const same = networks.get(from) ?? 0;
    if ((options.origins.length > 0 && (typeof origin !== "string" || !options.origins.includes(origin))) || peers.size >= most || (from !== "" && same >= each)) {
      refuse(socket, "403 Forbidden");
      return;
    }
    const conn = ++conns;
    const peer = accept(request, socket, head, {
      text: (message) => lobby.text(conn, message, now()),
      bytes: (frame) => lobby.bytes(conn, frame, now()),
      closed: () => {
        if (from !== "") {
          const left = (networks.get(from) ?? 1) - 1;
          if (left > 0) networks.set(from, left);
          else networks.delete(from);
        }
        if (peers.delete(conn)) lobby.closed(conn, now());
      },
    });
    if (!peer) return;
    peers.set(conn, peer);
    if (from !== "") networks.set(from, same + 1);
    lobby.open(conn, now(), from);
  });

  const clock = setInterval(() => {
    lobby.tick(now());
    // A match that came to nothing is written down, so that the cause can be found.
    for (let v = lobby.voided.shift(); v; v = lobby.voided.shift()) if (++voids <= MOST_VOIDS) console.warn(voidLine(v));
  }, TICK_MS);
  const night = setInterval(() => void office.tidy(others), DAY);

  return new Promise((resolve, reject) => {
    http.once("error", reject);
    http.listen(options.port, () => {
      resolve({
        port: (http.address() as AddressInfo).port,
        lobby,
        report,
        close: () =>
          new Promise<void>((done) => {
            clearInterval(clock);
            clearInterval(night);
            for (const peer of peers.values()) peer.close();
            peers.clear();
            http.close(() => done());
            http.closeAllConnections();
          }),
      });
    });
  });
}
