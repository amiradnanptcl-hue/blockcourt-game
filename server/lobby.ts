// The server around a match: who is online and under which guest name, how two people are
// put together, how a phone that dropped gets back into its match, and how a result is
// agreed. The inputs of each match go through a Relay.
//
// It is one hall, and there can be many, each in a process of its own on any machine. None knows
// of the others. One that is full sends people on, and they find the next themselves (src/net/halls.ts).
//
// No network in here. Whoever owns the connections calls open, text, bytes, closed and tick,
// and is given what to send. That keeps all of it testable, and free of any one host.
//
// Not everybody who connects is a phone of ours, or plays fair. So nothing that one says is believed for another, and there
// is only so much that anyone may do: test/net/abuse.test.ts.
import { SIM_HZ } from "../src/sim/constants";
import { encodeRecord } from "../src/sim/match/command";
import { FORMATS, formatRules, PROTOCOL, START_DELAY_MS } from "../src/sim/match/online";
import { TEAM_IDS, type TeamId } from "../src/sim/match/teams";
import { type ClientMessage, FULL, type Guest as Listed, hallLetters, LETTERS, parseClientMessage, REPLACED, type ServerMessage } from "../src/sim/match/wire";
import { NOTHING, type Wear } from "../src/sim/season/wear";
import { Allowance } from "./allowance";
import { Relay } from "./relay";

export interface Outbox {
  text(conn: number, message: string): void;
  /** The bytes are only good until this returns: send or copy them at once. */
  bytes(conn: number, frame: Uint8Array): void;
  /** `code` says why, where the phone has to know. */
  close(conn: number, code?: number): void;
}

export interface Sources {
  /** Thirty-two random bits, for seeds, names and codes. */
  random(): number;
  /** A new secret for a guest to come back with: letters, digits, - and _ only. */
  token(): string;
}

/** What a hall can hold. tools/load.mjs says how many matches one processor carries. */
export interface Room {
  /** Which hall this is, counted from 0: its place in the list of addresses the game was built with. */
  hall: number;
  /** People at once, playing or not. Each costs a little memory and hardly any work. */
  phones: number;
  /** Matches at once. These are the work: past a certain number everybody's messages begin to wait. */
  matches: number;
  /** How many frames a second one phone may go on sending. It may send many more at once, as one does that comes back to its match. */
  frames: number;
}

/** The most frames one phone may send at once. One that comes back to a long match has a state hash to give for each second of it. */
const MOST_FRAMES = 600;

/** What one processor carries without anybody noticing. On Linux, on a laptop's processor, 200 matches keep it 45% busy, 300 keep it 71% busy, and at 400 messages wait. */
export const ROOM: Room = { hall: 0, phones: 4000, matches: 250, frames: MOST_FRAMES };

/** An invitation that is out as a link, as it is put by for the hall that takes over when this one has to stop. */
export interface OpenInvitation {
  code: string;
  /** Whose it is. Whoever comes back with this token is that guest, by the same name. */
  token: string;
  id: string;
  name: string;
  club: TeamId;
  /** When its phone was last here, or 0 while it is. */
  seen: number;
}

/** A match that came to nothing because its two phones disagreed, kept so the cause can be found. */
export interface Voided {
  seed: number;
  format: string;
  record: Uint8Array;
}

type Report = Extract<ClientMessage, { t: "over" }>;

interface Guest {
  id: string;
  name: string;
  token: string;
  /** The network it was last in, or "" when that is not known. */
  from: string;
  /** The team its person plays with, and what they have put on. */
  club: TeamId;
  wear: Wear;
  /** Its connection, or -1 while it has none. */
  conn: number;
  room: Game | null;
  slot: number;
  /** The code of its open invitation, or "". */
  code: string;
  /** The id of the guest it asked with that code, or "" when the invitation is for whoever has it. */
  asked: string;
  /** Who has taken up its invitation, the first of them first, while the match waits for it and one of them to be looking. */
  friends: Guest[];
  /** Whose invitation it has taken up itself, while it waits likewise. */
  host: Guest | null;
  /** It is in the queue for anyone at all. */
  queued: boolean;
  /** Its phone has said that the game is out of sight. */
  hid: boolean;
  /** When anything was last heard from it. */
  heard: number;
  /** Its place in the row of people looking at the game, or -1. */
  at: number;
  /** The screen is open that shows who else is online. */
  watching: boolean;
  /** The list it was last sent for that screen. */
  told: string;
  /** When it was last connected. */
  seen: number;
  /** How often it may ask others to play, and be asked by them. */
  asks: Allowance;
  asking: Allowance;
  /** Those who have asked it, by id. */
  askers: Map<string, Asker>;
}

