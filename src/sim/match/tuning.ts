// The numbers that set how a match feels. Metres, metres a second, and 120 Hz steps.
// Everything here is the same for a person and for the computer.

// Moving.
export const RUN_SPEED = 5.0;
/** A player with the ball is slower than one without, so a defender who reacts can stay in front. */
export const DRIBBLE_SPEED = 4.3;
export const HANDS_UP_SPEED = 3.4;
/** A defender facing the ball keeps a stance: it slides and backs off no faster than this, and runs flat out only at the ball. */
export const SLIDE_SPEED = 3.7;
/** How near the ball handler that goes for, in full and at all, and how squarely it has to run at the ball to be out of it. */
export const STANCE_NEAR = 3;
export const STANCE_FAR = 4.5;
export const STANCE_TURN = 0.6;
export const ACCEL = 28;
export const DECEL = 36;
/** How hard the feet plant when a shot starts. */
export const SHOT_BRAKE = 30;
export const AIR_DRAG = 8;
/** Share of the way the body turns towards where it wants to face, each step. */
export const TURN = 0.12;

// Dribbling.
/** One bounce, floor to floor. Its shape is in ./dribble.ts. */
export const DRIBBLE_TICKS = 72;
/** The most the lead of the ball on a runner changes in a step: it follows the feet, a little late. */
export const LEAD_STEP = 0.03;
/** With a defender this near in front the ball is held back to this share of its lead, and it has all of it again from this far. */
export const SHIELD_NEAR = 1.2;
export const SHIELD_FAR = 2.5;
export const SHIELD_LEAD = 0.5;
export const CROSS_COOL = 48;
export const BURST_TICKS = 16;
export const BURST_SPEED = 6.5;
/** Slower than this, a change of hands goes between the legs. It keeps the ball from a defender in front, and gains less ground. */
export const LEGS_SPEED = 1.2;
export const LEGS_BURST = 0.6;
/** Steps over which the hands gather the ball from a dribble into a shot. */
export const GATHER_TICKS = 12;
/** A ball that is wanted in both hands while it is on its way down gets to the floor this many times as fast. */
export const FALL_FASTER = 2;

// The shot. Timing itself lives in ../shot.ts.
/** Inside this the timing windows are at their widest: the reward for driving. */
export const CLOSE_RANGE = 1.5;
export const CLOSE_FADE = 2;
export const CLOSE_SCALE = 1.3;
/** The nearest the ball may be let go to the middle of the ring, measured along the floor. */
export const MIN_THROW = 0.35;

// Finishing at the basket. The clocks, leaps and paths are in ../finish.ts.
/** Inside this, running at the ring gives a lay-up. Inside the second, so does standing. */
export const LAYUP_FROM = 3.8;
export const LAYUP_STAND = 2;
export const LAYUP_SPEED = 1.5;
/** Inside this, running at the ring this fast with the way clear gives a dunk. */
export const DUNK_FROM = 3.6;
export const DUNK_SPEED = 2.8;
/**
 * Steps that a way to the ring is still given for once it is no longer there. A run is over sooner than two
 * thumbs can change places, and the button goes on saying what it said for nearly as long (src/ui/actions.ts).
 */
export const OFFER_TICKS = 18;
/** The way is clear with no opponent in front this near to it. */
export const DUNK_ROOM = 0.62;
/** Inside this and with nobody in the way, a slam with both hands, from a stand. */
export const SLAM_FROM = 1.35;
/** Steps before the feet of a slam move. */
export const SLAM_PLANT = 34;
/** The fastest a run-up carries the body, and how hard it can push. */
export const FINISH_SPEED = 5.5;
export const FINISH_ACCEL = 40;
/** A run-up bends to pass a body in its way by this much, middle to middle, and no faster than this to the side. */
export const ROUND = 0.84;
export const ROUND_SPEED = 2.6;
/** How fast the body goes on past the basket after a lay-up. */
export const LAYUP_DRIFT = 1.4;
/** How hard the ring holds on to a body that hangs from it: metres a second for each metre out of place. */
export const HANG_PULL = 10;
/** Further than this to one side of the ring, the hand on that side does the finishing. */
export const HAND_SIDE = 0.35;
/** Nobody bothers a dunk as they would a shot. */
export const DUNK_CONTEST = 0.5;

