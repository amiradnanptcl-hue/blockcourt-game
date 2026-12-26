// The computer player. It reads the match state and the seeded generator, and answers with
// the same kind of command a person's thumbs give. It has no other way to touch the game:
// its shots are timed, contested and blocked by exactly the rules a person plays under.
//
// Every player a person is not steering is one of these, team-mates included. With the ball
// it attacks. Without it, it finds room or runs to the basket. In defence it guards the ball,
// or stands goal-side of its own player and steps across when the ball gets past a team-mate.
import { dunks, finishes, Kind, timing } from "../finish";
import { clamp } from "../math";
import { nextFloat, nextRange } from "../rng";
import { pointsFrom } from "../rules";
import { longShot } from "../shot";
import { Move, NEUTRAL, packCommand, PASS, STICK_MAX } from "./command";
import { attackSign, HALF_LENGTH, HALF_WIDTH, HOOP_Z, PLAYER_RADIUS } from "./court";
import { toFloor } from "./dribble";
import { kindFor, kindGiven } from "./finishing";
import { spotAcross, spotOut } from "./formation";
import { nearestRival, openness, pickReceiver, placed, reachOf } from "./read";
import type { Skill } from "./rules";
import { Act, type Athlete, BallMode, type Brain, matchupOf, MatchPhase, type MatchState } from "./state";
import { LOB_IDEAL, lobTo, Trick } from "./tricks";
import {
  AIR_DRAG,
  CATCH_HEIGHT,
  CONTEST_FAR,
  COVER_GAP,
  DRIBBLE_SPEED,
  DRIBBLE_TICKS,
  DUNK_FROM,
  FADE_CALL,
  FLICK_CALL,
  FOUL_BODY,
  FOUL_CLOSING,
  FT_WAIT,
  HAND_REACH,
  LOB_CALL,
  REACH_HIT,
  SPACING,
  SPIN_FROM,
  STEAL_REACH,
  TAP_TICKS,
} from "./tuning";

/** With this little shot clock left it takes any shot within a stretch of its range. */
const HURRY_TICKS = 288;
/** How far beyond its range it will shoot from when hurried. From long range it runs closer first, for as long as the clock lets it. */
const HURRY_STRETCH = 2.5;
/** A defender further off than this is not in the way of a drive. */
const CLEAR_GAP = 4;
/** With the way clear it runs at this spot in front of the ring, and goes up on the way. */
const RIM_SPOT = 0.5;
/** With a hand in its face nearer the basket than this, it backs out before it tries again. */
const TOO_CLOSE = 1.0;
/** The spot in front of the basket: where it drives to in traffic, and where a miss most often comes down. */
const FRONT_SPOT = 1.7;
/** A defender less squarely in front than this has been got past: near enough to lay the ball up. */
const BESIDE = 0.6;
/** A defender this close in front has to be gone round, not through. */
const BLOCKED_GAP = 1.6;

// Setting out for the basket.
/** It only sets out from inside this, and starts going round a defender it is this near. */
const DRIVE_FROM = 11;
const ROUND_FROM = 2;
/** Where it aims while it goes round: this far on, and this far out to its side. */
const ROUND_ON = 1.6;
const ROUND_OUT = 2;
/** A defender this far across, as a share of the gap, has got in front of the side it chose. It may change hands and go back. */
const CUT_OFF = 0.25;
const SWITCH_CHANCE = 0.6;
/** From here it finishes, given this much room. Up against a defender it goes on round, or gives the ball up. */
const FINISH_FROM = 2.8;
const FINISH_ROOM = 1.25;
/** Further out than this a defender in its way is one to beat, not a reason to pass. */
const KICK_OUT = 3.4;
/** Nearer than this it will not stand about: each time it looks there is this chance that it goes up through whoever is there. */
const UNDER = 2.6;
const UNDER_CHANCE = 0.3;
/** A three is worth taking with this much more room than any other shot, and from no further out than where the long shots begin. */
const THREE_ROOM = 0.3;
/** It does not guard further from its basket than this. */
const PICKUP_RANGE = 8;
/** It only leaves the floor for a shot taken this close to it. */
const JUMP_RANGE = 1.5;
/** How close it gets to a shooter to bother the shot, if it guards as near as this. For every metre further off it guards, it stays so much further off here too. */
const CLOSE_OUT = 0.95;
const SNUG = 1.25;
const SLACK = 0.45;
/** It reads a run at the basket this many steps before the feet leave the floor. After that is too late to block one. */
const READ_DRIVE = 12;
/** How much room it leaves itself when it judges whether a jump would carry it into a shooter. */
const FOUL_ROOM = 0.12;

