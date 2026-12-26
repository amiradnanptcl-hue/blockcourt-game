// The connection to the match server. It keeps itself up: a line that drops is tried again
// with the same guest token, so the server knows who has come back. It also keeps time, by
// asking the server what its clock says and allowing for the journey there and back. A phone's
// own clock may stand still while the phone sleeps: which browsers let it is not settled, so
// what it knew of the server's is thrown away when an answer shows it cannot be so any more.
// Which of the servers it goes to, where there are several, is up to Halls, and by which way in to knock.
import { PROTOCOL } from "../sim/match/online";
import type { TeamId } from "../sim/match/teams";
import { FULL, parseServerMessage, REPLACED, type ClientMessage, type ServerMessage } from "../sim/match/wire";
import type { Wear } from "../sim/season/wear";
import type { Halls } from "./halls";
import { knock, READ_MS, shut } from "./knock";

export interface LinkHandlers {
  /** Connected, and hello has been said. */
  up(): void;
  /** The connection has gone. It is being tried again. */
  down(): void;
  /** There has been none for a good while: see `gone`. */
  gone(): void;
  /** It has gone because this phone is on its way to another hall. That is done in a moment, and no fault: `up` or `down` follows. */
  moving(): void;
  /** There is no room anywhere just now, and the connection is down. The halls are asked again in a while. */
  full(): void;
  /** The guest this page was has come in from another page, and is that page's from now on. The token is to be forgotten. */
  replaced(): void;
  message(m: ServerMessage): void;
  /** A frame of a match. The bytes belong to the caller. */
  frame(bytes: Uint8Array): void;
}

/** How often the server is asked the time while a match is on or waited for, or somebody looks at who is online. */
const PING_MS = 2000;
/** And how often while nothing is going on: enough to be counted, and to find that the line has died. */
const IDLE_PING_MS = 10_000;
/** The first few come quickly, so the clock is known before a match can start. */
const QUICK_PINGS = 5;
const QUICK_PING_MS = 150;
/** The clock is taken from the quickest of this many journeys: the one least held up on the way. */
const SAMPLES = 8;
/** Nothing heard for this long after the next answer was due and the line is taken to be dead, whatever the socket says. */
const DEAD_MS = 4000;
/** An answer this long on its way says nothing of the time. */
const STALE_MS = 6000;
/** A look at the line that comes this much too late says that the page was busy, or the phone asleep. */
const LATE_MS = 200;
/** A phone that has just woken gives its line no longer than this to show that it is still there. */
const WOKEN_MS = 1500;
/** A try at connecting that has had no answer for this long, by any way in, is given up for another. The second way starts a second later than the first. */
const TRY_MS = 5000;
/** Two answers that disagree by more than this, beyond what their journeys explain, are from either side of a sleep. */
const SLEPT_MS = 20;
/**
 * How long before each next try, give or take half. When a server starts again everybody it had is cut off in the same
 * moment, and must not all come back in the same one. While somebody waits for a line only the first five are used. A
 * page that is left open somewhere with nobody waiting goes on to the longer ones: a server may have to count every try.
 */
const RETRY_MS = [300, 600, 1200, 2500, 5000, 10_000, 20_000, 30_000];
const PRESSING = 5;
/** Without a line for this long, the page is told that there is none. */
const GONE_MS = 8000;
/** A page out of sight for this long lets its line go. The server starts no match for it, and keeps what it waits for. */
const REST_MS = 60_000;
/** The same when every hall is full. There may be thousands waiting, and each try is one more thing for a busy server to do. */
const FULL_MS = 20_000;
/** Somebody who has asked for a match with anyone, and waited this long, is taken to where others gather. */
const ALONE_MS = 7000;

export class Link {
  /** The server's clock less this phone's, in milliseconds. Only good once `rtt` is known. */
  offset = 0;
  /** The time there and back, in milliseconds, or -1 before it has been measured. */
  rtt = -1;
  /** The server has not answered for a good while, however often it was tried. It goes on being tried. */
  gone = false;

  /** The line, while there is one. */
  private ws: WebSocket | null = null;
  /** One is being tried for. This gives that up. */
  private knocking: (() => void) | null = null;
  private hidden = false;
  private often = false;
  private wanted = false;
  private moving = false;
  /** Its person has left a match, and the server has not been told: there was no line to say so on. */
  private left = false;
  /** When this phone asked for a match with anyone, or 0 when it is not waiting for one. */
  private seeking = 0;
  /** The team its person plays with and what they have put on, once that is known. */
  private side: { club: TeamId; wear: Wear } | null = null;
  private tries = 0;
  private pings = 0;
  /** When the next one is due, when anything was last heard, and when the line is to be looked at again. */
  private due = 0;
  private heard = 0;
  private look = 0;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private pinger: ReturnType<typeof setTimeout> | null = null;
  private trying: ReturnType<typeof setTimeout> | null = null;
  private missing: ReturnType<typeof setTimeout> | null = null;
  private resting: ReturnType<typeof setTimeout> | null = null;
  private readonly rtts = new Float64Array(SAMPLES);
  private readonly offsets = new Float64Array(SAMPLES);
  private samples = 0;

