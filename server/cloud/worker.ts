// The match server's door on Cloudflare, and the hall behind it. Every request comes to the door first, wherever in the world
// it is nearest. It lets in the game's own pages, not too many at a time from one network, and passes them on to the hall:
// one object, in one place, that everybody meets in. What it is told is in wrangler.jsonc.
import { networkOf } from "../network";
import { CloudHall, type Line, type Store } from "./hall";

/** What Cloudflare gives the door to work with: see wrangler.jsonc. */
export interface Env {
  /** The halls. Each has a name, and there is one of each name in the whole world. */
  HALLS: {
    idFromName(name: string): object;
    get(id: object, options: { locationHint: string }): { fetch(request: Request): Promise<Response> };
  };
  /** Counts how often each network knocks. */
  DOOR: { limit(options: { key: string }): Promise<{ success: boolean }> };
  /** The web addresses the game is served from, separated by commas. Only pages from those may connect. */
  ORIGINS: string;
  /** The part of the world to put the hall in, near its players. With another, everybody meets in a new hall there. */
  REGION: string;
}

/** The two ends of a new WebSocket: the first goes to the phone. */
declare const WebSocketPair: new () => { 0: Line; 1: Line };

const say = (status: number, text: string): Response =>
  new Response(`${text}\n`, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });

const isUpgrade = (request: Request): boolean => request.headers.get("Upgrade")?.toLowerCase() === "websocket";
const addressOf = (request: Request): string => request.headers.get("CF-Connecting-IP") ?? "";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    const joining = isUpgrade(request) && pathname === "/";
    if (joining) {
      const origins = env.ORIGINS.split(",").map((o) => o.trim());
      const origin = request.headers.get("Origin") ?? "";
      if (origin === "" || !origins.includes(origin)) return say(403, "Not from there");
    } else {
      // Those who only look round, as many do at every address there is, are no business of the hall's.
      if (request.method !== "GET" || (pathname !== "/" && pathname !== "/now")) return say(404, "Not found");
      if (pathname === "/") return say(200, "BlockCourt match server");
    }
    if (!(await env.DOOR.limit({ key: networkOf(addressOf(request)) })).success) return say(429, "Too many tries. Wait a minute");
    try {
      return await env.HALLS.get(env.HALLS.idFromName(`hall 0 ${env.REGION}`), { locationHint: env.REGION }).fetch(request);
    } catch (err) {
      console.error("The hall cannot be had:", err);
      return say(503, "Closed for now");
    }
  },
};

/** The hall as Cloudflare runs it. */
export class Hall {
  private readonly hall: CloudHall;

  constructor(ctx: { storage: Store; blockConcurrencyWhile(work: () => Promise<void>): Promise<void> }) {
    this.hall = new CloudHall(ctx.storage);
    // Nobody comes in until it has what the last one put by.
    void ctx.blockConcurrencyWhile(() => this.hall.wake());
  }

  async fetch(request: Request): Promise<Response> {
    if (!isUpgrade(request)) return new Response(this.hall.report, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
    const pair = new WebSocketPair();
    if (!this.hall.enter(pair[1], addressOf(request))) return say(503, "Too many here");
    return new Response(null, { status: 101, webSocket: pair[0] } as ResponseInit);
  }
}
