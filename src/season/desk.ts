// The season as the pages have it: read from the phone, brought up to today whenever somebody looks, and
// kept again when something has come of a match. The clock and the phone's memory are brought along, so
// that a test can have its own. And so is the account that what they reach is paid into, if there is one.
import type { Goal } from "../goals/goals";
import type { Account } from "../platform/account";
import { type Award, awardsOf, movedAward } from "./awards";
import { dayOf } from "./calendar";
import { type Due, dueOf } from "./due";
import { putOn, readWear, type Wear, writeWear } from "./looks";
import { type Finished, tookPart } from "./points";
import type { Rewards } from "./rewards";
import { type After, asOf, finished, owned, type Season, told } from "./season";
import { readSeason, writeSeason } from "./seasonStore";
import { countedOf } from "./today";
import { opened, type Stop } from "./track";

export interface Memory {
  read(key: string): string;
  save(key: string, text: string): void;
}

const SEASON_KEY = "blockcourt.season";
const LOOKS_KEY = "blockcourt.looks";
/** Which season, day and points somebody has seen on its page. */
const SEEN_KEY = "blockcourt.seasonSeen";
const GUIDE_KEY = "blockcourt.guide";

export class Desk {
  season: Season;
  /** What this person's team has on, but for the ball (ui/store.ts). */
  wear: Wear;
  /** The day and the week of the match that is on. */
  private day = 0;
  private week = 0;

  constructor(
    private readonly memory: Memory,
    private readonly now: () => number,
    readonly rewards: Rewards,
    readonly account: Account | null = null,
  ) {
    this.season = readSeason(memory.read(SEASON_KEY), dayOf(now()));
    this.wear = readWear(memory.read(LOOKS_KEY), owned(this.season));
  }

  private keep(next: Season): void {
    this.season = next;
    this.memory.save(SEASON_KEY, writeSeason(next));
  }

  /** Whatever they have reached by now and have not been given yet is given. */
  private pay(): readonly Due[] {
    return this.account?.give(dueOf(this.season)) ?? [];
  }

  /** Written down as it stands, for a page of another court to find. */
  save(): void {
    this.keep(this.season);
  }

  /** The season as it stands today. */
  look(): Season {
    const next = asOf(this.season, dayOf(this.now()));
    if (next !== this.season) this.keep(next);
    this.pay();
    return this.season;
  }

  /** A match begins. These two things are to be counted in it for the day's goals. */
  begin(): readonly [Goal, Goal] {
    const { day, week, goals } = this.look();
    this.day = day;
    this.week = week;
    return countedOf(day, goals);
  }

  /**
   * It has been finished, with so many of the two things counted, by somebody who changed what their thumbs
   * did `changes` times. Null if nobody was there. `boosted` says that it has started the day's boost.
   */
  finish(match: Omit<Finished, "counts">, counts: readonly [number, number], changes: number): { was: Season; after: After; news: readonly Award[]; boosted: boolean } | null {
    if (!tookPart(changes)) return null;
    const was = this.look();
    // Past midnight the match is the new day's, and what it has counted was for the old one's goals. The same goes for a cup.
    const after = finished(was, { ...match, counts: was.day === this.day ? counts : [0, 0], cup: was.week === this.week ? match.cup : -1 });
    this.keep(after.season);
    const boosted = this.pay().some(({ boost }) => boost > 0);
    return { was, after, news: awardsOf(was, after, this.rewards, this.account?.atos), boosted };
  }

  /** How the last week came out, once, if there is anything to tell of it. */
  monday(): Award | null {
    const award = movedAward(this.look(), this.rewards);
    if (award) this.keep(told(this.season));
    return award;
  }

  /** There is something on the season's page that this person has not seen. Nobody is called there before their first match. */
  get fresh(): boolean {
    const { number, day, points, past } = this.season;
    if (points === 0 && past.length === 0) return false;
    const [sawNumber, sawDay, sawPoints] = this.memory.read(SEEN_KEY).split(":").map(Number);
    return sawNumber !== number || sawDay !== day || opened(number, sawPoints ?? 0, points).length > 0;
  }

  /** A look has opened since they last saw the page. */
  get newLook(): boolean {
    const { number, points } = this.season;
    const [sawNumber, , sawPoints] = this.memory.read(SEEN_KEY).split(":").map(Number);
    return opened(number, sawNumber === number ? (sawPoints ?? 0) : 0, points).length > 0;
  }

  /** The page has been looked at. */
  seen(): void {
    const { number, day, points } = this.season;
    this.memory.save(SEEN_KEY, `${number}:${day}:${points}`);
  }

  has(stop: Stop): boolean {
    return owned(this.season).includes(stop.id);
  }

  /** A look has been pressed: it is put on, or taken off again. Not one that is not theirs yet. */
  press(stop: Stop): boolean {
    if (!this.has(stop)) return false;
    this.wear = putOn(this.wear, stop);
    this.memory.save(LOOKS_KEY, writeWear(this.wear));
    return true;
  }

  /** The guide opens by itself the first time somebody comes to the season's page. */
  get guideDue(): boolean {
    return this.memory.read(GUIDE_KEY) === "";
  }

  guided(): void {
    this.memory.save(GUIDE_KEY, "1");
  }
}