  /**
   * `token` is asked each time the line comes up for the guest token kept from before, or "".
   * `clock` is the phone's own, in milliseconds: the one the match is drawn by.
   */
  constructor(
    private readonly halls: Halls,
    private readonly token: () => string,
    private readonly handlers: LinkHandlers,
    private readonly clock: () => number = () => performance.now(),
  ) {}

  get connected(): boolean {
    return this.ws !== null;
  }

  open(): void {
    if (this.wanted) return;
    this.wanted = true;
    this.halls.begin(this.token());
    this.miss();
    this.connect();
  }

  /** Stops for good. */
  close(): void {
    this.wanted = false;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    if (this.resting) clearTimeout(this.resting);
    this.resting = null;
    this.found();
    this.let();
  }

  /** Lets this connection go and makes a new one: for a line that has gone quiet or said something that cannot be so. */
  drop(): void {
    if (!this.wanted) return;
    this.lost();
  }

  /**
   * Nobody can see the game: its page is out of sight, or still behind its loading screen. The server is told, so that it
   * starts no match for somebody who is not looking. If that goes on the line is let go, and none is tried for until it ends.
   */
  rest(): void {
    this.hidden = true;
    this.found();
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.resting ??= setTimeout(() => {
      this.resting = null;
      this.down();
    }, REST_MS);
    if (!this.ws) return;
    this.due = -Infinity;
    this.ping();
  }

  /**
   * The game is on show, or is so again, and the phone may have slept. The server's clock is asked for at
   * once, a line that was lost is tried again at once, and one that died without a word is
   * found out sooner than one that goes quiet in play.
   */
  wake(): void {
    this.hidden = false;
    if (this.resting) clearTimeout(this.resting);
    this.resting = null;
    if (!this.wanted) return;
    if (this.ws) this.prove();
    else if (!this.knocking) this.hurry();
  }

  /** Tries at once, however long it meant to wait. */
  private hurry(): void {
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.tries = 0;
    this.halls.begin(this.token());
    this.miss();
    this.connect();
  }

  /** There is no line, and somebody who would like to know if that goes on. */
  private miss(): void {
    if (this.gone || this.hidden) return;
    this.missing ??= setTimeout(() => {
      this.missing = null;
      this.gone = true;
      this.handlers.gone();
    }, GONE_MS);
  }

  /** A server has answered, or there is nobody to tell that none does. */
  private found(): void {
    if (this.missing) clearTimeout(this.missing);
    this.missing = null;
    this.gone = false;
  }

  /**
   * `often` while a match is on or waited for, when the server has to know who is there and the clock must be right.
   * The rest of the time a phone that says little is a phone whose battery lasts.
   */
  pace(often: boolean): void {
    if (often === this.often) return;
    this.often = often;
    if (!often) return;
    if (this.ws) {
      // Until now an answer every so often was all that was asked of the line.
      this.heard = this.clock();
      this.prove();
    } else if (this.wanted && !this.knocking) this.hurry();
  }

  /** The line has been quiet: asks for the time at once, and gives the answer little time to come. */
  private prove(): void {
    this.heard = Math.min(this.heard, this.clock() - this.every - DEAD_MS + WOKEN_MS);
    this.pings = 0;
    this.due = -Infinity;
    this.ping();
  }

  private get every(): number {
    return this.often ? PING_MS : IDLE_PING_MS;
  }

  /** Its person plays with this team from the next match on, with this on. The server is told now, and again each time the line comes up. */
  wear(club: TeamId, wear: Wear): void {
    this.side = { club, wear };
    this.say({ t: "club", club, wear });
  }

  say(m: ClientMessage): void {
    if (m.t === "leave") {
      this.halls.bound = false;
      this.left = !this.ws;
    } else if (m.t === "quick") this.seeking = this.clock();
    else if (m.t === "cancel" || m.t === "invite" || m.t === "join" || m.t === "ask") this.seeking = 0;
    this.ws?.send(JSON.stringify(m));
  }

  /** Sends a frame of a match. The bytes are copied before this returns. */
  send(frame: Uint8Array): void {
    this.ws?.send(frame as Uint8Array<ArrayBuffer>);
  }

  private connect(): void {
    this.trying = setTimeout(() => (this.trying = setTimeout(() => this.lost(), READ_MS)), TRY_MS);
    this.knocking = knock(
      this.halls.ways,
      (ws, way) => {
        this.halls.by(way);
        this.opened(ws);
      },
      () => this.lost(),
    );
  }