// What it has made of a shot going up in front of it.
const UNSEEN = 0;
/** Hands up, and it knows better than to leave the floor while it is running at the shooter. */
const CONTEST = 1;
/** Waiting for the shooter's feet to leave the floor before it goes up. */
const WAIT = 2;
/** Going up, whatever its own feet are doing. */
const FLY = 3;
/** Going up as soon as it can go straight up. */
const RISE = 4;
/** Hands up, and no thought for its feet. */
const LOOSE = 5;
/** Share of its reach at which it trusts a steal to land. */
const STEAL_SURE = 0.92;
const TAP_HOLD = 3;
/** Steps from its thumb going down to its hand arriving at the ball. */
const TAP_LANDS = TAP_HOLD + 1 + REACH_HIT;
/** It will not stand waiting for a bounce longer than this many steps. */
const TAP_WAIT = 31;
/** Seconds ahead it aims when chasing something that moves. */
const LEAD = 0.12;
const SLOW_RADIUS = 0.9;
/** Standing this near to where it means to be, in metres, it stays put. Nobody takes a step for less. */
const SETTLED = 0.22;
/** How much of its last misjudgement is still there when it looks again. Out of place, it is out of place for a second or two. */
const STILL_OUT = 0.9;
const NEWLY_OUT = Math.sqrt(1 - STILL_OUT * STILL_OUT);
const LANE_WIDTH = 4.5;

/** Chances out of one, each time it weighs up a defender in its way. */
const CROSS_CHANCE = 0.45;
const FAKE_CHANCE = 0.15;
const NEW_LANE_CHANCE = 0.12;
/** Changing hands closer to a defender than this would only hand the ball over. */
const SAFE_CROSS = 1.05;

// The moves that open in time. Each is a share of `Skill.tricks`, every time it weighs up a chance for one.
const BACK_CHANCE = 0.6;
const SPIN_CHANCE = 0.06;
const EURO_CHANCE = 0.9;
const ROUND_CHANCE = 0.8;
const FADE_CHANCE = 0.6;
const LOB_CHANCE = 0.01;
/** A hop back is for a jump shot: from no nearer the ring than this, and no further out than so much short of its range. */
const BACK_FROM = 3;
const BACK_LEAVES = 0.8;
/** A lay-up goes round somebody this near. A dunk is only dressed up with nobody this near. */
const EURO_NEAR = 2;
const ROUND_ALONE = 2.4;
/** With somebody nearer than this a jump shot may fall away from them. */
const FADE_NEAR = 1.9;
/** The step of a dunk or a lay-up at which it flicks. */
const DUNK_FLICK = 40;
const LAYUP_FLICK = 6;

// Passing.
/** Steps it keeps the ball after getting it before it will give it up again. */
const HOLD_TICKS = 40;
/** It starts looking for a pass this long before the shot clock makes it hurry. */
const PASS_EARLY = 180;
/** How much better placed a team-mate has to be for it to look for the pass. */
const PASS_EDGE = 0.25;
/** Share of its usual readiness to pass when nothing calls for one, and only this near the basket: further out it brings the ball up. */
const PASS_IDLE = 0.12;
const SET_UP_FROM = 10;

// Without the ball.
/** A run to the basket: how long it lasts, and how long before the same player makes another. */
const CUT_TICKS = 170;
const CUT_COOL = 420;
/** Where a run to the basket ends: to its own side of the basket, and out in front of it. */
const CUT_ACROSS = 1.3;
const CUT_OUT = 1.6;
/** Nobody runs to the basket until the ball is this near it. */
const CUT_WHEN = 11;
/** A defender this far off, or the wrong side of its player, is asleep: the time to go. */
const CUT_LOOSE = 2;
/** Chances out of one, each time it thinks, of going: with its defender asleep, and anyway. */
const CUT_OPEN = 0.2;
const CUT_ANYWAY = 0.04;

// Away from the ball in defence.
/** It drops off its player by this much for each metre the ball is further away than `SAG_FROM`. */
const SAG_FROM = 3;
const SAG_RATE = 0.3;
const SAG_MOST = 1.8;
/** Share of that drop it also takes towards the ball. */
const SAG_TO_BALL = 0.6;
/** The ball handler has to be this near the basket before anyone leaves a player to stop it. */
const HELP_RANGE = 7.5;
/** How much nearer the basket than its defender the ball has to be for that defender to be beaten. */
const HELP_BEATEN = 0.4;
/** A shot going up this near is its to bother, whoever it is guarding. */
const HELP_CONTEST = 2.6;

// A shot in the air, and a ball nobody has.
/** Those this near the basket go for the rebound, as do the two roles who play nearest it. */
const CRASH_RANGE = 4.5;
/** How far apart those going for a rebound stand. */
const BOARD_SPREAD = 0.8;
/** The defending team stands this much nearer the basket than the team that shot. */
const BOX_OUT = 0.35;
/** How many of a team go after a ball nobody has. */
const CHASERS = 2;

/**
 * Whether leaving the floor now would carry `me` into `q`. A jump keeps most of a run, and
 * a jumper still travelling at a shooter when they touch has fouled.
 */
function runningInto(me: Athlete, q: Athlete): boolean {
  const dx = q.x - me.x;
  const dz = q.z - me.z;
  const gap = Math.sqrt(dx * dx + dz * dz);
  if (gap < 1e-6) return true;
  const closing = (me.vx * dx + me.vz * dz) / gap;
  return closing > FOUL_CLOSING * 0.8 && gap - closing / AIR_DRAG < FOUL_BODY + FOUL_ROOM;
}

function aimAt(brain: Brain, x: number, z: number): void {
  const mx = HALF_WIDTH - PLAYER_RADIUS;
  const mz = HALF_LENGTH - PLAYER_RADIUS;
  brain.tx = x < -mx ? -mx : x > mx ? mx : x;
  brain.tz = z < -mz ? -mz : z > mz ? mz : z;
}

