// One hall of the match server on Cloudflare: there, what server/serve.ts is on a machine of our own. The lobby and the
// matches in it are the same. Three things are not.
//
// Cloudflare stops a hall that has had nobody in it for a minute or two, and now and then one that has. The next visitor
// starts it again, and only what was put by is still there: the invitations that are out as links.
//
// Use is free up to a limit for each day, and past it nothing gets through until midnight, UTC. So the hall counts what it
// uses, and starts no match that it might not be able to finish. Nor does it let any one network use up the day for all.
//
// And whoever looks after the sockets here is Cloudflare: nothing in this file knows how a WebSocket works.
import { isTeam } from "../../src/sim/match/teams";
import { Lobby, type OpenInvitation, type Room, voidLine } from "../lobby";
import { networkOf } from "../network";

/** One end of a WebSocket, as Cloudflare hands it over. */
export interface Line {
  binaryType: string;
  /** From now on what the phone says is given to whoever listens. */
  accept(): void;
  /** It is sent after this returns, so the bytes must not be written over. Throws once the line has ended. */
  send(message: string | Uint8Array): void;
  close(code?: number): void;
  addEventListener(type: "message", heard: (e: { data: string | ArrayBuffer }) => void): void;
  addEventListener(type: "close" | "error", over: () => void): void;
}

/** Where the hall puts by what has to outlive it. */
export interface Store {
  get<T>(key: string): Promise<T | undefined>;
  /** With `allowUnconfirmed` nothing that is said meanwhile waits until this is safe on a disk. */
  put(key: string, value: unknown, options?: { allowUnconfirmed: boolean }): Promise<void>;
}

export interface Limits {
  room?: Partial<Room>;
  /** Connections at once from one network. A whole school may be behind one address. */
  each?: number;
  /** The day's allowance, in requests as Cloudflare counts them. */
  requests?: number;
}

/**
 * One hall here takes a thousand messages a second or so, and a match is some thirty.
 * A thumb that never rests makes a frame for each of the 120 steps in a second, and there are eleven more. No honest phone goes on sending more.
 */
export const ROOM: Partial<Room> = { phones: 500, matches: 16, frames: 160 };
const EACH = 60;
/** The hall's part of the 100,000 that the free plan gives an account for a day (the season's tables have the rest: server/season/tables.ts), and the share of it that is kept for the matches that are on. */
const REQUESTS = 70_000;
const KEPT_BACK = 0.1;
/** The share of it that one network may use before it can start no more matches, and before nobody from there is heard any more: those it is in come to their end in between. */
const SHARE = 0.25;
const SHARE_AT_MOST = 0.3;
/** A connection counts as one request, and so do this many messages from a phone. What the hall says is free. */
const MESSAGES = 20;

/** About once a step while there is a match (see TICK_MS in ../serve.ts), and now and then while there is none. */
const STEP_MS = 8;
const LOOK_MS = 1000;
/** The longest message a phone may send. Nothing it has to say comes near this. */
const LONGEST_IN = 4096;
/** A phone asks the time every ten seconds at least (src/net/link.ts). One silent for this long has gone. */
const SILENCE_MS = 30_000;
/** What has been used is put by each time it has grown by so much, and by less when the last person leaves: the hall may be stopped then. */
const PUT_EACH = 500;
const PUT_LAST = 20;
/** A fault that comes again with every step is not written down for ever, nor are matches that somebody has made void on purpose. */
const MOST_FAULTS = 50;
const MOST_VOIDS = 50;

const INVITATIONS = "invitations";
const TODAY = "day";
const DAY_MS = 24 * 3600_000;
const OVER_FOR_TODAY = "Online play is full for today. Play the computer now, and come back tomorrow";

interface Phone {
  line: Line;
  from: string;
  heard: number;
}

/** What a day has cost so far, and what it was for. */
interface Day {
  day: number;
  used: number;
  matches: number;
}

type Bag = Record<string, unknown>;
const bag = (v: unknown): Bag => (typeof v === "object" && v !== null ? (v as Bag) : {});
const number = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** What an earlier hall put by, less anything that this one cannot read. */
function invitationsFrom(put: unknown): OpenInvitation[] {
  if (!Array.isArray(put)) return [];
  return put.flatMap((one: unknown) => {
    const { code, token, id, name, club, seen } = bag(one);
    const whole = typeof code === "string" && typeof token === "string" && typeof id === "string" && typeof name === "string" && isTeam(club) && number(seen);
    return whole ? [{ code, token, id, name, club, seen }] : [];
  });
}

