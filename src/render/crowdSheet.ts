// Who there is on the crowd's sheet and what they can be seen doing. The sheet, and the list of
// where each figure is on it (crowdTable.ts), are made by tools/art/crowd_sheet.py out of photographs of
// people who do not exist (tools/art/crowd_people.py).
import { FANS, FIGURES, POSES, SUITS } from "./crowdTable";

export { FANS, SCALE, SHEET } from "./crowdTable";
/** Everybody: those who can be here for either side, and then the two in suits, who never cheer. */
export const PEOPLE = FANS + SUITS;
export const MAN_IN_SUIT = FANS;
export const WOMAN_IN_SUIT = FANS + 1;

/** What they can be seen doing. The first six sit. In a suit, `Tense` is with folded arms, `Roar` points across the court and `Over` shouts through both hands; `Own` and `Lean` write something down. */
export const Pose = { Watch: 0, Lean: 1, Talk: 2, Own: 3, ClapOpen: 4, ClapShut: 5, Roar: 6, Over: 7, Head: 8, Tense: 9, ClapUp: 10 } as const;
export const SITTING = 6;

/** How far in front of the back of the seat the middle of whoever sits there is, in metres. */
export const SEATED_AHEAD = 0.2;

/** For each pose three dots of the table: the picture from the front and the one from the side (left, top, width, height), and where the middle is in each. */
export const POSE_DOTS = 3;

/** Where everything is, as the graphics chip reads it: a line for each person, four numbers to a dot. */
export function figureTable(): Float32Array {
  const table = new Float32Array(PEOPLE * POSES.length * POSE_DOTS * 4);
  for (let i = 0; i < PEOPLE * POSES.length; i++) {
    for (let turned = 0; turned < 2; turned++) {
      const from = i * 10 + turned * 5;
      for (let k = 0; k < 4; k++) table[i * POSE_DOTS * 4 + turned * 4 + k] = FIGURES[from + k]!;
      table[i * POSE_DOTS * 4 + 8 + turned] = FIGURES[from + 4]!;
    }
  }
  return table;
}