function attack(s: MatchState, skill: Skill, i: number, me: Athlete, foe: Athlete, brain: Brain, decide: boolean): void {
  const sign = attackSign(me.team);
  const hx = -me.x;
  const hz = sign * HOOP_Z - me.z;
  const d = Math.sqrt(hx * hx + hz * hz);

  if (me.act === Act.Shoot) {
    // The shot is on its way up: let go at the step it settled on, or before the clock beats it.
    if (me.t >= brain.shootAt || s.shotClock <= 3) brain.hold = false;
    if (brain.move === FLICK_CALL && me.t >= (dunks(me.kind) ? DUNK_FLICK : LAYUP_FLICK)) {
      // Away from whoever is nearest.
      brain.move = Move.Cross;
      brain.swipe = me.x > foe.x ? 1 : -1;
    }
    return;
  }
  brain.hold = false;
  brain.move = Move.Cross;
  if (me.act !== Act.Free) return;
  // What there is from here, at this pace, past these people.
  const kind = kindFor(s, i);
  // A dunk that is on will not be for long. That it does not leave for its next look.
  if (!decide && !dunks(kind)) return;

  if (brain.mindedAt !== s.heldSince) {
    brain.mindedAt = s.heldSince;
    const mind = nextFloat(s.rng);
    brain.driving = mind < skill.drive;
    brain.bold = mind >= 1 - skill.three;
    brain.round = 0;
  }
  if (nextFloat(s.rng) < NEW_LANE_CHANCE) brain.lane = nextRange(s.rng, -LANE_WIDTH, LANE_WIDTH);
  const ux = d > 1e-6 ? hx / d : 0;
  const uz = d > 1e-6 ? hz / d : sign;
  const rx = foe.x - me.x;
  const rz = foe.z - me.z;
  const gap = Math.sqrt(rx * rx + rz * rz);
  // How squarely the defender is between it and the basket: 1 is dead in front.
  const front = gap > 1e-6 ? (rx * ux + rz * uz) / gap : 1;
  const beaten = foe.act === Act.Stun || foe.act === Act.Reach || foe.act === Act.Jump;
  const clear = front < 0.2 || beaten || gap > CLEAR_GAP;
  const open = clear || gap >= skill.openNeed;

  // A way to the ring that was there a moment ago is still what a press gives, and has its own clock.
  const clock = timing(kindGiven(s, i, 0));
  const lastChance = clock.ideal + skill.react * 1.25 + skill.aimSpread + 12;
  const left = s.half <= 2 && s.clock < s.shotClock ? s.clock : s.shotClock;
  const driving = brain.driving && left >= HURRY_TICKS && d < DRIVE_FROM;
  let shoot = false;
  if (left < lastChance) shoot = true;
  else if (left < HURRY_TICKS) shoot = d <= skill.shotRange + HURRY_STRETCH && !longShot(d);
  else if (dunks(kind)) shoot = true;
  else if (kind === Kind.Layup) {
    // Running in with nobody in front, a stride or two more makes it a dunk.
    if (clear) shoot = d < DUNK_FROM;
    else {
      shoot = front < BESIDE || (driving ? d < FINISH_FROM && gap > FINISH_ROOM : open);
      if (!shoot && d < UNDER) shoot = nextFloat(s.rng) < UNDER_CHANCE;
    }
  }
  else if (brain.bold && !longShot(d) && gap >= skill.openNeed + THREE_ROOM && pointsFrom(me.x, hz) === 3) shoot = true;
  // With the way clear, or its mind on the basket, a jump shot would be a waste of it: it goes on.
  else if (d <= skill.shotRange && open) shoot = !clear && !driving;

  if (shoot) {
    // Its timing is as good as its skill: a spread about the ideal step, most often near it.
    const spread = (nextFloat(s.rng) + nextFloat(s.rng) - 1) * skill.aimSpread;
    brain.hold = true;
    brain.shootAt = clock.ideal + Math.round(spread);
    if (skill.tricks > 0) dressUp(s, skill, kindGiven(s, i, 0), gap, front, me, ux, uz, brain);
    return;
  }

  const ready = me.crossCool === 0 && s.catchT === 0;
  if (skill.tricks > 0 && s.size > 1 && lobTo(s, i) >= 0 && nextFloat(s.rng) < skill.tricks * LOB_CHANCE) {
    // Somebody is on the way to the ring with nobody in front: up it goes.
    brain.passTo = lobTo(s, i);
    brain.move = LOB_CALL;
    return;
  }

  if (s.size > 1 && s.tick - s.heldSince >= HOLD_TICKS) {
    // Is a team-mate better placed, with nobody in the way? Under pressure, or short of time,
    // or with one clearly better off, it looks for the pass as often as its skill says.
    const j = pickReceiver(s, i, 0, 0);
    const there = j >= 0 ? placed(s, i, j) : 0;
    if (there > 0) {
      const here = (0.25 + openness(s, i)) * reachOf(s, i);
      const pressed = !clear && gap < BLOCKED_GAP && !(driving && d > KICK_OUT);
      const called = pressed || left < HURRY_TICKS + PASS_EARLY || there > here + PASS_EDGE;
      if (nextFloat(s.rng) < (called ? skill.pass : d < SET_UP_FROM ? skill.pass * PASS_IDLE : 0)) {
        brain.passTo = j;
        return;
      }
    }
  }

  if (skill.tricks > 0 && ready && !clear && gap < BLOCKED_GAP + 0.3 && trick(s, skill, me, foe, d, ux, uz, driving, brain)) return;

  // A defender on the ball's side can take it. Change hands, if there is room to, once the ball is in them.
  const bx = s.ball.x - me.x;
  const bz = s.ball.z - me.z;
  const away = me.x - foe.x;
  if (
    gap < BLOCKED_GAP &&
    gap > SAFE_CROSS &&
    bx * rx + bz * rz > 0 &&
    ready &&
    (away > 0.2 || away < -0.2) &&
    nextFloat(s.rng) < skill.care
  ) {
    brain.swipe = away > 0 ? 1 : -1;
  }

  if (driving && !clear) {
    if (gap >= ROUND_FROM || front < 0.1) {
      aimAt(brain, 0, sign * (HOOP_Z - RIM_SPOT));
      return;
    }
    // Round whoever is there, on the side they are not, changing hands when they get across.
    const across = rx * uz - rz * ux;
    if (brain.round === 0) brain.round = across >= 0 ? 1 : -1;
    const room = gap > SAFE_CROSS && ready && brain.swipe === 0;
    if (across * brain.round < -CUT_OFF * gap && room && nextFloat(s.rng) < SWITCH_CHANCE) {
      brain.round = -brain.round;
      brain.swipe = uz * brain.round > 0 ? 1 : -1;
    }
    aimAt(brain, me.x + ux * ROUND_ON + uz * brain.round * ROUND_OUT, me.z + uz * ROUND_ON - ux * brain.round * ROUND_OUT);
    return;
  }

  // Where it would like to shoot from: the ring itself with the way clear, the spot in front of
  // it when it can get there, otherwise the edge of its range, along the lane it has taken a liking to.
  const reach = skill.shotRange - 0.8;
  let tx = clear ? 0 : brain.lane * 0.25;
  let tz = sign * (HOOP_Z - (clear ? RIM_SPOT : FRONT_SPOT));
  if (!clear && d > skill.shotRange) {
    tx = brain.lane;
    tz = sign * (HOOP_Z - reach);
  }

  if (!clear && gap < BLOCKED_GAP) {
    // Something has to give. Go round on the side the defender is not, with or without a
    // change of hands, or show the ball to get the defender off the floor.
    const side = rx * uz - rz * ux >= 0 ? 1 : -1;
    const lx = uz * side;
    const lz = -ux * side;
    const roll = nextFloat(s.rng);
    if (roll < FAKE_CHANCE && d <= skill.shotRange) {
      brain.hold = true;
      brain.shootAt = 16 + Math.round(nextFloat(s.rng) * (clock.takeoff - 22));
      return;
    }
    const room = gap > SAFE_CROSS && ready && brain.swipe === 0;
    if (roll < FAKE_CHANCE + CROSS_CHANCE && room && (lx > 0.3 || lx < -0.3)) brain.swipe = lx > 0 ? 1 : -1;
    if (gap <= SAFE_CROSS && bx * rx + bz * rz > 0 && nextFloat(s.rng) < skill.care) {
      // Too close, with the ball on the wrong side: step back and out before trying again.
      tx = me.x - ux * 1.2 + lx * 1.0;
      tz = me.z - uz * 1.2 + lz * 1.0;
    } else {
      tx = me.x + ux * 2.2 + lx * 1.9;
      tz = me.z + uz * 2.2 + lz * 1.9;
    }
  } else if (!clear && d < TOO_CLOSE) {
    tx = 0;
    tz = sign * (HOOP_Z - FRONT_SPOT);
  }
  aimAt(brain, tx, tz);
}

