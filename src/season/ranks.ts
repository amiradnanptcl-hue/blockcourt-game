// The tables of the world and of every country as this phone has them: who it is to the server, the starts of
// its next matches, what it has played and could not send yet, and what it was last told. Nothing in the game
// waits for any of this. Without a server, a connection or a phone that remembers, a season goes on by itself.
import { dayOf } from "../sim/season/calendar";
import type { Played } from "../sim/season/played";
import { type Ask, EDITION, type Known, lettersOf, type Lists, MOST_LETTERS, readAnswer, readStanding, readTickets, type SentMatch, type Standing, type Ticket } from "../sim/season/talk";
import type { Memory } from "./desk";

/** Takes a text to the server and brings back what it says, or null if nothing came back (net/post.ts). */
export type Line = (text: string) => Promise<string | null>;

/** Nothing has been heard yet, all is well, nobody answers, the day is full, the page is older than the server, or it was asked too much. */
export type State = "" | "ok" | "away" | "closed" | "old" | "wait";

const RANKS_KEY = "blockcourt.ranks";
const UNSENT_KEY = "blockcourt.unsent";
const HOUR = 3_600_000;
/** A start that has been here for longer is not played with. The server takes a match up to a day after it gave out its start. */
export const TICKET_HOURS = 12;
const KEPT_HOURS = 24;
/** So many matches wait here for a connection, and the oldest makes room. */
export const MOST_UNSENT = 3;
/** With fewer starts than this it is time to ask for more. */
const FEW = 2;
/** The lists are asked for anew after so long, and a server that has too much to do is left alone for as long. */
const MINUTE = 60_000;

/** What the phone keeps. */
interface Kept {
  /** What nobody else knows. It is made up here, and the server keeps a fingerprint of it. */
  readonly key: string;
  /** They do not want to be on the tables. */
  readonly off: boolean;
  /** The day the game was first open here, or 0 if that was before anybody counted. */
  readonly first: number;
  /** The last day the server was told that the game was open. */
  readonly told: number;
  readonly tickets: readonly Ticket[];
  /** When those came. */
  readonly at: number;
  /** The number of the last one that a match was begun with. */
  readonly used: number;
  readonly name: string;
  readonly country: string;
  readonly standing: Standing;
  /** The day on which the server had no more room. */
  readonly closed: number;
}

const NOWHERE: Standing = { week: null, season: null, cup: null };
const KEY = /^[A-Za-z0-9_-]{22}$/;
const numberOf = (ticket: string): number => Number(ticket.split(".")[0]) || 0;
/** When the server gave it out. */
const givenOf = (ticket: string): number => Number(ticket.split(".")[2]) || 0;

const newKey = (): string => lettersOf(crypto.getRandomValues(new Uint8Array(16))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** What was kept here, as far as it can be read. */
function readKept(text: string): Kept | null {
  const said = parsed(text);
  if (typeof said !== "object" || said === null) return null;
  const { key, off, first, told, tickets, at, used, name, country, standing, closed } = said as Partial<Record<keyof Kept, unknown>>;
  if (off !== true && (typeof key !== "string" || !KEY.test(key))) return null;
  const whole = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);
  const word = (v: unknown, like: RegExp): string => (typeof v === "string" && like.test(v) ? v : "");
  return {
    key: off === true ? "" : (key as string),
    off: off === true,
    first: whole(first),
    told: whole(told),
    tickets: readTickets(tickets),
    at: whole(at),
    used: whole(used),
    name: word(name, /^[A-Za-z][A-Za-z ]{0,22} \d{1,3}$/),
    country: word(country, /^[A-Z]{2}$/),
    standing: readStanding(standing),
    closed: whole(closed),
  };
}

function readUnsent(text: string): SentMatch[] {
  const said = parsed(text);
  if (!Array.isArray(said)) return [];
  return said.filter((one: unknown): one is SentMatch => typeof one === "object" && one !== null && ["ticket", "record"].every((k) => typeof (one as Record<string, unknown>)[k] === "string") && typeof (one as Record<string, unknown>)["played"] === "object");
}