// The moves that open in time: see ./tricks.ts.
/** A step-back: a hop of so many steps, as fast as this at first, and steps before the next move with the ball. */
export const BACK_TICKS = 34;
export const BACK_SPEED = 7.8;
export const BACK_COOL = 84;
/** A spin is for somebody going at least this fast. It goes on at this pace, and so far to the side. */
export const SPIN_FROM = 1.6;
export const SPIN_PACE = 3.4;
export const SPIN_ASIDE = 2.6;
export const SPIN_COOL = 100;
/** Steps in which the hand gathers the ball for it. */
export const SPIN_TAKE = 8;
/** A defender this near who runs the wrong way at this speed or more as the ball changes direction loses their feet, for so many steps. */
export const ANKLE_NEAR = 1.9;
export const ANKLE_SPEED = 2.8;
export const ANKLE_STUN = 56;
/** A dunk can still be given a turn up to this step. It begins no sooner than the first of these. */
export const ROUND_FIRST = 38;
export const ROUND_LAST = 58;
/** What a turn in the air takes off the timing windows. */
export const ROUND_TIGHT = 0.7;
/** A lay-up can still go wide up to this step. For so many steps it goes to the side, at most this fast. */
export const EURO_LAST = 38;
export const EURO_TICKS = 22;
export const EURO_SPEED = 5.4;
export const EURO_PUSH = 95;
/** After it the body is between the ball and whoever is no further than this to the side it went. That is all the reach they have left for a block. */
export const EURO_PAST = 0.3;
export const EURO_SHIELD = 0.45;
/** How far the stick has to be pulled away from the ring for a shot to fade, of `STICK_MAX`. */
export const FADE_PULL = 4.5;
/** How fast a fadeaway drifts back, what is left of a defender's hand in the face, and what it takes off the timing windows. */
export const FADE_SPEED = 1.5;
export const FADE_CLEAR = 0.55;
export const FADE_TIGHT = 0.86;
/** The push for it comes so many steps before the feet leave the floor. */
export const FADE_SOONER = 8;
/** An alley-oop goes to somebody no nearer the ring than the first of these, and no further than the second. */
export const LOB_LAND = 1.3;
export const LOB_FROM = 4.6;
/** And so far from whoever throws it, at the least and at the most. */
export const LOB_NEAR = 2.4;
export const LOB_FAR = 11;
/** A stick this much in line with whoever is on the way up, or with the ring, still means them: the cosine of the angle between. */
export const LOB_POINT = 0.5;
/** The way up is clear with nobody in front this near to it. */
export const LOB_ROOM = 0.6;
/** Steps the other side watches for the next one after a team has thrown one up: half a minute. */
export const LOB_WARY = 3600;
/** It leaves the hands over the head, out of reach of whoever guards the thrower. */
export const LOB_HEIGHT = 2.2;
/** Steps in which it gets up there. */
export const LOB_PUSH = 14;
export const LOB_AHEAD = 0.3;
/** Steps the ball is in the air at the least and at the most, and how fast it goes over the floor if it can. */
export const LOB_LEAST = 84;
export const LOB_MOST = 112;
export const LOB_SPEED = 12.5;
/** Steps the ball takes to settle into the hand that meets it. */
export const LOB_TAKE = 5;
/** What the computer's `move` says it has in mind, over and above a flick's own: a pass thrown up to the ring, a flick on the way up to it, and a shot that fades. */
export const LOB_CALL = 3;
export const FLICK_CALL = 4;
export const FADE_CALL = 5;
/** How far from the ring the leap for it begins, in metres. */
export const LEAP_FROM = 3;

// A hand in the face.
export const CONTEST_NEAR = 1.0;
export const CONTEST_FAR = 2.2;
/** A full contest takes this share off the timing windows. */
export const CONTEST_SHRINK = 0.6;
/** How much a defender with hands down, or one off balance, still bothers a shooter. */
export const HANDS_DOWN = 0.4;
export const OFF_BALANCE = 0.15;
/** The defender counts fully when within this cosine of the line to the basket. */
export const CONTEST_CONE = 0.7;