/** Whether it does something about a defender in its way that takes some doing: a hop back for the shot, or a turn past them. */
function trick(s: MatchState, skill: Skill, me: Athlete, foe: Athlete, d: number, ux: number, uz: number, driving: boolean, brain: Brain): boolean {
  if (me.vx * ux + me.vz * uz > SPIN_FROM + 0.2) {
    // On the run, with them in front or on the side the ball is on: round the other way.
    const right = (foe.z - me.z) * ux - (foe.x - me.x) * uz;
    if (right * me.side < -0.25 || nextFloat(s.rng) >= skill.tricks * SPIN_CHANCE) return false;
    brain.move = Move.Spin;
  } else {
    if (driving || d < BACK_FROM || d > skill.shotRange - BACK_LEAVES || nextFloat(s.rng) >= skill.tricks * BACK_CHANCE) return false;
    brain.move = Move.Back;
  }
  brain.swipe = 1;
  return true;
}

/** What it makes of the shot it has just set out on: a turn, a wide step, or a lean away. */
function dressUp(s: MatchState, skill: Skill, kind: Kind, gap: number, front: number, me: Athlete, ux: number, uz: number, brain: Brain): void {
  if (dunks(kind)) {
    if (gap > ROUND_ALONE && nextFloat(s.rng) < skill.tricks * ROUND_CHANCE) brain.move = FLICK_CALL;
  } else if (kind === Kind.Layup) {
    if (gap < EURO_NEAR && nextFloat(s.rng) < skill.tricks * EURO_CHANCE) brain.move = FLICK_CALL;
  } else if (kind === Kind.Jumper && gap < FADE_NEAR && front > 0.4 && nextFloat(s.rng) < skill.tricks * FADE_CHANCE) {
    brain.move = FADE_CALL;
    aimAt(brain, me.x - ux * 3, me.z - uz * 3);
  }
}