export class Ranks {
  /** What came of the last time somebody was asked. */
  state: State = "";
  /** The first few of every table, for as long as the page is open. */
  lists: Lists | null = null;
  private listsAt = -Infinity;
  /** Up to then the server wants to be left alone. */
  private quiet = -Infinity;
  /** One thing is asked at a time, in the order in which it came up. */
  private queue: Promise<unknown> = Promise.resolve();
  private kept: Kept;

  constructor(
    private readonly memory: Memory,
    private readonly now: () => number,
    private readonly line: Line | null,
    /** Nobody has had the game open on this phone before. */
    newcomer: boolean,
    /** Something here has changed that a page may be showing. */
    private readonly changed: () => void,
  ) {
    this.kept = readKept(memory.read(RANKS_KEY)) ?? this.fresh(newcomer ? dayOf(now()) : 0);
  }

  private fresh(first: number): Kept {
    return { key: newKey(), off: false, first, told: 0, tickets: [], at: 0, used: 0, name: "", country: "", standing: NOWHERE, closed: 0 };
  }

  /** The game may be open in another window of the same phone. */
  private reread(): void {
    this.kept = readKept(this.memory.read(RANKS_KEY)) ?? this.kept;
  }

  private keep(more: Partial<Kept>): void {
    this.kept = { ...this.kept, ...more };
    this.memory.save(RANKS_KEY, JSON.stringify(this.kept));
  }

  /** There is a server that keeps tables. */
  get there(): boolean {
    return this.line !== null;
  }

  /** This phone takes part in them. */
  get on(): boolean {
    return this.there && !this.kept.off;
  }

  /** What they are called on the tables, or "" while nobody has told. */
  get name(): string {
    return this.kept.name;
  }

  /** Two letters, or "" while nobody knows. */
  get country(): string {
    return this.kept.country;
  }

  get standing(): Standing {
    return this.kept.standing;
  }

  private get lasting(): readonly Ticket[] {
    return this.now() - this.kept.at < TICKET_HOURS * HOUR ? this.kept.tickets : [];
  }

  /** The start of a match that is about to begin, or null: then it counts on this phone only. */
  ticket(): Ticket | null {
    this.reread();
    if (!this.on) return null;
    const [first, ...rest] = this.lasting;
    if (!first) return null;
    this.keep({ tickets: rest, used: numberOf(first.text) });
    return first;
  }

  /** Once the game is open, and seldom: whatever could not be sent before is, and if need be the server is asked for what is missing. */
  greet(): Promise<void> {
    return this.next(async () => {
      await this.empty();
      if (this.waiting.length > 0) return;
      const due = this.kept.first > 0 && this.kept.told !== dayOf(this.now());
      if (due || this.lasting.length < FEW) await this.ask({});
    });
  }

  /** Somebody looks at the tables. */
  look(): Promise<void> {
    return this.next(async () => {
      if (this.now() - this.listsAt < MINUTE) return;
      await this.empty();
      if (this.waiting.length === 0) await this.ask({ want: "lists" });
    });
  }

  /** A match that was begun with that ticket is over. What the server says to it, or null if it cannot be asked now. */
  send({ text }: Ticket, played: Played, record: Uint8Array): Promise<Known | null> {
    if (!this.on) return Promise.resolve(null);
    // First it is put where the next page finds it, should this one be closed now.
    const waiting = [...this.waiting, { ticket: text, played, record: lettersOf(record) }];
    this.wait(waiting.slice(-MOST_UNSENT));
    return this.next(() => this.empty());
  }

  /** Another name. */
  rename(): Promise<void> {
    return this.next(async () => void (await this.ask({ want: "name" })));
  }

