// The season's server, wherever it runs: at home in one piece (../serve.ts), or on Cloudflare, where those who play
// matches again are machines of their own (../cloud/season.ts). It hears what a phone asks, and a match only once that
// has been played again (checker.ts).
import { type Answer, type Ask, EDITION, readAsk } from "../../src/sim/season/talk";
import type { Checked } from "./checker";
import { goodTicket, idOf, makeTicket, passwordOf, ringOf } from "./tickets";
import type { Heard, Tables } from "./tables";

/** So many starts are handed out ahead: enough for the matches of an hour without a connection. */
const AHEAD = 3;
/** The two letters of a country. Cloudflare says XX when it does not know, and T1 for somebody who does not want it to be known. */
const COUNTRY = /^(?!XX)[A-Z]{2}$/;

/** What somebody asks, or what can be said to it at once: nobody has to be woken for what no phone would say, nor for one whose rules are not ours. */
export function heed(text: string): Ask | "no" | "old" {
  const ask = readAsk(text);
  if (!ask) return "no";
  // Whoever wants to be forgotten is, however old their page may be.
  return ask.edition === EDITION || ask.want === "forget" ? ask : "old";
}

export class Office {
  private ring: Promise<CryptoKey> | undefined;

  constructor(private readonly tables: Tables) {}

  /** What to say to somebody who asks that. `checked` is what came of playing their match again, if they have sent one. */
  async hear(ask: Ask, from: string, now: number, checked: Checked | null = null): Promise<Answer> {
    const id = await idOf(ask.key);
    if (ask.want === "forget") return { t: this.tables.forget(id, now) };
    const ring = await this.keys();
    const who = { id, country: COUNTRY.test(from) ? from : "" };
    let heard: Heard;
    if (ask.match) {
      const given = checked && (await goodTicket(ring, id, ask.match.ticket, now));
      heard = checked && given ? this.tables.take(who, { ...checked, n: given.n, at: given.at }, now, ask.visit) : this.tables.refused(now);
    } else if (ask.want === "name") heard = this.tables.rename(who, now);
    else heard = this.tables.hello(who, now, ask.want === "lists", ask.visit);
    if (typeof heard === "string") return { t: heard };
    const { used, ...told } = heard;
    // A phone may have begun matches that never came here. It gets the starts that come after those.
    const last = Math.max(used, ask.used ?? 0);
    const tickets = await Promise.all(Array.from({ length: AHEAD }, (_, k) => makeTicket(ring, id, last + 1 + k, now)));
    return { t: "ok", ...told, tickets };
  }

  /** What stands at the end of the address of the page that says who comes back. */
  async password(): Promise<string> {
    return passwordOf(await this.keys());
  }

  /** Once a day, by whoever runs this: those who have long been gone are forgotten. Others get a turn at each `rests`. */
  async tidy(rests: () => Promise<void>): Promise<void> {
    for (let from = this.tables.tidy(Date.now()); from !== ""; from = this.tables.tidy(Date.now(), from)) await rests();
  }

  private keys(): Promise<CryptoKey> {
    return (this.ring ??= ringOf(this.tables.secret()));
  }
}