/** It looks again at where it stands, and carries most of its last misjudgement with it. */
function misjudge(s: MatchState, brain: Brain): void {
  brain.outX = brain.outX * STILL_OUT + nextRange(s.rng, -NEWLY_OUT, NEWLY_OUT);
  brain.outZ = brain.outZ * STILL_OUT + nextRange(s.rng, -NEWLY_OUT, NEWLY_OUT);
}

/** Guarding the ball. */
function defend(s: MatchState, skill: Skill, me: Athlete, foe: Athlete, brain: Brain, decide: boolean): void {
  const gz = attackSign(foe.team) * HOOP_Z;
  const hx = -foe.x;
  const hz = gz - foe.z;
  const d = Math.sqrt(hx * hx + hz * hz);
  const ux = d > 1e-6 ? hx / d : 0;
  const uz = d > 1e-6 ? hz / d : 1;
  const rx = me.x - foe.x;
  const rz = me.z - foe.z;
  const gap = Math.sqrt(rx * rx + rz * rz);
  const shooting = foe.act === Act.Shoot;

  if (brain.tapAt >= 0) {
    // A reach under way: wait for its moment, a short press, then let go.
    brain.hold = s.tick >= brain.tapAt && s.tick < brain.tapAt + TAP_HOLD;
    if (s.tick >= brain.tapAt + TAP_HOLD) brain.tapAt = -1;
  } else if (shooting) {
    if (brain.shotCall === UNSEEN) {
      // It sees the shot go up only when it next looks: that is its reaction time.
      if (decide) {
        // The biting kind has no thought for its feet, at this shot. The patient kind will not
        // leave the floor while it is still running at the shooter.
        const bites = nextFloat(s.rng) < skill.fakeBite;
        brain.shotCall = bites ? LOOSE : CONTEST;
        brain.hold = gap <= CONTEST_FAR + 0.6;
        if (gap <= JUMP_RANGE && nextFloat(s.rng) < skill.blockRate) {
          // The biting kind goes up at once. The patient kind waits for the shooter's feet to leave, or the last stride before it.
          if (bites) {
            brain.shotCall = FLY;
            brain.jumpAt = s.tick + 2;
          } else brain.shotCall = WAIT;
        }
      }
    } else if (brain.shotCall === WAIT && foe.t >= timing(foe.kind).takeoff - (finishes(foe.kind) ? READ_DRIVE : 0)) {
      brain.shotCall = RISE;
      brain.jumpAt = s.tick + (skill.react >> 2);
    }
    if (brain.jumpAt >= 0 && s.tick >= brain.jumpAt && me.act === Act.Up && (brain.shotCall === FLY || !runningInto(me, foe))) {
      brain.hold = false;
      brain.jumpAt = -1;
    }
  } else {
    brain.shotCall = UNSEEN;
    brain.jumpAt = -1;
    if (brain.hold) {
      // Hands come down, but not so soon that letting go would count as a reach.
      if (me.act !== Act.Up || me.t > TAP_TICKS) brain.hold = false;
    } else if (decide && me.act === Act.Free && foe.act === Act.Free) {
      const bx = s.ball.x - me.x;
      const bz = s.ball.z - me.z;
      const sure = STEAL_REACH * STEAL_SURE;
      // The ball can only be taken down by the floor. It aims its hand for the next time the
      // ball gets there, as well as its timing allows, if that is soon enough to be worth it.
      const wait = (DRIBBLE_TICKS + toFloor(s.bounce, foe.cross) - TAP_LANDS) % DRIBBLE_TICKS;
      if (bx * bx + bz * bz <= sure * sure && wait <= TAP_WAIT && nextFloat(s.rng) < skill.stealRate) {
        const off = Math.round((nextFloat(s.rng) + nextFloat(s.rng) - 1) * skill.aimSpread);
        brain.tapAt = s.tick + (wait + off > 0 ? wait + off : 0);
      }
    }
  }

  if (shooting) {
    // Get a hand in the shooter's face, from the basket side. Not before it has seen that it is a shot.
    if (brain.shotCall === UNSEEN) return;
    const off = CLOSE_OUT + (skill.guardGap > SNUG ? (skill.guardGap - SNUG) * SLACK : 0);
    aimAt(brain, foe.x + ux * off, foe.z + uz * off);
    return;
  }
  if (!decide) return;
  // Stand on the line from the ball to the basket, at its guarding distance, give or take
  // its own misjudgement. Far up the court it waits rather than chases.
  let stand = d - skill.guardGap;
  if (stand > PICKUP_RANGE) stand = PICKUP_RANGE;
  if (stand < 0.4) stand = d < 0.8 ? d / 2 : 0.4;
  misjudge(s, brain);
  aimAt(brain, -ux * stand + foe.vx * LEAD + brain.outX * skill.positionError, gz - uz * stand + foe.vz * LEAD + brain.outZ * skill.positionError);
}

