// Where the players of a team stand. Roles are numbered from the point player, 0, who brings
// the ball up. Role r of one team guards role r of the other. Distances are in metres: across
// the court from its middle, and out from the basket the team attacks.

/** A set attack: point, two wings, a corner and a post. Pairs of across and out. */
const SET_FIVE: readonly number[] = [0, 7.6, -5.3, 5.4, 5.3, 5.4, -6.85, 1.0, 2.7, 1.4];
const SET_THREE: readonly number[] = [0, 7.2, -5.2, 4.4, 5.2, 4.4];
const SET_ONE: readonly number[] = [0, 7];

/**
 * Where the team-mates of the player bringing the ball in wait: across, and how far over
 * halfway towards the basket they attack. The point player has the ball, so its pair is unused.
 */
const BREAK_FIVE: readonly number[] = [0, 0, -5, -3, 5, -3, -3, 1, 3, 1];
const BREAK_THREE: readonly number[] = [0, 0, -4.5, -2, 4.5, -2];

function set(size: number): readonly number[] {
  return size <= 1 ? SET_ONE : size <= 3 ? SET_THREE : SET_FIVE;
}

/** Metres across the court at which `role` stands in a set attack. */
export function spotAcross(size: number, role: number): number {
  return set(size)[2 * role] ?? 0;
}

/** Metres out from the basket at which `role` stands in a set attack. */
export function spotOut(size: number, role: number): number {
  return set(size)[2 * role + 1] ?? 7;
}

export function breakAcross(size: number, role: number): number {
  return (size <= 3 ? BREAK_THREE : BREAK_FIVE)[2 * role] ?? 0;
}

/** Metres past halfway, towards the basket it attacks, at which `role` waits for the ball to come up. */
export function breakAhead(size: number, role: number): number {
  return (size <= 3 ? BREAK_THREE : BREAK_FIVE)[2 * role + 1] ?? 0;
}