/** Until when somebody is not to ask the same person again, and how often that person has said no to them. */
interface Asker {
  until: number;
  noes: number;
}

interface Game {
  relay: Relay;
  seed: number;
  format: string;
  guests: [Guest, Guest];
  names: [string, string];
  clubs: [TeamId, TeamId];
  wears: [Wear, Wear];
  /** The network that each one's place is counted for. */
  from: [string, string];
  t0: number;
  /** The fewest steps it can take. */
  shortest: number;
  reports: [Report | null, Report | null];
  /** When the first report came in, or 0. */
  reportedAt: number;
  /** When it was first found with nobody in it, or 0. */
  emptySince: number;
}

/** Letters of an invitation's code after the hall's own two. */
const CODE_LENGTH = 5;
/**
 * A phone asks the time every two seconds while it waits for a match or is in one, or its person looks at who is online,
 * and every ten otherwise (src/net/link.ts). One not heard from for so long is asleep, or its line is dead.
 */
const QUIET_MS = 5000;
const IDLE_QUIET_MS = 25_000;
/** How long one phone's report waits for the other's before that phone is let go without. */
const REPORT_WAIT_MS = 5000;
/** A match with nobody in it is let go after this long. */
const EMPTY_ROOM_MS = 60_000;
/** No match lasts this long. One still open is let go. */
const LONGEST_MATCH_MS = 20 * 60_000;
/** A guest who has been gone this long is forgotten. */
const FORGET_GUEST_MS = 10 * 60_000;
/** How often phones that have gone quiet are looked for. */
const LOOK_EVERY_MS = 1000;
/** The most people one phone is shown. A name takes some fifty letters, and a phone reads no message longer than 4,096. */
const MOST_LISTED = 40;
/** How far along the row somebody free is looked for, when most of those here are in matches. */
const MOST_PASSED = 400;
/** Guests who have gone are remembered for a while, but no more than so many: there are ten thousand names, and those here need theirs. */
const MOST_REMEMBERED = 3000;
/** Two people who have found each other are both in this hall, and cannot be sent to another. So many matches more than it means to hold, as a share, may start for them. */
const SPARE = 0.1;
/** The most messages about anything but its match that one phone may send at once, and in each second for as long as it likes. */
const MOST_TEXTS = 30;
const TEXTS = 10;
/**
 * The most frames of a match that one phone may send while it is in none. One whose match has been ended sends some until it
 * hears of that, though never for more than MAX_REWIND steps past what it was last told.
 */
const MOST_STRAY = 200;
const STRAY = 1;
/** What no phone of ours ever says: something that cannot be read, or anything before it has said who it is. So much of it is let pass. */
const MOST_NONSENSE = 10;
const NONSENSE = 1 / 60;
/** A line on which nobody has said by then who they are is let go. */
const HELLO_MS = 10_000;
/** So many people may ask one person to play at once, and one more in every five seconds. So many may one person ask. */
const MOST_ASKING = 2;
const MOST_ASKS = 6;
const ASKS = 0.2;
/** Nobody asks the same person again before so long, and twice as long after each further no. Up to so many noes count. */
const ASK_REST_MS = 30_000;
const MOST_NOES = 8;
/** An invitation's code is easily mistyped, but there are 33 million of them, and nobody is to try them one after another. So many wrong ones may come from one network at once, and then one in every ten seconds. */
const MOST_CODES = 20;
const CODES = 0.1;
const MOST_VOIDED = 20;
const NOT_OPEN = "That invitation is no longer open";
const NO_ROOM = "The server is full. Try again in a minute";
const DISAGREED = "The two phones did not agree, so nobody lost";
const TOO_LONG = "The match went on for too long, so nobody lost";
const NOT_FREE = "That player is not free just now";

/** The longest record that is written down with a void match. A person's thumbs make some 25,000 letters of it in a match. */
const LONGEST_RECORD = 65_536;

/** A void match in one line, to be written down so that the cause can be found. */
export function voidLine({ seed, format, record }: Voided): string {
  const all = record.length > LONGEST_RECORD ? `of ${record.length} bytes` : btoa(Array.from(record, (b) => String.fromCharCode(b)).join(""));
  return `Void match: seed ${seed}, ${format}, record ${all}`;
}