/** Whether any team-mate of player `i` is on a run to the basket. */
function mateCutting(s: MatchState, i: number, team: number): boolean {
  const from = team * s.size;
  for (let k = from; k < from + s.size; k++) {
    const brain = s.brains[k];
    if (k !== i && brain && brain.cutT > 0) return true;
  }
  return false;
}

/** Its team has the ball and it does not: find room, or run to the basket. */
function support(s: MatchState, i: number, me: Athlete, holder: Athlete, brain: Brain, decide: boolean): void {
  brain.hold = false;
  brain.tapAt = -1;
  brain.jumpAt = -1;
  brain.shootAt = -1;
  brain.shotCall = 0;
  brain.helpOn = -1;
  if (brain.cutCool > 0) brain.cutCool--;
  const sign = attackSign(me.team);
  const gz = sign * HOOP_Z;
  const across = spotAcross(s.size, me.role);

  if (brain.cutT > 0) {
    // On its way to the front of the basket, on its own side of it.
    brain.cutT--;
    const side = across < 0 ? -1 : across > 0 ? 1 : me.x < 0 ? -1 : 1;
    const tx = side * CUT_ACROSS;
    const tz = sign * (HOOP_Z - CUT_OUT);
    aimAt(brain, tx, tz);
    const dx = tx - me.x;
    const dz = tz - me.z;
    if (brain.cutT === 0 || dx * dx + dz * dz < 0.5) {
      brain.cutT = 0;
      brain.cutCool = CUT_COOL;
      brain.until = s.tick;
    }
    return;
  }
  if (!decide) return;

  // Its own place in the set, moved over if the ball has come too near it.
  let tx = across;
  let tz = sign * (HOOP_Z - spotOut(s.size, me.role));
  let dx = tx - holder.x;
  let dz = tz - holder.z;
  let d = Math.sqrt(dx * dx + dz * dz);
  if (d < SPACING) {
    if (d < 1e-6) {
      dx = holder.x > 0 ? -1 : 1;
      dz = 0;
      d = 1;
    }
    tx = holder.x + (dx / d) * SPACING;
    tz = holder.z + (dz / d) * SPACING;
  }

  const bx = -holder.x;
  const bz = gz - holder.z;
  if (me.role > 0 && brain.cutCool === 0 && bx * bx + bz * bz < CUT_WHEN * CUT_WHEN && !mateCutting(s, i, me.team)) {
    const man = s.players[matchupOf(s, i)];
    let chance = CUT_ANYWAY;
    if (man) {
      const mx = man.x - me.x;
      const mz = man.z - me.z;
      const mine = me.x * me.x + (gz - me.z) * (gz - me.z);
      const its = man.x * man.x + (gz - man.z) * (gz - man.z);
      if (mx * mx + mz * mz > CUT_LOOSE * CUT_LOOSE || its > mine) chance = CUT_OPEN;
    }
    if (nextFloat(s.rng) < chance) brain.cutT = CUT_TICKS;
  }
  aimAt(brain, tx, tz);
}

/** Whether, of its team apart from the one guarding the ball, player `i` is nearest to `holder`. */
function nearestHelper(s: MatchState, i: number, me: Athlete, holder: Athlete, guard: number): boolean {
  const dx = holder.x - me.x;
  const dz = holder.z - me.z;
  const mine = dx * dx + dz * dz;
  const from = me.team * s.size;
  for (let k = from; k < from + s.size; k++) {
    const q = s.players[k];
    if (!q || k === i || k === guard) continue;
    const qx = holder.x - q.x;
    const qz = holder.z - q.z;
    const d = qx * qx + qz * qz;
    if (d < mine || (d === mine && k < i)) return false;
  }
  return true;
}

/**
 * The other team has the ball and somebody else is guarding it. It stands goal-side of its own
 * player, further off and nearer the ball the further away the ball is. `holder` is whoever
 * has the ball, or is about to.
 */
function cover(s: MatchState, skill: Skill, i: number, me: Athlete, holder: Athlete, brain: Brain, decide: boolean): void {
  const man = s.players[matchupOf(s, i)];
  if (!man) return;
  const held = s.ballMode === BallMode.Held;
  if (held && holder.act === Act.Shoot) {
    const dx = holder.x - me.x;
    const dz = holder.z - me.z;
    if (dx * dx + dz * dz < HELP_CONTEST * HELP_CONTEST) {
      defend(s, skill, me, holder, brain, decide);
      return;
    }
  }
  brain.hold = false;
  brain.tapAt = -1;
  brain.jumpAt = -1;
  brain.shotCall = 0;
  if (!decide) return;

  const gz = attackSign(man.team) * HOOP_Z;
  if (held) {
    // Has the ball got past whoever guards it, near enough the basket to matter? Then the
    // nearest of the others leaves its own player and steps across.
    const guard = matchupOf(s, s.holder);
    const g = s.players[guard];
    const toHoop = Math.sqrt(holder.x * holder.x + (gz - holder.z) * (gz - holder.z));
    if (g && toHoop < HELP_RANGE) {
      const its = Math.sqrt(g.x * g.x + (gz - g.z) * (gz - g.z));
      const beaten = g.act === Act.Stun || g.act === Act.Reach || its > toHoop + HELP_BEATEN;
      if (beaten && nearestHelper(s, i, me, holder, guard)) {
        brain.helpOn = s.holder;
        return;
      }
    }
  }

  const hx = -man.x;
  const hz = gz - man.z;
  const h = Math.sqrt(hx * hx + hz * hz);
  const bx = holder.x - man.x;
  const bz = holder.z - man.z;
  const far = Math.sqrt(bx * bx + bz * bz);
  const sag = far > SAG_FROM ? Math.min((far - SAG_FROM) * SAG_RATE, SAG_MOST) : 0;
  let gap = COVER_GAP + sag;
  if (gap > h * 0.8) gap = h * 0.8;
  misjudge(s, brain);
  const tx = man.x + (h > 1e-6 ? (hx / h) * gap : 0) + (far > 1e-6 ? (bx / far) * sag * SAG_TO_BALL : 0);
  const tz = man.z + (h > 1e-6 ? (hz / h) * gap : 0) + (far > 1e-6 ? (bz / far) * sag * SAG_TO_BALL : 0);
  aimAt(brain, tx + man.vx * LEAD + brain.outX * skill.positionError, tz + man.vz * LEAD + brain.outZ * skill.positionError);
}