// Defending.
/** A press shorter than this is a tap. */
export const TAP_TICKS = 22;
export const REACH_HIT = 4;
/**
 * How near the ball a reaching hand must be. Short on purpose: a ball kept at the far side is
 * safe from a defender in front. It can be taken from its own side, as it crosses the body,
 * or when the handler runs it into a defender.
 */
export const STEAL_REACH = 0.62;
/**
 * A ball above this is still in the handler's hand, or close to it, and cannot be taken.
 * It is below this for about a quarter of each bounce, either side of the floor: a window of
 * about a sixth of a second, so a steal is a matter of timing the tap and not of tapping often.
 */
export const STEAL_HEIGHT = 0.52;
export const REACH_MISS_STUN = 66;
/**
 * A reach that finds the ball this high has found the hand on top of it: a foul. The ball is
 * that high for about a third of each bounce, round the top. Between this and the height a
 * thief can take it from, the reach meets nothing and is only a miss.
 */
export const FOUL_HEIGHT = 1.02;
/**
 * A defender off the floor, this near a shooter, and still travelling towards the shooter at
 * more than `FOUL_CLOSING` metres a second has jumped into the shooter. Bodies touch at twice
 * a player's radius, 0.72 m, so this is touching or all but. One who goes straight up is
 * never at fault, however close: that is the defender's right.
 */
export const FOUL_BODY = 0.8;
export const FOUL_CLOSING = 0.5;
/** Fouls a team may give in a half for no more than the ball back. Each one after costs two free throws. */
export const FREE_FOULS = 2;
export const STOLEN_STUN = 40;
export const JUMP_CROUCH = 6;
export const JUMP_RISE = 36;
export const JUMP_LAND = 14;
/** How high the fingertips are with the feet on the floor. */
export const HAND_REACH = 2.4;
export const BLOCK_REACH = 0.85;
/** The fingertips must be this far above the middle of the ball to knock it away. */
export const BLOCK_OVER = 0.03;
/** Steps after a release in which a block can still happen. */
export const BLOCK_TICKS = 6;
/** A blocked ball flies back over the shooter, a little to one side, and up: metres a second. */
export const BLOCK_BACK = 4.8;
export const BLOCK_ASIDE = 1.6;
export const BLOCK_UP = 1.7;
/** Steps a blocked ball is free before anyone can gather it, and before the blocker can, whose arm is still on its way down. */
export const BLOCK_GRACE = 14;
export const BLOCK_OWN = 42;

// Loose balls.
export const PICKUP_REACH = 0.75;
export const CATCH_HEIGHT = 2.25;
export const CATCH_TICKS = 8;
/** The fastest the hands bring in a ball that is further off, in metres a second. */
export const SETTLE_SPEED = 10;
/** A ball caught in the air is brought down to the hip over this many steps, once the feet are down. */
export const LOWER_TICKS = 18;
/** A ball this far over a line is out without waiting for it to land. */
export const OUT_MARGIN = 1.2;
/** A restart is taken at least this far inside the lines. */
export const SPOT_INSET = 0.6;
/** The seats begin this far outside the lines. A dead ball comes back off them with this share of its speed. */
export const SEATS_OUT = 3.4;
export const SEATS_BOUNCE = 0.35;

// Stops and restarts.
export const START_TICKS = 180;
export const BASKET_HOLD = 96;
export const WHISTLE_HOLD = 60;
/**
 * A side that keeps the ball after a stop has at least this long to shoot: enough to bring it the
 * length of the court. A blocked shot can go out at the wrong end, and nobody can score from there.
 */
export const RESTART_CLOCK = 960;
/** Long enough to read the call. */
export const FOUL_HOLD = 100;

// Free throws.
/** Steps the shooter has at the line. After that the shot goes up by itself, late. */
export const FT_WAIT = 600;
/** Steps between one free throw settling and the ball being back in the shooter's hands. */
export const FT_GAP = 84;
export const FT_RETURN = 52;
/** The places along the lane, in metres from the baseline, and how far out from the middle they are. */
export const LANE_LOW = 2.2;
export const LANE_MID = 3.4;
export const LANE_HIGH = 4.6;
export const LANE_ACROSS = 2.9;
/** Where the rest wait, behind the shooter: the shooter's team wide, the defence nearer the middle. */
export const BACK_OWN = 8.7;
export const BACK_OWN_ACROSS = 4;
export const BACK_THEIRS = 9.6;
export const BACK_THEIRS_ACROSS = 1.4;
export const BREAK_TICKS = 420;
/**
 * Between plays everyone makes their own way to their mark. The time allowed is what the furthest of
 * them needs at WALK_SPEED, within limits, and never less than whoever takes the ball needs at a run.
 * The rest set off at whatever pace gets them there in time, but never slower than a stroll nor
 * faster than they can run back.
 */