/** What one connection may still do just now, where it is from, and since when it is here. */
interface Meter {
  from: string;
  since: number;
  texts: Allowance;
  frames: Allowance;
  stray: Allowance;
  nonsense: Allowance;
}

export class Lobby {
  /** Matches whose phones disagreed, newest last. */
  readonly voided: Voided[] = [];
  /** Why no match can start here for now, in words for whoever wants one, or "". Those that are on go on. */
  shut = "";
  /** The same for some networks only: why, for each of them. */
  readonly barred = new Map<string, string>();
  /** Matches started since the hall opened. */
  started = 0;
  private readonly conns = new Map<number, Guest | null>();
  private readonly meters = new Map<number, Meter>();
  private readonly guests = new Map<string, Guest>();
  private readonly names = new Set<string>();
  private readonly tokens = new Map<string, Guest>();
  private readonly codes = new Map<string, Guest>();
  /** How many wrong codes may still come from each network that has sent any lately. */
  private readonly guesses = new Map<string, Allowance>();
  /** How many places in matches each network has taken. */
  private readonly places = new Map<string, number>();
  /** Those who are not connected, longest gone first. */
  private readonly gone = new Set<Guest>();
  private readonly rooms = new Set<Game>();
  /** Everyone who will play anyone, in the order they asked. */
  private readonly queue: Guest[] = [];
  /** Everyone who is looking at the game, in a row. */
  private readonly people: Guest[] = [];
  private readonly room: Room;
  private readonly letters: string;
  private lastLook = 0;

  constructor(
    private readonly out: Outbox,
    private readonly sources: Sources,
    room: Partial<Room> = {},
  ) {
    this.room = { ...ROOM, ...room };
    this.letters = hallLetters(this.room.hall);
  }

  /** Matches in progress. */
  get matches(): number {
    return this.rooms.size;
  }

  /** How many times the phones of the matches in progress have been found to hold the same state. */
  get agreed(): number {
    let n = 0;
    for (const room of this.rooms) n += room.relay.agreed;
    return n;
  }

  /** People connected. */
  get online(): number {
    return this.conns.size;
  }

  /** Every invitation that is out as a link. Its friend may open it long after its sender's phone has gone quiet, so whoever runs a hall that may have to stop puts these by. */
  get invitations(): OpenInvitation[] {
    const all: OpenInvitation[] = [];
    for (const { code, asked, token, id, name, club, conn, seen } of this.codes.values()) {
      if (asked === "") all.push({ code, token, id, name, club, seen: conn === -1 ? seen : 0 });
    }
    return all;
  }

  /** Takes over the invitations of a hall that had to stop. Call it before anybody is let in. */
  resume(invitations: readonly OpenInvitation[], now: number): void {
    const left = invitations.map((i) => ({ ...i, seen: i.seen || now })).sort((a, b) => a.seen - b.seen);
    for (const { code, token, id, name, club, seen } of left) {
      if (now - seen >= FORGET_GUEST_MS || this.codes.has(code) || this.tokens.has(token) || this.guests.has(id)) continue;
      const guest = this.newGuest(id, name, token, seen);
      guest.club = club;
      guest.code = code;
      this.codes.set(code, guest);
      this.gone.add(guest);
    }
  }

  /** A phone has connected, from this network (see network.ts), or from "" when that is not known. It is nobody until it says hello. */
  open(conn: number, now: number, from = ""): void {
    this.conns.set(conn, null);
    this.meters.set(conn, {
      from,
      since: now,
      texts: new Allowance(MOST_TEXTS, TEXTS, now),
      frames: new Allowance(MOST_FRAMES, this.room.frames, now),
      stray: new Allowance(MOST_STRAY, STRAY, now),
      nonsense: new Allowance(MOST_NONSENSE, NONSENSE, now),
    });
  }

  closed(conn: number, now: number): void {
    const guest = this.conns.get(conn);
    this.conns.delete(conn);
    this.meters.delete(conn);
    if (!guest || guest.conn !== conn) return;
    guest.conn = -1;
    guest.seen = now;
    guest.watching = false;
    guest.told = "";
    this.gone.add(guest);
    this.notice(guest, now);
    this.stopLooking(guest);
    // An invitation sent round as a link stays open. A phone is cut off when its person goes to
    // another app, and that is where the link is sent from.
    if (guest.asked !== "") this.takeBack(guest);
  }

