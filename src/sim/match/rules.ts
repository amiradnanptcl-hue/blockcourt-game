// What a level tells the match. Data only.

/** The moves that open as somebody plays, each as its bit in a team's `open`. What they do is in ./tricks.ts. */
export const Open = { StepBack: 1, AlleyOop: 2, Fire: 4, Spin: 8, Round: 16, Euro: 32, Fade: 64 } as const;
export const ALL_OPEN = 127;

/** How good a computer player is. It uses the same controls and the same shot as a person. */
export interface Skill {
  /** Steps between its decisions: its reaction time. */
  react: number;
  /** How far off the ideal release it can be, in steps, either way. */
  aimSpread: number;
  /** How far off the ball handler it guards, in metres. */
  guardGap: number;
  /** How far its idea of the right place to stand can be wrong, in metres. */
  positionError: number;
  /** Share of real chances to steal that it goes for. */
  stealRate: number;
  /** Share of shots it jumps at. */
  blockRate: number;
  /** Share of pump fakes it falls for. */
  fakeBite: number;
  /** The longest shot it will take, in metres. */
  shotRange: number;
  /** How far away the defender must be before it shoots, in metres. */
  openNeed: number;
  /** Share of top speed it moves at. */
  pace: number;
  /** Share of the time it looks after the ball when a defender is near. */
  care: number;
  /** Share of the time it gives the ball to a team-mate who is better placed. */
  pass: number;
  /** Share of its turns with the ball that it sets out for the basket, and turns down a jump shot on the way. */
  drive: number;
  /** Share of its turns with the ball that it will take a three, if it finds itself free behind the line. */
  three: number;
  /** Share of the chances it has for one of the moves that open in time that it takes. */
  tricks: number;
}

export interface MatchRules {
  halfSeconds: number;
  shotClockSeconds: number;
  /** Players a side, from 1 to 5. A real match is 5. */
  teamSize: number;
  /**
   * One entry per team. Null is a person, who steers one player of that team at a time.
   * Anything else is the computer playing the whole team at that skill.
   */
  skills: readonly (Skill | null)[];
  /** One entry per team: how well a person's team-mates play. The computer runs them. */
  mates: readonly Skill[];
  /**
   * How far a person's feet are helped to the right place in defence: 0 is not at all, and at 1
   * the stick only says when to leave. With any help, a stick at rest leaves their player to guard
   * by itself, as well as a team-mate would.
   */
  guide: number;
  /** How wide the timing windows are, for both sides, against the usual. Left out, they are the usual. */
  windows?: number;
  /**
   * How far the computer plays to the level of the person it is up against: 0 is not at all, and at 1 it
   * gives way as far as it can, and sharpens as far as it can. See ./temper.ts. Left out, not at all.
   */
  give?: number;
  /** By team: which of the moves that open in time it may do, as bits of `Open`. Left out, all of them. */
  open?: readonly number[];
}