/** Whether fewer than `most` of its team-mates are nearer the ball than player `i`. */
function amongNearest(s: MatchState, i: number, me: Athlete, most: number): boolean {
  const b = s.ball;
  const dx = b.x - me.x;
  const dz = b.z - me.z;
  const mine = dx * dx + dz * dz;
  const from = me.team * s.size;
  let nearer = 0;
  for (let k = from; k < from + s.size; k++) {
    const q = s.players[k];
    if (!q || k === i) continue;
    const qx = b.x - q.x;
    const qz = b.z - q.z;
    const d = qx * qx + qz * qz;
    if (d < mine || (d === mine && k < i)) nearer++;
  }
  return nearer < most;
}

function chase(s: MatchState, i: number, me: Athlete, brain: Brain, decide: boolean): void {
  const b = s.ball;
  // What it made of a shot it keeps in mind until that shot has come down.
  if (s.ballMode !== BallMode.Shot) brain.shotCall = UNSEEN;
  brain.jumpAt = -1;
  brain.shootAt = -1;
  if (brain.tapAt >= 0) {
    brain.hold = s.tick < brain.tapAt + TAP_HOLD;
    if (!brain.hold) brain.tapAt = -1;
  } else brain.hold = false;

  if (s.ballMode === BallMode.Shot) {
    if (!decide) return;
    // A miss most often comes down in front of the basket.
    if (s.size === 1) {
      aimAt(brain, b.x * 0.2, s.target * (HOOP_Z - FRONT_SPOT));
      return;
    }
    const ours = attackSign(me.team) === s.target;
    const hz = s.target * HOOP_Z - me.z;
    if (me.role >= s.size - 2 || me.x * me.x + hz * hz < CRASH_RANGE * CRASH_RANGE) {
      // To the boards, side by side, with the defending team on the inside.
      const off = (me.role - (s.size - 1) / 2) * BOARD_SPREAD;
      aimAt(brain, b.x * 0.2 + off, s.target * (HOOP_Z - FRONT_SPOT - (ours ? BOX_OUT : -BOX_OUT)));
    } else if (ours) {
      // Stays out, in its place, ready to get back.
      aimAt(brain, spotAcross(s.size, me.role), s.target * (HOOP_Z - spotOut(s.size, me.role)));
    } else {
      const man = s.players[matchupOf(s, i)];
      if (man) aimAt(brain, man.x * 0.85, man.z + s.target * COVER_GAP);
    }
    return;
  }
  if (s.ballMode !== BallMode.Loose) return;
  // The nearest go after it. The rest hold their ground.
  if (s.size > 1 && !amongNearest(s, i, me, CHASERS)) return;
  aimAt(brain, b.x + b.vx * LEAD, b.z + b.vz * LEAD);
  // One coming down within reach of a jump is worth going up for.
  const dx = b.x - me.x;
  const dz = b.z - me.z;
  const falling = b.vy < 0 && b.y > CATCH_HEIGHT + 0.1 && b.y < HAND_REACH + 0.9;
  if (falling && me.act === Act.Free && brain.tapAt < 0 && s.graceT === 0 && dx * dx + dz * dz < 0.64) {
    brain.tapAt = s.tick;
    brain.hold = true;
  }
}

/** The stick that keeps a dribbler going at this speed, one way. */
function drift(v: number): number {
  return Math.round(clamp(v / DRIBBLE_SPEED, -1, 1) * STICK_MAX);
}