  /** A message from a phone. */
  text(conn: number, message: string, now: number): void {
    const meter = this.meters.get(conn);
    if (!meter) return;
    if (!meter.texts.take(now)) {
      this.drop(conn, now);
      return;
    }
    const m = parseClientMessage(message);
    if (m?.t === "hello") {
      this.hello(conn, m, meter.from, now);
      return;
    }
    const guest = this.conns.get(conn);
    if (!m || !guest) {
      if (!meter.nonsense.take(now)) this.drop(conn, now);
      return;
    }
    const was = this.looking(guest, now);
    guest.heard = now;
    if (m.t === "ping") guest.hid = m.hid === true;
    this.notice(guest, now);
    if (!was && this.looking(guest, now)) this.back(guest, now);
    switch (m.t) {
      case "ping":
        // The server never speaks to everybody at once: with thousands here, that would hold up every match. What has
        // changed since a phone was last told, it is told when it asks the time.
        this.say(guest, { t: "pong", a: m.a, b: now, n: this.people.length });
        this.list(guest);
        return;
      case "club":
        guest.club = m.club;
        guest.wear = m.wear;
        return;
      case "watch":
        guest.watching = m.on;
        guest.told = "";
        this.list(guest);
        return;
      case "quick":
        this.quick(guest, now);
        return;
      case "invite":
        if (this.busy(guest)) return;
        this.say(guest, { t: "invited", code: this.invitation(guest, "") });
        this.meet(guest, guest, now);
        return;
      case "join":
        this.join(guest, m.code, now);
        return;
      case "ask":
        this.ask(guest, m.id, now);
        return;
      case "decline": {
        // Only the person who was asked can say no, and only to that asking.
        const host = this.codes.get(m.code);
        if (!host || host.asked !== guest.id) return;
        this.noted(guest, host, now);
        this.stopWaiting(host);
        this.refuse(host, `${guest.name} cannot play just now`);
        return;
      }
      case "cancel":
        this.stopWaiting(guest);
        return;
      case "over":
        this.over(guest, m, now);
        return;
      case "leave":
        if (guest.room) this.leave(guest);
        return;
    }
  }

  /** A frame from a phone: its part in its match. */
  bytes(conn: number, frame: Uint8Array, now: number): void {
    const meter = this.meters.get(conn);
    if (!meter) return;
    const guest = this.conns.get(conn);
    const room = guest?.room;
    if (!room) {
      if (!meter.stray.take(now)) this.drop(conn, now);
      return;
    }
    if (!meter.frames.take(now)) {
      this.drop(conn, now);
      return;
    }
    guest.heard = now;
    if (!room.relay.receive(guest.slot, frame, now) && !meter.nonsense.take(now)) this.drop(conn, now);
    if (room.relay.voided) this.voidRoom(room);
  }

  /** Call this often: about once a step while there are matches. */
  tick(now: number): void {
    for (const room of this.rooms) {
      room.relay.tick(now);
      if (room.reportedAt > 0) this.judge(room, now);
      if (!this.rooms.has(room)) continue;
      const empty = !this.here(room, 0) && !this.here(room, 1);
      if (!empty) room.emptySince = 0;
      else if (room.emptySince === 0) room.emptySince = now;
      if (empty && now - room.emptySince >= EMPTY_ROOM_MS) this.close(room);
      else if (now - room.t0 >= LONGEST_MATCH_MS) this.close(room, { t: "void", why: TOO_LONG });
    }
    if (now - this.lastLook < LOOK_EVERY_MS) return;
    this.lastLook = now;
    for (const guest of this.guests.values()) this.notice(guest, now);
    for (const guest of this.gone) {
      if (now - guest.seen < FORGET_GUEST_MS) break;
      if (!guest.room) this.forget(guest);
    }
    for (const [conn, guest] of this.conns) if (!guest && now - (this.meters.get(conn)?.since ?? 0) >= HELLO_MS) this.drop(conn, now);
    for (const [from, codes] of this.guesses) if (codes.whole(now)) this.guesses.delete(from);
  }

  /** Puts a guest in the row of those looking at the game, or takes it out, when that has changed. */
  private notice(guest: Guest, now: number): void {
    const looking = this.looking(guest, now);
    if (looking === (guest.at !== -1)) return;
    if (looking) {
      guest.at = this.people.push(guest) - 1;
      return;
    }
    // Whoever is last takes the place left.
    const last = this.people.pop();
    if (last && last !== guest) {
      this.people[guest.at] = last;
      last.at = guest.at;
    }
    guest.at = -1;
  }

