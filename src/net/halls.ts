// Which match server a phone goes to. There can be several, each a hall of its own: the people in it see and play one
// another, and it knows nothing of the other halls. Every phone tries them in the same order and goes into the first with
// room. So people are together while they are few, and no hall has to carry more than it can however many they are.
import { hallOf } from "../sim/match/wire";

/** How many times a hall this phone belongs in is tried before any other, when it does not answer. */
const LOYAL = 4;

/** Far ahead at first, so that it takes a handful of tries to find room when dozens are full, and then the rest from the last one back. */
function order(n: number): number[] {
  const way: number[] = [];
  for (let i = 0; i < n; i = 2 * i + 1) way.push(i);
  for (let i = n - 1; i >= 0; i--) if (!way.includes(i)) way.push(i);
  return way;
}

export class Halls {
  /** A match of this phone's is on in its hall, so no other will do. */
  bound = false;
  private readonly order: readonly number[];
  private at: number;
  /** Which way in let this phone through last. It is the first to be tried, and at every hall: they are all reached over the same network. */
  private through = 0;
  /** Tries left for this hall before another is tried. */
  private loyal = 0;
  /** Those that were full or did not answer, since one last did. */
  private readonly tried = new Set<number>();

  /**
   * `addresses` in the order they are to fill, the same in every phone. One with several ways in has them all, with a space
   * between, and the same kinds of way in the same order at every hall. `code` is that of the invitation this page was
   * opened with, or "".
   */
  constructor(
    private readonly addresses: readonly string[],
    private code = "",
  ) {
    this.order = order(addresses.length);
    this.at = this.first;
  }

  private get first(): number {
    return this.order[0] ?? 0;
  }

  /** Where to connect: the ways into this hall, in the order to try them (src/net/knock.ts). */
  get ways(): readonly string[] {
    const ways = this.all;
    return [...ways.splice(this.through, 1), ...ways];
  }

  /** This way has let the phone through. */
  by(way: string): void {
    this.through = Math.max(0, this.all.indexOf(way));
  }

  private get all(): string[] {
    return (this.addresses[this.at] ?? "").split(" ");
  }

  /** Begins with the hall that the invitation is from, or the one that gave out this token, or the first. */
  begin(token: string): void {
    this.tried.clear();
    const known = [this.code, token].map(hallOf).find((hall) => hall >= 0 && hall < this.addresses.length);
    this.at = known ?? this.first;
    this.loyal = known === undefined ? 0 : LOYAL;
  }

  /** What a phone shows the hall it has come to: the token it had there before, and the invitation it has come for. */
  card(token: string): { token?: string; code?: string } {
    const theirs = token !== "" && (this.addresses.length === 1 || hallOf(token) === this.at);
    return { ...(theirs ? { token } : {}), ...(this.code === "" ? {} : { code: this.code }) };
  }

  /** This hall has let the phone in. */
  in(): void {
    this.tried.clear();
    this.loyal = LOYAL;
    this.code = "";
  }

  /** This hall is full. True if there is another to try at once, false once every one of them has been tried. */
  full(): boolean {
    return this.next();
  }

  /** There is no line to this hall. It may be down, or the phone's own network is. */
  lost(): void {
    if (this.bound) return;
    if (this.loyal > 1) this.loyal--;
    else this.next();
  }

  /** Nobody is here to play. People gather in the first hall that has room, so it is looked for again. False if this is the first of all. */
  again(): boolean {
    if (this.bound || this.at === this.first) return false;
    this.tried.clear();
    this.loyal = 0;
    this.at = this.first;
    return true;
  }

  private next(): boolean {
    this.loyal = 0;
    this.tried.add(this.at);
    const next = this.order.find((hall) => !this.tried.has(hall));
    if (next === undefined) this.tried.clear();
    this.at = next ?? this.first;
    return next !== undefined;
  }
}