  private opened(ws: WebSocket): void {
    if (this.trying) clearTimeout(this.trying);
    this.trying = this.knocking = null;
    this.ws = ws;
    ws.binaryType = "arraybuffer";
    ws.onmessage = (e: MessageEvent) => {
      this.heard = this.clock();
      if (typeof e.data !== "string") {
        this.handlers.frame(new Uint8Array(e.data as ArrayBuffer));
        return;
      }
      const m = parseServerMessage(e.data);
      if (!m) return;
      if (m.t === "pong") {
        // Only a server that answers is one to hurry back to. One that turns this page away is asked less and less often.
        this.tries = 0;
        this.found();
        this.timed(m.a, m.b);
      } else if (m.t === "welcome") {
        this.moving = false;
        this.halls.in();
        this.halls.bound = m.match && !this.left;
        // The server is about to bring this phone back into a match that its person has left.
        if (m.match && this.left) this.ws?.send(JSON.stringify({ t: "leave" } satisfies ClientMessage));
        else this.left = false;
      } else if (m.t === "start") {
        if (m.resume && this.left) {
          this.left = false;
          return;
        }
        this.halls.bound = true;
        this.seeking = 0;
      } else if (m.t === "ended" || m.t === "void") this.halls.bound = false;
      this.handlers.message(m);
    };
    ws.onclose = (e: CloseEvent) => {
      if (e.code === REPLACED) this.handlers.replaced();
      if (e.code === FULL) this.turned();
      else this.lost();
    };
    ws.onerror = () => this.lost();
    this.pings = this.samples = 0;
    this.due = -Infinity;
    this.heard = this.clock();
    this.say({ t: "hello", v: PROTOCOL, ...this.halls.card(this.token()), ...(this.hidden ? { hid: true } : {}), ...this.side });
    this.handlers.up();
    this.ping();
  }

  /** The line has gone, or there was none to be had. It is tried again after a wait. */
  private lost(): void {
    this.down();
    this.halls.lost();
    this.miss();
    this.again();
  }

  /** There is no room here for this phone: at once to the next hall, or after a good while if that was the last. */
  private turned(): void {
    if (this.halls.full()) {
      this.move();
      return;
    }
    this.down();
    this.found();
    this.handlers.full();
    this.again(FULL_MS);
  }

  /** To the hall that has just been picked. */
  private move(): void {
    this.let();
    if (!this.moving) this.handlers.moving();
    this.moving = true;
    this.connect();
  }

  private down(): void {
    const was = this.ws !== null || this.moving;
    this.let();
    this.moving = false;
    if (was) this.handlers.down();
  }

  /** Lets go of the line, or of the tries for one, without a word to anyone. */
  private let(): void {
    const ws = this.ws;
    this.ws = null;
    this.knocking?.();
    this.knocking = null;
    if (this.pinger) clearTimeout(this.pinger);
    this.pinger = null;
    if (this.trying) clearTimeout(this.trying);
    this.trying = null;
    if (ws) shut(ws);
  }

  private again(ms = RETRY_MS[Math.min(this.tries, (this.often ? PRESSING : RETRY_MS.length) - 1)] ?? 5000): void {
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    if (this.hidden) return;
    const wait = ms * (0.5 + Math.random());
    this.tries++;
    this.retry = setTimeout(() => {
      this.retry = null;
      if (this.wanted && !this.ws && !this.knocking) this.connect();
    }, wait);
  }

  /** Asks for the time if that is due, and comes back when it is next, or when the line has been quiet for too long. */
  private ping(): void {
    if (!this.ws) return;
    if (this.pinger) clearTimeout(this.pinger);
    const now = this.clock();
    const dead = this.heard + this.every + DEAD_MS;
    if (now > dead) {
      if (now > this.look + LATE_MS) {
        this.look = now + READ_MS;
        this.pinger = setTimeout(() => this.ping(), READ_MS);
      } else this.drop();
      return;
    }
    if (this.seeking > 0 && now - this.seeking > ALONE_MS) {
      this.seeking = now;
      if (this.halls.again()) {
        this.move();
        return;
      }
    }
    // What was due by a clock that has since gone back, as one does that stood still while the phone slept, is due now.
    if (now >= this.due || this.due > now + this.every) {
      this.say(this.hidden ? { t: "ping", a: now, hid: true } : { t: "ping", a: now });
      this.pings++;
      this.due = now + (this.pings < QUICK_PINGS ? QUICK_PING_MS : this.every);
    }
    this.look = Math.min(this.due, dead + 1);
    this.pinger = setTimeout(() => this.ping(), this.look - now);
  }

  /** An answer to a ping sent at `a` by this phone's clock, when the server's said `b`. */
  private timed(a: number, b: number): void {
    const rtt = this.clock() - a;
    if (!(rtt >= 0) || rtt > STALE_MS) return;
    const offset = b - (a + rtt / 2);
    // Each answer is out by half its journey at most. If this one and the best so far cannot both
    // be right, this phone's clock has stood still since, and all from before that is worth nothing.
    if (this.samples > 0 && Math.abs(offset - this.offset) > (rtt + this.rtt) / 2 + SLEPT_MS) {
      this.samples = 0;
      this.pings = 0;
    }
    const at = this.samples % SAMPLES;
    this.rtts[at] = rtt;
    this.offsets[at] = offset;
    this.samples++;
    // The quickest journey of the last few was the least held up, so its answer is the truest.
    let best = 0;
    const n = Math.min(this.samples, SAMPLES);
    for (let i = 1; i < n; i++) if ((this.rtts[i] ?? 0) < (this.rtts[best] ?? 0)) best = i;
    this.rtt = this.rtts[best] ?? rtt;
    this.offset = this.offsets[best] ?? 0;
  }
}