  /**
   * Sends a guest who has the screen open that shows them some of the others here, if they are not those it was last sent.
   * They are the ones next in the row after it, and first those who are free. So each person is shown to as many as any
   * other: with one list for all, a thousand people would ask the same few to play.
   */
  private list(guest: Guest): void {
    if (!guest.watching || guest.room || guest.at === -1) return;
    const free: Listed[] = [];
    const busy: Listed[] = [];
    const far = Math.min(this.people.length, MOST_PASSED);
    for (let i = 1; i < far && free.length < MOST_LISTED; i++) {
      const g = this.people[(guest.at + i) % this.people.length];
      if (g) (g.room ? busy : free).push({ id: g.id, name: g.name, busy: g.room !== null });
    }
    const list = JSON.stringify({ t: "lobby", online: [...free, ...busy].slice(0, MOST_LISTED) } satisfies ServerMessage);
    if (list === guest.told) return;
    guest.told = list;
    this.out.text(guest.conn, list);
  }

  private forget(guest: Guest): void {
    this.stopWaiting(guest);
    this.gone.delete(guest);
    this.guests.delete(guest.id);
    this.names.delete(guest.name);
    this.tokens.delete(guest.token);
  }

  private drop(conn: number, now: number, code?: number): void {
    this.closed(conn, now);
    this.out.close(conn, code);
  }

  /** There is room for a newcomer. Those longest gone make way for one. */
  private roomFor(invited: boolean): boolean {
    // Of those in `guests`, whoever is not in `gone` is here.
    if (!invited && this.guests.size - this.gone.size >= this.room.phones) return false;
    if (this.gone.size > MOST_REMEMBERED) {
      let first: Guest | undefined;
      for (const guest of this.gone) {
        if (guest.room) continue;
        first ??= guest;
        // A friend may still come for whoever has sent a link.
        if (guest.code !== "") continue;
        first = guest;
        break;
      }
      if (first) this.forget(first);
    }
    return true;
  }

  /** There is room for one more match: of two people who asked for anyone, or of two who have found each other here. */
  private canStart(found: boolean): boolean {
    return this.rooms.size < this.room.matches * (found ? 1 + SPARE : 1);
  }

  /** Why no match can start for this guest just now, in words for its person, or "". One network never has more than half of all the places in matches. */
  private closedTo(guest: Guest): string {
    const { from } = guest;
    return this.shut || (this.barred.get(from) ?? "") || (from !== "" && (this.places.get(from) ?? 0) >= this.room.matches ? NO_ROOM : "");
  }

  /** The same for two who have found each other here. */
  private closedToBoth(one: Guest, other: Guest): string {
    return this.closedTo(one) || this.closedTo(other) || (this.canStart(true) ? "" : NO_ROOM);
  }

  /** Whether this guest's match is still on. Whoever has said how it ended, and now asks for something new, is done with it. */
  private busy(guest: Guest): boolean {
    if (guest.room?.reports[guest.slot === 0 ? 0 : 1]) this.leave(guest);
    return guest.room !== null;
  }

  private say(guest: Guest, message: ServerMessage): void {
    if (guest.conn !== -1) this.out.text(guest.conn, JSON.stringify(message));
  }

  private hello(conn: number, m: Extract<ClientMessage, { t: "hello" }>, from: string, now: number): void {
    if (this.conns.get(conn)) return;
    if (m.v !== PROTOCOL) {
      this.out.text(conn, JSON.stringify({ t: "refused", why: "Update the game to play online" } satisfies ServerMessage));
      this.drop(conn, now);
      return;
    }
    let guest = m.token === undefined ? undefined : this.tokens.get(m.token);
    if (!guest) {
      if (!this.roomFor(m.code !== undefined && this.codes.has(m.code))) {
        this.drop(conn, now, FULL);
        return;
      }
      guest = this.newGuest(this.newId(), this.newName(), this.letters + this.sources.token(), now);
    } else if (guest.conn !== -1 && guest.conn !== conn) {
      // The same guest on a new connection: the old one is done with.
      const old = guest.conn;
      this.conns.delete(old);
      this.meters.delete(old);
      this.out.close(old, REPLACED);
    }
    this.gone.delete(guest);
    guest.conn = conn;
    guest.from = from;
    if (m.club) guest.club = m.club;
    if (m.wear) guest.wear = m.wear;
    guest.seen = guest.heard = now;
    guest.hid = m.hid === true;
    guest.watching = false;
    guest.told = "";
    this.conns.set(conn, guest);
    this.notice(guest, now);
    const room = guest.room;
    this.say(guest, { t: "welcome", id: guest.id, name: guest.name, token: guest.token, match: room !== null });
    if (room) {
      // Back in its match: where it stands, then the whole record so far.
      this.begin(guest, room, true);
      room.relay.resume(guest.slot);
      return;
    }
    if (this.looking(guest, now)) this.back(guest, now);
  }