  /** Everything about them on the server is deleted, and the phone keeps to itself from then on. False if nobody could be reached: then nothing has been deleted. */
  forget(): Promise<boolean> {
    return this.next(async () => {
      if (!this.line || !this.on) return true;
      const heard = await this.line(JSON.stringify({ edition: EDITION, key: this.kept.key, want: "forget" } satisfies Ask));
      if ((heard === null ? null : readAnswer(heard))?.t !== "gone") {
        this.state = "away";
        this.changed();
        return false;
      }
      this.wait([]);
      this.keep({ ...this.fresh(0), key: "", off: true });
      this.lists = null;
      this.listsAt = -Infinity;
      this.state = "";
      this.changed();
      return true;
    });
  }

  /** They want to be on the tables after all, as somebody new. */
  join(): Promise<void> {
    if (!this.on && this.there) this.keep(this.fresh(0));
    return this.look();
  }

  // ----------------------------------------------------------------

  private next<T>(act: () => Promise<T>): Promise<T> {
    const done = this.queue.then(() => {
      this.reread();
      return act();
    });
    this.queue = done.catch(() => {});
    return done;
  }

  private get waiting(): SentMatch[] {
    return readUnsent(this.memory.read(UNSENT_KEY)).filter((m) => this.now() - givenOf(m.ticket) < KEPT_HOURS * HOUR);
  }

  private wait(matches: readonly SentMatch[]): void {
    this.memory.save(UNSENT_KEY, matches.length > 0 ? JSON.stringify(matches) : "");
  }

  /** Sends whatever is waiting, the oldest first. What was said to the last of them, if it counts. */
  private async empty(): Promise<Known | null> {
    let last: Known | null = null;
    for (;;) {
      const [match] = this.waiting;
      if (!match) break;
      last = null;
      const said = await this.ask({ match });
      // It stays where it is while nobody has heard it.
      if (said === null) break;
      this.wait(this.waiting.filter((m) => m.ticket !== match.ticket));
      if (said !== "no") last = said;
    }
    return last;
  }

  /** Asks something, and takes in what is said to it. Null if nobody has heard it. */
  private async ask(more: Pick<Ask, "want" | "match">): Promise<Known | "no" | null> {
    if (!this.line || !this.on) return null;
    const day = dayOf(this.now());
    // Nobody is asked again who has said that it is no use.
    if (this.state === "old" || this.now() < this.quiet) return null;
    if (this.kept.closed === day) {
      this.state = "closed";
      return null;
    }
    // What it makes up about itself has to be there the next time.
    this.keep({});
    const { key, first, told, used } = this.kept;
    const visit = first > 0 && first <= day && told !== day ? ([first, day - first] as const) : undefined;
    const text = JSON.stringify({ edition: EDITION, key, ...(used > 0 && { used }), ...(visit && { visit }), ...more } satisfies Ask);
    if (text.length > MOST_LETTERS) return "no";
    const heard = await this.line(text);
    const answer = heard === null ? null : readAnswer(heard);
    if (answer === null) this.state = "away";
    else if (answer.t === "ok") {
      this.state = "ok";
      const { name, country, standing, tickets, lists } = answer;
      this.keep({ name, country, standing, at: this.now(), tickets: tickets.filter((t) => numberOf(t.text) > this.kept.used), ...(visit && { told: day }) });
      if (lists) this.lists = lists;
      // A match may have changed them.
      this.listsAt = lists ? this.now() : -Infinity;
    } else if (answer.t === "closed") {
      this.state = "closed";
      this.keep({ closed: day });
    } else if (answer.t === "wait") {
      this.state = "wait";
      this.quiet = this.now() + MINUTE;
    } else if (answer.t === "old") {
      // What was played by the old rules cannot be played again by the new ones.
      this.state = "old";
      this.wait([]);
    } else this.state = "ok";
    this.changed();
    return answer?.t === "ok" ? answer : answer?.t === "no" ? "no" : null;
  }
}
