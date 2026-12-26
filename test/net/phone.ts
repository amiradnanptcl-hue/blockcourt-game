// A phone without its screen: the game's own connection, lobby and match, for tests that play against a real server.
import { NEUTRAL } from "../../src/sim/match/command";
import { HASH_EVERY } from "../../src/sim/match/online";
import type { ServerMessage } from "../../src/sim/match/wire";
import { Halls } from "../../src/net/halls";
import { Link } from "../../src/net/link";
import { NetMatch } from "../../src/net/netMatch";
import { GuestLobby, GuestPlatform } from "../../src/platform/guestLobby";

const phones: Phone[] = [];

/** Every phone of this test hangs up. */
export function stopPhones(): void {
  for (const p of phones.splice(0)) p.stop();
}

export async function until(done: () => boolean, ms = 3000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!done()) {
    if (Date.now() > deadline) throw new Error(`Waited ${ms} ms`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/** Everything a phone has for playing online, without the screen. */
export class Phone {
  token = "";
  readonly lobby: GuestLobby;
  readonly platform: GuestPlatform;
  readonly link: Link;
  readonly starts: Extract<ServerMessage, { t: "start" }>[] = [];
  readonly other: ServerMessage[] = [];
  match: NetMatch | null = null;
  /** The fastest its own player and the other person's have been seen to go, by what both phones have agreed. */
  readonly fastest = [0, 0];
  thumbs: (tick: number) => number = () => NEUTRAL;
  ups = 0;
  /** What the screen has shown, each time that changed: what is waited for, or that there is no line. */
  readonly shown: string[] = [];
  /** How many steps the match was behind the server's clock in each frame it was drawn in, once under way, by what this phone took that clock to say. */
  readonly behind: number[] = [];
  private loop: ReturnType<typeof setInterval> | null = null;

  /** Where the server is: an address, or a port on this machine, or the ports of several. `code` is that of the invitation this phone's page was opened with. */
  constructor(at: string | number | readonly number[], clock?: () => number, code = "") {
    this.lobby = new GuestLobby(
      (m) => this.link.say(m),
      () => {
        const now = this.lobby.here ? this.lobby.waiting : "no line";
        if (now !== this.shown.at(-1)) this.shown.push(now);
        if (code === "" || !this.lobby.connected) return;
        const asked = code;
        code = "";
        this.lobby.join(asked);
      },
      (token) => (this.token = token),
    );
    this.platform = new GuestPlatform(this.lobby);
    this.link = new Link(new Halls(typeof at === "string" ? [at] : [at].flat().map((p) => `ws://127.0.0.1:${p}`), code), () => this.token, {
      up: () => {
        this.ups++;
        this.lobby.up();
      },
      down: () => this.lobby.down(),
      gone: () => {},
      moving: () => this.lobby.moving(),
      full: () => this.lobby.full(),
      replaced: () => (this.token = ""),
      message: (m) => {
        if (this.lobby.take(m)) return;
        if (m.t === "start") {
          this.starts.push(m);
          this.match = new NetMatch(m, this.link, {
            shown: () => {},
            sure: () => {},
            stepped: (s) => {
              for (const slot of [0, 1]) {
                const p = s.players[s.control[slot]!]!;
                this.fastest[slot] = Math.max(this.fastest[slot]!, Math.hypot(p.vx, p.vz));
              }
            },
          });
        } else this.other.push(m);
      },
      frame: (bytes) => this.match?.session.receive(bytes),
    }, clock);
    this.link.open();
    phones.push(this);
  }

  /** Draws frames, as a phone does, about sixty times a second. */
  play(): void {
    this.loop = setInterval(() => {
      if (!this.match) return;
      const now = performance.now();
      this.match.advance(now, this.thumbs);
      const { tick } = this.match.session.state;
      if (tick > HASH_EVERY) this.behind.push(this.match.tickAt(now) - tick);
    }, 16);
  }

  stop(): void {
    if (this.loop) clearInterval(this.loop);
    this.link.close();
  }
}
