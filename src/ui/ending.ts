// Why an online match came out as it did. Whoever is away at the end loses, whatever the score,
// and a win from nine points down looks like a mistake unless it is said.

/**
 * The line under the verdict, or "" when the score speaks for itself. `me` is the side of the person
 * looking, `them` the other person's name, and `away` who was away at the final whistle, by side.
 * A phone that missed the end is told the score and the winner and no more: when those two disagree,
 * somebody was away.
 */
export function whyWon(won: boolean, score: readonly number[], me: number, them: string, away?: readonly boolean[]): string {
  const ruled = away ? away[0] !== away[1] : won !== ((score[me] ?? 0) > (score[1 - me] ?? 0));
  if (!ruled) return "";
  return won ? `${them} did not come back, so the match is yours` : "You were away at the end, so the match is theirs";
}