  /** Somebody new to this hall, who is not connected yet. */
  private newGuest(id: string, name: string, token: string, now: number): Guest {
    const guest: Guest = {
      id,
      name,
      token,
      from: "",
      club: TEAM_IDS[0],
      wear: NOTHING,
      conn: -1,
      room: null,
      slot: 0,
      code: "",
      asked: "",
      friends: [],
      host: null,
      queued: false,
      hid: false,
      heard: now,
      at: -1,
      watching: false,
      told: "",
      seen: now,
      asks: new Allowance(MOST_ASKS, ASKS, now),
      asking: new Allowance(MOST_ASKING, ASKS, now),
      askers: new Map(),
    };
    this.guests.set(id, guest);
    this.names.add(name);
    this.tokens.set(token, guest);
    return guest;
  }

  private newId(): string {
    for (;;) {
      const id = (this.sources.random() >>> 0).toString(16).padStart(8, "0");
      if (!this.guests.has(id)) return id;
    }
  }

  /** A name that says what it is: a guest. Never one that could be taken for a person's own. */
  private newName(): string {
    for (let tries = 0; ; tries++) {
      const name = `Guest ${String((this.sources.random() >>> 0) % 10000).padStart(4, "0")}`;
      if (tries >= 50 || !this.names.has(name)) return name;
    }
  }

  /** Somebody has this guest's game in front of them, as far as can be told from here. */
  private looking(guest: Guest, now: number): boolean {
    if (guest.conn === -1 || guest.hid) return false;
    const often = guest.watching || guest.queued || guest.room !== null || guest.host !== null || guest.code !== "";
    return now - guest.heard <= (often ? QUIET_MS : IDLE_QUIET_MS);
  }

  /** This guest is looking at the game again. A match that waited for that can start. */
  private back(guest: Guest, now: number): void {
    if (guest.room) return;
    this.meet(guest.host ?? guest, guest, now);
    if (!guest.room && guest.queued) this.pair(now);
  }

  /**
   * Starts the match that `host`'s invitation was taken up for, once the host is looking and so is one of those who took it
   * up. Until then whoever has just come, `who`, or the host if it is there, is told which of them the match waits for.
   */
  private meet(host: Guest, who: Guest, now: number): void {
    const [first] = host.friends;
    if (!first) return;
    if (!this.looking(host, now)) {
      this.say(who, { t: "held", by: host.name });
      return;
    }
    const friend = host.friends.find((f) => this.looking(f, now));
    if (!friend) {
      this.say(host, { t: "held", by: first.name });
      return;
    }
    this.unfriend(friend);
    this.start(host, friend, now);
  }

  /** Puts together the two who have waited longest for anyone at all, of those who are looking. */
  private pair(now: number): void {
    let first: Guest | null = null;
    for (const guest of this.queue) {
      if (!this.looking(guest, now) || this.closedTo(guest) !== "") continue;
      if (first) {
        this.start(first, guest, now);
        return;
      }
      first = guest;
    }
  }

  private stopWaiting(guest: Guest): void {
    this.stopLooking(guest);
    this.takeBack(guest);
  }

  /** This guest waits no more for anyone at all, nor for the person whose invitation it took up. */
  private stopLooking(guest: Guest): void {
    if (guest.queued) this.queue.splice(this.queue.indexOf(guest), 1);
    guest.queued = false;
    const { host } = guest;
    if (!host) return;
    this.unfriend(guest);
    // Its person may have been told that this one was on the way.
    const [next] = host.friends;
    this.say(host, next ? { t: "held", by: next.name } : { t: "invited", code: host.code });
  }

  /** This guest is no longer one of those who wait on an invitation. */
  private unfriend(guest: Guest): void {
    const { host } = guest;
    guest.host = null;
    host?.friends.splice(host.friends.indexOf(guest), 1);
  }

  /** This guest's own invitation is closed, and whoever was waiting on it is told. */
  private takeBack(guest: Guest): void {
    if (guest.code !== "") this.codes.delete(guest.code);
    guest.code = guest.asked = "";
    for (const friend of guest.friends.splice(0)) {
      friend.host = null;
      this.refuse(friend, NOT_OPEN);
    }
  }