/** What the computer does this step with player `slot`. */
export function think(s: MatchState, skill: Skill, slot: number): number {
  const me = s.players[slot];
  const brain = s.brains[slot];
  if (!me || !brain) return NEUTRAL;
  if (s.phase !== MatchPhase.Live) {
    brain.hold = false;
    brain.tapAt = -1;
    brain.jumpAt = -1;
    brain.shootAt = -1;
    brain.shotCall = 0;
    brain.swipe = 0;
    brain.passTo = -1;
    brain.helpOn = -1;
    return NEUTRAL;
  }

  if (me.trick === Trick.Lob) {
    // A ball has been thrown up to the ring for it: up to meet it, and a tap as it gets there.
    if (brain.shootAt < 0) brain.shootAt = LOB_IDEAL + Math.round((nextFloat(s.rng) + nextFloat(s.rng) - 1) * skill.aimSpread);
    brain.hold = me.act === Act.Shoot && me.t >= brain.shootAt;
    return packCommand(0, 0, brain.hold, 0, 0);
  }

  // It looks again when its time comes round, and as the ball arrives in its own hands.
  const caught = s.ballMode === BallMode.Held && s.holder === slot && s.tick - s.heldSince <= 1;
  const decide = s.tick >= brain.until || caught;
  if (decide) brain.until = s.tick + Math.round(skill.react * (0.75 + 0.5 * nextFloat(s.rng)));

  const holder = s.ballMode === BallMode.Held ? s.players[s.holder] : undefined;
  const catcher = s.ballMode === BallMode.Pass ? s.players[s.passTo] : undefined;
  // Help is for one ball handler. Once the ball has left those hands, it goes back to its own player.
  if (brain.helpOn >= 0 && (!holder || brain.helpOn !== s.holder)) brain.helpOn = -1;
  if (holder && s.holder === slot && s.throwT > 0) {
    // Its pass is on the way out of its hands. It goes on the way it was going.
    brain.hold = false;
    return packCommand(drift(me.vx), drift(me.vz), false, 0, 0);
  }
  if (holder && s.holder === slot) {
    const foe = s.players[nearestRival(s, slot)];
    if (!foe) return NEUTRAL;
    attack(s, skill, slot, me, foe, brain, decide);
    const to = brain.passTo;
    const q = s.players[to];
    brain.passTo = -1;
    if (q && me.act === Act.Free) {
      // The pass is made the way a person makes it: the stick towards the team-mate, and the button.
      const px = q.x - me.x;
      const pz = q.z - me.z;
      const pd = Math.sqrt(px * px + pz * pz);
      const ax = pd > 1e-6 ? Math.round((px / pd) * STICK_MAX) : 0;
      const az = pd > 1e-6 ? Math.round((pz / pd) * STICK_MAX) : 0;
      if (brain.move === LOB_CALL || pickReceiver(s, slot, ax, az) === to) return packCommand(ax, az, false, PASS, 0);
    }
  } else if (holder) {
    if (holder.team === me.team) support(s, slot, me, holder, brain, decide);
    else if (matchupOf(s, slot) === s.holder) defend(s, skill, me, holder, brain, decide);
    else {
      if (decide || brain.helpOn < 0) {
        brain.helpOn = -1;
        cover(s, skill, slot, me, holder, brain, decide);
      }
      if (brain.helpOn === s.holder) defend(s, skill, me, holder, brain, decide);
    }
  } else if (catcher) {
    if (slot === s.passTo) {
      // The pass is for it: go and meet the ball.
      brain.hold = false;
      aimAt(brain, s.passX, s.passZ);
    } else if (catcher.team === me.team) support(s, slot, me, catcher, brain, decide);
    else cover(s, skill, slot, me, catcher, brain, decide);
  } else chase(s, slot, me, brain, decide);

  // Letting go with the hands up is a jump. One that knows better keeps them up for as long
  // as a jump would carry it into a shooter who is not yet back on the floor.
  if (!brain.hold && me.held && me.act === Act.Up && brain.shotCall !== FLY && brain.shotCall !== LOOSE) {
    const up = s.players[holder ? s.holder : s.ballMode === BallMode.Shot ? s.shooter : -1];
    if (up && up.team !== me.team && up.act === Act.Shoot && runningInto(me, up)) brain.hold = true;
  }

  // Steer for the spot it has in mind, easing off as it arrives.
  const dx = brain.tx - me.x;
  const dz = brain.tz - me.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  let mx = 0;
  let mz = 0;
  const still = me.vx * me.vx + me.vz * me.vz < 0.01;
  if (d > 1e-6 && !(still && d < SETTLED && s.holder !== slot)) {
    const full = STICK_MAX * skill.pace;
    const push = d < SLOW_RADIUS ? (full * d) / SLOW_RADIUS : full;
    mx = Math.round((dx / d) * push);
    mz = Math.round((dz / d) * push);
  }
  const { swipe } = brain;
  const move = swipe !== 0 ? brain.move : 0;
  if (swipe !== 0) brain.move = Move.Cross;
  brain.swipe = 0;
  return packCommand(mx, mz, brain.hold, swipe, move);
}

/** Steps it stands at the line with the ball before it starts its free throw. */
const LINE_BREATH = 90;

/**
 * At the line. A breath, then the same shot as any other, timed as well as its skill allows.
 * Only the button means anything here.
 */
export function thinkAtLine(s: MatchState, skill: Skill, slot: number): number {
  const me = s.players[slot];
  const brain = s.brains[slot];
  if (!me || !brain) return NEUTRAL;
  if (me.act === Act.Shoot) {
    if (me.t >= brain.shootAt) brain.hold = false;
  } else if (s.ballMode !== BallMode.Held || s.holder !== slot) brain.hold = false;
  else if (!brain.hold && s.ftT <= FT_WAIT - LINE_BREATH) {
    const spread = (nextFloat(s.rng) + nextFloat(s.rng) - 1) * skill.aimSpread;
    brain.hold = true;
    brain.shootAt = timing(Kind.Set).ideal + Math.round(spread);
  }
  return packCommand(0, 0, brain.hold, 0, 0);
}
