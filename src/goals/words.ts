// What the pages say of goals and stars, one piece of news at a time.
import { type Look, nextLook, opened } from "./looks";
import type { Row } from "./tally";

/** The first star of every match. */
export const WIN = "Win the match";

/** Under the stars of a match that had so many before it and has so many after: the ball that has opened, or how far off the next one is. */
export function starLine(before: number, after: number): string {
  const open = opened(before, after);
  if (open) return `The ${open.name} ball is yours`;
  const next = nextLook(after);
  if (!next) return "Every ball is yours";
  return next.left === 1 ? `1 more star opens the ${next.look.name} ball` : `${next.left} more stars open the ${next.look.name} ball`;
}

/** Under the name of a ball that is looked at, for somebody with so many stars. One that is open is put on as it is pressed, so there are two cases. */
export function ballLine(look: Look, stars: number): string {
  const left = look.stars - stars;
  return left <= 0 ? "You play with this one" : left === 1 ? "1 more star opens it" : `${left} more stars open it`;
}

/** Somebody's stars, and how many the next ball takes while there is one. */
export function starCount(stars: number): string {
  const next = nextLook(stars);
  return next ? `${stars} of ${next.look.stars}` : `${stars}`;
}

/** Where they come from. */
export const HOW = "Each match against the computer has three stars: win it, and reach its two goals";

/** How far a goal has come, once it has begun and while there is more of it to do. */
export function countLine({ goal, have, done }: Readonly<Row>): string {
  return have > 0 && !done ? `${have} of ${goal.need}` : "";
}