  private refuse(guest: Guest, why: string): void {
    this.say(guest, { t: "refused", why });
  }

  private quick(guest: Guest, now: number): void {
    if (this.busy(guest)) return;
    const why = this.closedTo(guest);
    if (why !== "") {
      this.refuse(guest, why);
      return;
    }
    if (!this.canStart(false)) {
      // Another hall may have room for a match, and this phone will ask there for the same.
      if (guest.conn !== -1) this.drop(guest.conn, now, FULL);
      this.forget(guest);
      return;
    }
    if (!guest.queued) this.queue.push(guest);
    guest.queued = true;
    this.pair(now);
    if (!guest.room) this.say(guest, { t: "queued" });
  }

  /** The guest's open invitation, made now if it has none. It is for the guest with the id `asked`, or with "" for whoever has the link. */
  private invitation(guest: Guest, asked: string): string {
    guest.asked = asked;
    if (guest.code !== "") return guest.code;
    for (;;) {
      let bits = this.sources.random() >>> 0;
      let code = this.letters;
      for (let i = 0; i < CODE_LENGTH; i++) {
        code += LETTERS[bits & 31] ?? "A";
        bits >>>= 5;
      }
      if (this.codes.has(code)) continue;
      this.codes.set(code, guest);
      guest.code = code;
      return code;
    }
  }

  private join(guest: Guest, code: string, now: number): void {
    if (this.busy(guest)) return;
    const host = this.look(guest, code, now);
    if (!host || host === guest || host.room) {
      this.refuse(guest, NOT_OPEN);
      return;
    }
    const why = this.closedToBoth(guest, host);
    if (why !== "") {
      this.refuse(guest, why);
      return;
    }
    if (guest.host !== host) {
      this.stopLooking(guest);
      guest.host = host;
      host.friends.push(guest);
    }
    this.meet(host, guest, now);
  }

  /** Whose invitation this code is. After too many wrong ones nobody there is told any more, right or wrong. */
  private look(guest: Guest, code: string, now: number): Guest | undefined {
    const from = guest.from || guest.id;
    const left = this.guesses.get(from);
    if (left && !left.some(now)) return undefined;
    const host = this.codes.get(code);
    if (host) return host;
    const wrong = left ?? new Allowance(MOST_CODES, CODES, now);
    wrong.take(now);
    this.guesses.set(from, wrong);
    return undefined;
  }

  private ask(guest: Guest, id: string, now: number): void {
    if (this.busy(guest)) return;
    const other = this.guests.get(id);
    if (!other || other === guest || other.room || !this.looking(other, now)) {
      this.refuse(guest, NOT_FREE);
      return;
    }
    const why = this.closedToBoth(guest, other);
    if (why !== "" || !this.mayAsk(guest, other, now)) {
      this.refuse(guest, why || NOT_FREE);
      return;
    }
    const code = this.invitation(guest, other.id);
    this.say(guest, { t: "invited", code });
    this.say(other, { t: "asked", from: guest.name, code });
  }

  /** Whether this guest may ask that one to play now. Each asking covers a part of somebody's screen, so nobody is asked all the time, nor by the same one again and again. */
  private mayAsk(guest: Guest, other: Guest, now: number): boolean {
    for (const [id, asker] of other.askers) if (now - asker.until >= FORGET_GUEST_MS) other.askers.delete(id);
    const before = other.askers.get(guest.id);
    if (before && now < before.until) return false;
    if (!guest.asks.take(now) || !other.asking.take(now)) return false;
    other.askers.set(guest.id, { until: now + ASK_REST_MS, noes: before?.noes ?? 0 });
    return true;
  }

  /** This guest has said no to that one. A phone says so by itself while its person is in the middle of something, so the first no does not hold for long. */
  private noted(guest: Guest, asker: Guest, now: number): void {
    const noes = Math.min(MOST_NOES, (guest.askers.get(asker.id)?.noes ?? 0) + 1);
    guest.askers.set(asker.id, { until: now + ASK_REST_MS * 2 ** (noes - 1), noes });
  }