export class CloudHall {
  private readonly lobby: Lobby;
  private readonly phones = new Map<number, Phone>();
  /** How many of them each network has, and what it has used of the day so far. */
  private readonly networks = new Map<string, number>();
  private readonly spent = new Map<string, number>();
  /** Lines that failed as they were written to. They are let go of once whatever was being said has been. */
  private readonly failed: number[] = [];
  private readonly each: number;
  private readonly most: number;
  private readonly requests: number;
  private conns = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  private every = 0;
  private looked = 0;
  private faults = 0;
  private voids = 0;
  private today: Day = { day: 0, used: 0, matches: 0 };
  /** What is on the shelf: the invitations as text, and the day's use. */
  private shelved = "[]";
  private shelvedUse = 0;
  /** How many of the lobby's matches have been counted for the day. */
  private counted = 0;

  constructor(
    private readonly store: Store,
    { room, each = EACH, requests = REQUESTS }: Limits = {},
  ) {
    const holds = { ...ROOM, ...room };
    this.each = each;
    this.requests = requests;
    // More than the hall holds: each phone that finds it full comes in for a moment, to be told so in a way a page can read.
    this.most = Math.ceil((holds.phones ?? 0) * 1.25) + 100;
    this.lobby = new Lobby(
      {
        text: (conn, message) => this.send(conn, message),
        // The relay writes over its buffer as soon as this returns.
        bytes: (conn, frame) => this.send(conn, frame.slice()),
        close: (conn, code) => this.hangUp(conn, code),
      },
      {
        random: () => crypto.getRandomValues(new Uint32Array(1))[0] ?? 0,
        token: () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/[+/=]/g, (c) => (c === "+" ? "-" : c === "/" ? "_" : "")),
      },
      holds,
    );
  }

  get online(): number {
    return this.phones.size;
  }

  /** What the day has cost so far, in requests. */
  get used(): number {
    return this.today.used;
  }

  /** How things are, for whoever looks after this. */
  get report(): string {
    this.date(Date.now());
    const matches = (n: number): string => `${n} ${n === 1 ? "match" : "matches"}`;
    const { used } = this.today;
    return `BlockCourt match server\n${this.online} online, ${matches(this.lobby.matches)}\nToday: ${matches(this.today.matches)}, ${Math.round(used).toLocaleString("en-GB")} of ${this.requests.toLocaleString("en-GB")} requests\n`;
  }

  /** Takes over what the last hall put by. Nobody may come in before this is done. */
  async wake(): Promise<void> {
    const [out, day] = await Promise.all([this.store.get<unknown>(INVITATIONS), this.store.get<unknown>(TODAY)]);
    this.lobby.resume(invitationsFrom(out), Date.now());
    this.shelved = JSON.stringify(this.lobby.invitations);
    const was = bag(day);
    if (number(was["day"]) && number(was["used"]) && number(was["matches"])) this.today = { day: was["day"], used: was["used"], matches: was["matches"] };
    this.shelvedUse = this.today.used;
    this.date(Date.now());
  }

  /** A phone has connected, from this address. False if it cannot come in, and then its line has not been touched. */
  enter(line: Line, address: string): boolean {
    const now = Date.now();
    this.date(now);
    const from = networkOf(address);
    const same = this.networks.get(from) ?? 0;
    if (same >= this.each || this.phones.size >= this.most || this.done(from)) return false;
    const conn = ++this.conns;
    this.phones.set(conn, { line, from, heard: now });
    this.networks.set(from, same + 1);
    line.binaryType = "arraybuffer";
    line.addEventListener("message", (e) => this.safely(() => this.hear(conn, e.data)));
    line.addEventListener("close", () => this.safely(() => this.over(conn)));
    line.addEventListener("error", () => this.safely(() => this.over(conn)));
    line.accept();
    this.lobby.open(conn, now, from);
    this.count(1, now, from);
    this.keepTime();
    return true;
  }

  private hear(conn: number, data: string | ArrayBuffer): void {
    const phone = this.phones.get(conn);
    if (!phone) return;
    const now = Date.now();
    phone.heard = now;
    this.count(1 / MESSAGES, now, phone.from);
    if (this.done(phone.from) || (typeof data === "string" ? data.length : data.byteLength) > LONGEST_IN) this.over(conn);
    else if (typeof data === "string") {
      this.lobby.text(conn, data, now);
      // That may have started a match.
      this.keepTime();
    } else this.lobby.bytes(conn, new Uint8Array(data), now);
    this.writeDown();
  }

  private send(conn: number, message: string | Uint8Array): void {
    try {
      this.phones.get(conn)?.line.send(message);
    } catch {
      this.failed.push(conn);
    }
  }

  /** The lobby is done with this phone, or never let it in. */
  private hangUp(conn: number, code = 1000): void {
    const phone = this.phones.get(conn);
    if (!phone) return;
    this.phones.delete(conn);
    const same = (this.networks.get(phone.from) ?? 1) - 1;
    if (same > 0) this.networks.set(phone.from, same);
    else this.networks.delete(phone.from);
    try {
      phone.line.close(code);
    } catch {
      // It has ended already.
    }
  }

  /** This phone's line has ended, or is to. */
  private over(conn: number): void {
    if (!this.phones.has(conn)) return;
    this.hangUp(conn);
    this.lobby.closed(conn, Date.now());
    this.putBy();
    this.keepTime();
  }

  /** Whatever goes wrong with one phone or one match, the others play on. */
  private safely(work: () => void): void {
    try {
      work();
      for (let conn = this.failed.pop(); conn !== undefined; conn = this.failed.pop()) this.over(conn);
    } catch (err) {
      if (++this.faults <= MOST_FAULTS) console.error("Fault in the hall:", err);
    }
  }

  /** The clock runs only while there is something for it to do: with none running and nobody here, Cloudflare may stop the hall, and then the day's allowance is not used either. */
  private keepTime(): void {
    const every = this.lobby.matches > 0 ? STEP_MS : this.phones.size > 0 ? LOOK_MS : 0;
    if (every === this.every) return;
    this.every = every;
    clearInterval(this.timer);
    this.timer = every === 0 ? undefined : setInterval(() => this.safely(() => this.tick()), every);
  }

  private tick(): void {
    const now = Date.now();
    this.lobby.tick(now);
    if (now - this.looked >= LOOK_MS || now < this.looked) {
      this.looked = now;
      this.look(now);
    }
    this.keepTime();
  }

  private look(now: number): void {
    for (const [conn, phone] of this.phones) if (now - phone.heard > SILENCE_MS) this.over(conn);
    this.date(now);
    this.putBy();
  }

  /** A match that came to nothing is written down at once: the hall may be stopped as soon as its people have gone. */
  private writeDown(): void {
    for (let v = this.lobby.voided.shift(); v; v = this.lobby.voided.shift()) if (++this.voids <= MOST_VOIDS) console.warn(voidLine(v));
  }

  /** Puts by what the next hall has to know, if that has changed. */
  private putBy(): void {
    const out = this.lobby.invitations;
    const text = JSON.stringify(out);
    if (text !== this.shelved) {
      this.shelved = text;
      this.put(INVITATIONS, out);
    }
    if (Math.abs(this.today.used - this.shelvedUse) >= (this.phones.size > 0 ? PUT_EACH : PUT_LAST)) {
      this.shelvedUse = this.today.used;
      this.put(TODAY, { ...this.today });
    }
  }

  private put(key: string, value: unknown): void {
    this.store.put(key, value, { allowUnconfirmed: true }).catch((err: unknown) => {
      if (++this.faults <= MOST_FAULTS) console.error("Could not put by:", err);
    });
  }

  private count(requests: number, now: number, from: string): void {
    this.date(now);
    this.today.used += requests;
    const spent = (this.spent.get(from) ?? 0) + requests;
    this.spent.set(from, spent);
    if (spent >= this.requests * SHARE) this.lobby.barred.set(from, OVER_FOR_TODAY);
    this.date(now);
  }

  /** This network has used all it may of the day. */
  private done(from: string): boolean {
    return (this.spent.get(from) ?? 0) >= this.requests * SHARE_AT_MOST;
  }

  /** A new day begins with its whole allowance. */
  private date(now: number): void {
    const day = Math.floor(now / DAY_MS);
    if (day !== this.today.day) {
      this.today = { day, used: 0, matches: 0 };
      this.spent.clear();
      this.lobby.barred.clear();
    }
    this.today.matches += this.lobby.started - this.counted;
    this.counted = this.lobby.started;
    this.lobby.shut = this.today.used >= this.requests * (1 - KEPT_BACK) ? OVER_FOR_TODAY : "";
  }
}