export const WALK_SPEED = 5.2;
export const MIN_RESET = 100;
export const MAX_RESET = 330;
/** Steps kept back for slowing down at the end of it. */
export const WALK_SETTLE = 44;
export const WALK_STROLL = 1.35;
export const WALK_MOST = 6.2;
export const WALK_ACCEL = 16;
/** How hard they slow as they arrive, and from how near they step round each other. */
export const WALK_BRAKE = 9;
export const WALK_CLEAR = 1.5;
/** The longest a free throw waits for the last of them to be in place, in steps. */
export const LINE_WAIT = 240;
/** No two marks are nearer than this. */
export const MARK_GAP = 1.0;
/** The ball is tossed to whoever takes the restart, at this speed, to be there as they are. */
export const TOSS_SPEED = 11;
export const TOSS_LEAST = 36;
export const TOSS_MOST = 84;
/** For the last steps of a toss its catcher holds still, hands out. */
export const TOSS_STILL = 24;
/** How far off the ball the defender stands at a restart from a spot. */
export const GUARD_START = 2.6;

// Passing.
/** Steps over which the hands gather the ball in front of the chest for a pass, or more from further off, and steps of the push that follows. */
export const CHEST_TICKS = 8;
export const PUSH_TICKS = 6;
/** The ball in front of the chest, and as it leaves the hands: metres towards the one it is for, and above the floor. They are the captured pass's. */
export const CHEST_AHEAD = 0.32;
export const CHEST_HEIGHT = 1.36;
export const THROW_AHEAD = 0.56;
export const THROW_HEIGHT = 1.62;
/** Metres a second for the shortest pass, the gain for each metre it has to travel, and the most. */
export const PASS_SLOW = 9;
export const PASS_GAIN = 0.45;
export const PASS_FAST = 16;
/** A pass arrives at chest height. */
export const PASS_HEIGHT = 1.15;
/** Share of the catcher's run that the pass is thrown ahead by. The catcher comes to meet the rest. */
export const PASS_LEAD = 0.85;
/** Steps after it leaves the hand before a defender can touch it. */
export const PASS_GRACE = 6;
/** Steps before the thrower could take its own pass back. */
export const PASS_OWN = 40;
/** Steps past its due time before a pass nobody took is anyone's ball. */
export const PASS_OVERRUN = 18;
/** How near the ball has to come: to the one it is for, to another team-mate, and to a defender with hands down or up. */
export const CATCH_REACH = 0.9;
export const MATE_REACH = 0.45;
export const INTERCEPT_REACH = 0.45;
export const INTERCEPT_UP = 0.7;
/** A passing lane is open when no defender is nearer to it than this. */
export const LANE_NEED = 1;
/** A team-mate with a defender this close is covered, and with none this near is wide open. */
export const OPEN_FROM = 0.8;
export const OPEN_FULL = 3;
/** A defender right behind a player running at the basket is as good as this much further off. */
export const TRAILING = 1.6;
/** Choosing who a pass is for: the way the stick points counts for this much, and each metre of distance against. */
export const AIM_WEIGHT = 10;
export const NEAR_WEIGHT = 0.12;
/** With the stick at rest a pass of up to so many metres is as good as any. From there its worth falls to nothing over so many more, but never below the last. */
export const THROW_EASY = 6;
export const THROW_FALL = 10;
export const THROW_LEAST = 0.3;

// Team shape.
/** Team-mates without the ball keep this far from whoever has it. */
export const SPACING = 3.2;
/** How far goal-side of its own player a defender away from the ball stands. */
export const COVER_GAP = 1.2;
/** Steps for which whoever gave a pass runs to the basket once it is caught. */
export const GIVE_AND_GO = 170;