  private start(first: Guest, second: Guest, now: number): void {
    this.stopWaiting(first);
    this.stopWaiting(second);
    const guests: [Guest, Guest] = [first, second];
    // They may have found each other a good while ago, and been held up.
    const why = this.closedToBoth(first, second);
    if (why !== "") {
      for (const guest of guests) this.refuse(guest, why);
      return;
    }
    const t0 = now + START_DELAY_MS;
    const format = FORMATS[0] ?? "five";
    const room: Game = {
      relay: new Relay(t0, (slot, frame) => {
        const to = guests[slot === 0 ? 0 : 1];
        if (to.conn !== -1 && to.room === room) this.out.bytes(to.conn, frame);
      }),
      seed: this.sources.random() >>> 0 || 1,
      format,
      guests,
      names: [first.name, second.name],
      clubs: [first.club, second.club],
      wears: [first.wear, second.wear],
      from: [first.from, second.from],
      t0,
      shortest: 2 * (formatRules(format)?.halfSeconds ?? 0) * SIM_HZ,
      reports: [null, null],
      reportedAt: 0,
      emptySince: 0,
    };
    this.rooms.add(room);
    this.started++;
    for (let slot = 0; slot < 2; slot++) {
      const guest = guests[slot === 0 ? 0 : 1];
      guest.room = room;
      guest.slot = slot;
      this.places.set(guest.from, (this.places.get(guest.from) ?? 0) + 1);
      this.begin(guest, room, false);
    }
  }

  /** Tells somebody of the match that they are in: it starts, or it has been going on without them. */
  private begin(guest: Guest, { seed, format, names, clubs, wears, t0 }: Game, resume: boolean): void {
    this.say(guest, { t: "start", seed, format, slot: guest.slot, names, clubs, wears, t0, resume });
  }

  /** Whether the person in `slot` is still in the match and connected. */
  private here(room: Game, slot: number): boolean {
    const guest = room.guests[slot === 0 ? 0 : 1];
    return guest.room === room && guest.conn !== -1;
  }

  private leave(guest: Guest): void {
    const room = guest.room;
    if (!room) return;
    this.vacate(guest, room);
    if (room.guests[0].room !== room && room.guests[1].room !== room) this.rooms.delete(room);
  }

  /** This guest is out of its match. What it has said about the end of it goes with it. */
  private vacate(guest: Guest, room: Game): void {
    const slot = guest.slot === 0 ? 0 : 1;
    guest.room = null;
    room.reports[slot] = null;
    const from = room.from[slot];
    const left = (this.places.get(from) ?? 1) - 1;
    if (left > 0) this.places.set(from, left);
    else this.places.delete(from);
  }

  /** Lets a match go, telling both people `message` if there is one. */
  private close(room: Game, message?: ServerMessage): void {
    this.rooms.delete(room);
    for (const guest of room.guests) {
      if (guest.room !== room) continue;
      if (message) this.say(guest, message);
      this.vacate(guest, room);
    }
  }

  private voidRoom(room: Game): void {
    if (!this.rooms.has(room)) return;
    this.voided.push({ seed: room.seed, format: room.format, record: encodeRecord(room.relay.record) });
    if (this.voided.length > MOST_VOIDED) this.voided.shift();
    this.close(room, { t: "void", why: DISAGREED });
  }

  /** This guest's phone says that its match is over, and how it ended. */
  private over(guest: Guest, report: Report, now: number): void {
    const { room } = guest;
    // None is over before both halves have been played, nor can a phone know of a step that is not final how it came out.
    if (!room || report.k < room.shortest || report.k > room.relay.sealed + 1) return;
    room.reports[guest.slot === 0 ? 0 : 1] = report;
    if (room.reportedAt === 0) room.reportedAt = now;
    this.judge(room, now);
  }

  /**
   * The result is what both phones report, when they report the same. The server does not work it out during play.
   *
   * What one of them says alone is only ever the end for that one. The other's match goes on, or waits for them to come
   * back: a changed phone may say what it likes. Each phone works out the result for its own person, and shows them that. A
   * replay of the record is what will stand behind a result before anything rides on one.
   */
  private judge(room: Game, now: number): void {
    const [a, b] = room.reports;
    if (a && b) {
      if (a.k === b.k && a.h === b.h && a.s[0] === b.s[0] && a.s[1] === b.s[1] && a.w === b.w) this.close(room, { t: "ended", score: a.s, winner: a.w });
      else this.voidRoom(room);
      return;
    }
    const only = a ?? b;
    const [guest, other] = a ? room.guests : [room.guests[1], room.guests[0]];
    if (only && other.room === room && now - room.reportedAt < REPORT_WAIT_MS) return;
    room.reportedAt = 0;
    if (!only) return;
    this.say(guest, { t: "ended", score: only.s, winner: only.w });
    this.leave(guest);
  }
}
