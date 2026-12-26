// The news a season has: after a match, and on a Monday. One piece of it to a page, the rarest first.
import { DIVISIONS } from "./league";
import { type Rewards, VERIFYING } from "./rewards";
import type { After, Season } from "./season";
import { type LookKind, opened, type Stop } from "./track";
import { amountOf, pointsOf, seasonTitle } from "./words";

/** What there is to see of it. */
export type Art = { readonly kind: "look"; readonly stop: Stop } | { readonly kind: "badge"; readonly division: number } | { readonly kind: "cup" } | { readonly kind: "atos" };

export interface Award {
  /** What sort of news it is, in small letters over the picture, and the news itself in large ones. */
  readonly label: string;
  readonly name: string;
  readonly line: string;
  readonly art: Art;
}

const WORN: Readonly<Record<LookKind, string>> = {
  ball: "A ball to play with",
  shoes: "Shoes for your whole team",
  kit: "A kit for your whole team",
  joy: "Whoever scores for you can do this now",
};

/**
 * News that ATOS hang on. In the test the amount is what it says, with the balance as it is then. While they are only planned it
 * says what the app is to give, and that it does not yet. And while there is no word of them, what there is to say otherwise.
 */
function worth(label: string, atos: number, rewards: Rewards, balance: number, says: { readonly name: string; readonly done: string; readonly otherwise: string }): Award {
  const art: Art = { kind: "atos" };
  if (rewards === "test") return { label, name: `+${amountOf(atos)} ATOS`, line: `${says.done}. Your test balance is now ${amountOf(balance)} verifying ATOS`, art };
  const line = rewards === "hidden" ? says.otherwise : `${amountOf(atos)} verifying ATOS for this, once rewards open in the Atoshi app. Nothing is paid yet`;
  return { label, name: says.name, line, art };
}

/** What a match has brought besides its points. `was` is how the season stood before it, and `balance` how many ATOS they have after it, in the test. */
export function awardsOf(was: Season, { season, allGoals, fiveDays, cupWon }: After, rewards: Rewards, balance = 0): readonly Award[] {
  const news: Award[] = [];
  if (cupWon) news.push({ label: "Weekly Cup", name: "It Is Yours", line: "All three won. A new one comes on Monday", art: { kind: "cup" } });
  // With both at once the first page tells the balance as it was between them.
  if (fiveDays) news.push(worth("Match Days", VERIFYING.days, rewards, balance - (allGoals ? VERIFYING.goals : 0), { name: "Five Days", done: "Five match days this week", otherwise: "Five match days this week. That is all it takes" }));
  if (allGoals) news.push(worth("Today's Goals", VERIFYING.goals, rewards, balance, { name: "All Three", done: "All three are done", otherwise: "New ones come tomorrow" }));
  const looks = opened(season.number, was.points, season.points);
  const look = looks.at(-1);
  if (look) {
    const others = looks.slice(0, -1).map((stop) => stop.name);
    news.push({ label: "New Look", name: look.name, line: others.length > 0 ? `${others.join(" and ")} opened too. They are on your track` : WORN[look.kind], art: { kind: "look", stop: look } });
  }
  return news;
}

/** How the last week came out, if that has anything to tell. */
export function movedAward({ moved }: Season, rewards: Rewards): Award | null {
  if (!moved) return null;
  const { from, to, points, season } = moved;
  const name = DIVISIONS[to] ?? DIVISIONS[0];
  const art: Art = { kind: "badge", division: to };
  if (season > 0) {
    const atos = VERIFYING.league[to] ?? 0;
    const line =
      rewards === "hidden" || atos === 0
        ? "You keep every look. The next season begins now"
        : `You keep every look. ${amountOf(atos)} verifying ATOS ${rewards === "test" ? "are in your test balance" : "once rewards open in the Atoshi app"}`;
    return { label: `${seasonTitle(season)} Is Over`, name, line, art };
  }
  const line = to > from ? `One division up. Your best matches brought ${pointsOf(points)}` : "One division down. Ten good matches take you back up";
  return { label: "The League", name, line, art };
}
