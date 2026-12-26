// The computer plays to the person's level. While it leads, or while the person's shots will not
// fall, its hand gets rougher, it reacts later, leaves more room and reaches less. When the person
// runs away with it, it sharpens again. It is worked out afresh at every step from the score and the
// shots, so there is nothing to remember, and both a replay and a check come to the same answer. It
// changes how well the computer plays, and never the ring, the ball or anybody's timing. Only + - * /.
import { SIM_HZ } from "../constants";
import { clamp, lerp } from "../math";
import type { MatchRules, Skill } from "./rules";
import type { MatchState } from "./state";

/** What a shot from the floor is worth to a sound player, in points: rather under half of them go in. */
const PAR = 0.9;
/** A point short of that weighs this much of a point behind on the board. */
const COLD = 1;
/** So many points are as much as it ever gives way for: with the whole match to come, and with none of it left. */
const FULL_EARLY = 7;
const FULL_LATE = 4;

// At its easiest and its sharpest, against what it is: times as much, or metres more.
const AIM = [2.3, 0.7] as const;
const REACT = [1.6, 0.75] as const;
const OUT = [1.6, 0.7] as const;
const GAP = [0.5, -0.2] as const;
const STEAL = [0.1, 1.8] as const;
const BLOCK = [0.2, 1.3] as const;
const SHOW = [0.2, 1.2] as const;
/** Whoever is having an easy day settles for a jump shot more often than they run at the ring. */
const DRIVE = [0.3, 1.2] as const;

/** How far the computer that plays `team` gives way at this step: 1 as far as it can, 0 not at all, and below that it plays better than it is. */
export function easeOf(s: MatchState, rules: MatchRules, team: number): number {
  const give = rules.give ?? 0;
  // Only the computer, and only against a person.
  if (give <= 0 || !rules.skills[team] || rules.skills[1 - team]) return 0;
  const person = s.stats[1 - team];
  const theirs = s.score[1 - team] ?? 0;
  if (!person) return 0;
  const lead = (s.score[team] ?? 0) - theirs;
  const cold = person.shots * PAR - (theirs - person.freeThrowsMade);
  const half = rules.halfSeconds * SIM_HZ;
  const left = s.half === 1 ? 0.5 + (0.5 * s.clock) / half : s.half === 2 ? (0.5 * s.clock) / half : 0;
  return clamp((lead + COLD * cold) / lerp(FULL_LATE, FULL_EARLY, left), -1, 1) * give;
}

function times(ends: readonly [number, number], ease: number): number {
  return ease >= 0 ? lerp(1, ends[0], ease) : lerp(1, ends[1], -ease);
}

/** A computer player of `skill` that gives way so far. Written into `out`: it is wanted at every step. */
export function tempered(skill: Skill, ease: number, out: Skill): Skill {
  out.react = skill.react * times(REACT, ease);
  out.aimSpread = skill.aimSpread * times(AIM, ease);
  out.guardGap = skill.guardGap + (ease >= 0 ? GAP[0] * ease : -GAP[1] * ease);
  out.positionError = skill.positionError * times(OUT, ease);
  out.stealRate = clamp(skill.stealRate * times(STEAL, ease), 0, 1);
  out.blockRate = clamp(skill.blockRate * times(BLOCK, ease), 0, 1);
  // Where it shoots from and who it passes to do not change: only how well it goes about it.
  out.fakeBite = skill.fakeBite;
  out.shotRange = skill.shotRange;
  out.openNeed = skill.openNeed;
  out.pace = skill.pace;
  out.care = skill.care;
  out.pass = skill.pass;
  out.drive = clamp(skill.drive * times(DRIVE, ease), 0, 1);
  out.three = skill.three;
  out.tricks = clamp(skill.tricks * times(SHOW, ease), 0, 1);
  return out;
}
