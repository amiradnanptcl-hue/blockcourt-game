// Plain HTML over the canvas for a match: the scoreboard, the two clocks, what just happened,
// one line of teaching at a time, and the menu, pause and result screens. Text is only
// written when it changes, so the frame loop stays clean.
import { address } from "../files";
import { SIM_HZ } from "../sim/constants";
import { FREE_FOULS } from "../sim/match/tuning";
import { BallMode, MatchPhase, type MatchState, type TeamStats } from "../sim/match/state";
import { onFire } from "../sim/match/tricks";
import { Grade } from "../sim/shot";
import type { OnlinePlayer } from "../platform/atoshi";
import { Main, mainReady, Second, secondAction, secondReady, SHOTS, SteadyWord } from "./actions";
import { wordsOf } from "../goals/goals";
import { type Look, opened } from "../goals/looks";
import { starCount, starLine, WIN } from "../goals/words";
import type { Row as Goal } from "../goals/tally";
import type { CourtName } from "../levels/courts";
import type { Banner } from "../levels/matchUp";
import { STEPS } from "../levels/steps";
import { TEAMS } from "../levels/teams";
import { TEAM_IDS, type TeamId } from "../sim/match/teams";
import type { BoardName } from "../sim/season/talk";
import type { RankNews } from "../season/ranksWords";
import { amountOf } from "../season/words";
import { BALL_FILE, cardFile, courtFile, crestFile, cupFile, NAME, RIVALS_FILE, SHOOT_FILE, WEEKLY_FILE } from "./brand";
import { here } from "./pictures";
import { type Call, type Credit, itsMoment, Side } from "./calls";
import { Lesson } from "./coach";
import { type Clear, clearOf } from "./clear";
import { crestTiles } from "./crestTiles";
import { BALL_ART, showBall } from "./ballArt";
import { GoalRow, STAR, STAR_LIGHTS } from "./goalRows";
import { badge, showBadge } from "./seasonArt";
import { bars, ICONS } from "./icons";
import { CALLS, CLOCK, COUNTS, COURT_LABELS, EVERY_LETTER, LABELS, RELEASES } from "./labels";
import { lightsOf } from "./lights";
import { lit, put, restart, stop, Widths } from "./lit";
import { paintOnce } from "./rehearsal";
import { LONG_NAME } from "./teamsPage";
import { rivalPlate, waitingFor } from "./waiting";

export interface MatchHudHandlers {
  /** The page where the ball to play with is picked. */
  onBall(): void;
  /** The ball that the match has just opened is the one to play with from now on. */
  onWear(look: Look): void;
  /** A level was picked. Nothing starts yet. */
  onLevel(index: number): void;
  /** Play the computer at the level that is picked. */
  onPlay(): void;
  /** Another court to play on, by its place in the row. */
  onCourt(index: number): void;
  /** The other kind of match: one against one from a team match, and back. */
  onOther(): void;
  /** The second button went down: pass, or change player. */
  onSecond(): void;
  /** The championship. */
  onCup(): void;
  /** The Demo: the game explained to somebody who has never played it. */
  onTour(): void;
  onDrill(): void;
  onPause(): void;
  onResume(): void;
  onLeave(): void;
  onAgain(): void;
  /** Other teams for the next one. */
  onTeams(): void;
  /** Open the screen for playing another person. */
  onOnline(): void;
  onQuick(): void;
  /** To the page of the season. */
  onSeason(): void;
  /** To the table where the last match has brought them somewhere. */
  onRanks(board: BoardName): void;
  /** Another team to play online with. */
  onClub(team: TeamId): void;
  /** Make a link to send to a friend. */
  onInvite(): void;
  /** Ask someone who is online to a match. */
  onAsk(id: string): void;
  /** Stop waiting for a match. */
  onCancel(): void;
  /** The computer, rather than waiting any longer. */
  onInstead(): void;
  /** Hand the invitation's link to another app, or copy it. */
  onShare(): void;
  onLobbyBack(): void;
  /** Yes or no to someone who has asked for a match. */
  onAnswer(yes: boolean): void;
  /** The page says now that a goal of the match has come further, or is done. */
  onGoal(done: boolean): void;
  onSound(): void;
  onMusic(): void;
}

/** Everything the online screen shows. */
export interface LobbyPanel {
  /** The server knows this phone. */
  connected: boolean;
  /** The name the server gave this guest. */
  name: string;
  /** The team its person plays with. */
  club: TeamId;
  /** What is being waited for, if anything. */
  waiting: "" | "quick" | "invite" | "ask" | "join";
  /** The name of the guest who has been asked, while their answer is waited for. */
  asked: string;
  /** Who the match by a link is being held for, while they are not looking at the game: whoever sent it, or whoever opened it. */
  held: string;
  /** The link that brings a friend into the match, while one is open. */
  link: string;
  /** It has gone on for so long that the computer is offered instead. */
  late: boolean;
  /** There is no room online. This phone is let in as soon as there is. */
  full: boolean;
  /** The match server has not answered for a good while. It goes on being tried. */
  gone: boolean;
  /** This device can hand a link to another app. Otherwise it is copied. */
  canShare: boolean;
  /** One line about what last happened: why the server said no, or that the link was copied. */
  note: string;
  players: readonly OnlinePlayer[];
}

export interface MatchResults {
  won: boolean;
  score: readonly number[];
  stats: readonly TeamStats[];
  me: number;
  /** Whether there were team-mates to pass to. */
  teams: boolean;
  /** What the other side is called: "Computer", or a person's name. */
  them: string;
  /** Against another person: the buttons lead back to the online screen and the menu. */
  online: boolean;
  /** Said in place of who won, for a match that came to nothing. */
  verdict?: string;
  /** Why it came out like that, when the score does not say so. */
  why?: string;
  /** How far up a level the person is now. Not for a match against another person. */
  climb?: ClimbNews;
  /** It was one of a championship: which match, of which cup, and what it was worth. The way on leads back there. */
  cup?: CupNews;
  /** What it brought in stars. Not for a match against another person. */
  stars?: StarNews;
  /** And in points for the season. */
  season?: SeasonNews;
}

/** A star for winning, and one for each of the two goals. */
export interface StarNews {
  goals: readonly Readonly<Goal>[];
  /** How many there were before the match, and how many there are now. */
  before: number;
  after: number;
}

export interface CupNews {
  /** The cup itself. */
  picture: string;
  name: string;
  note: string;
}

/** What a match has brought for the season. */
export interface SeasonNews {
  division: number;
  points: number;
  /** How far the bar to the next look stood before the match, and how far it stands now, from 0 to 1. */
  bar: readonly [number, number];
  note: string;
}

/** The steps of a level after a match on it. */
export interface ClimbNews {
  /** Which level, by its place on the menu, and its name. */
  level: number;
  name: string;
  /** How many of its steps have been won, and whether the last of those was won just now. */
  up: number;
  fresh: boolean;
  /** One sentence about what comes of it. */
  note: string;
}

/** A level as the menu shows it. */
export interface LevelName {
  name: string;
  /** In full, for a screen reader: that it is the computer, and how good. */
  label: string;
}

/** The kinds of match on offer, and which of them this page plays. */
export interface MatchKinds {
  names: readonly string[];
  at: number;
}

/** The courts on offer, and which of them this page shows. */
export interface CourtChoice {
  names: readonly CourtName[];
  at: number;
}

/** Between the word for a release and the edge of the screen, with its dark edge and a pop in size allowed for. */
const GRADE_ROOM = 14;
/** How far down in the picture of the name its letters reach: under them there is only their light. And how low the window under it may be, as a share of the page. */
const LETTERS = 0.92;
const WINDOW = 0.1;
/** A word of a big basket with more letters than this is set smaller. */
const LONG_WORD = 7;
/** How long an answer to something that did not work stays up. */
const ASIDE_MS = 1900;
/** How long a goal that has come further is up, and how much of that is enough to have seen it. */
const GOAL_MS = 2300;
const GOAL_SEEN_MS = 1200;
/** Long enough that a thumb still on the screen at the buzzer does not skip the results. */
const RESULTS_GUARD_MS = 700;
/** And for one that was about to press the strip as it turned over. */
const TURN_GUARD_MS = 450;

/** A switch says whether it is on: in words where there is room for them, and by its picture in the row of keys at the foot of the home screen. */
const SWITCHES = `
        <button type="button" data-switch="sound">${ICONS.sound}<span></span></button>
        <button type="button" data-switch="music">${ICONS.music}<span></span></button>`;

/** The small pictures a thumb button can carry over its word. */
const glyphs = (...names: (keyof typeof ICONS)[]): string => names.map((name) => `<span class="glyph" data-for="${name}">${ICONS[name]}</span>`).join("");

/** The steps of a level: see `steps`. */
const PIPS = `<i class="pips" aria-hidden="true">${"<i></i>".repeat(STEPS)}</i>`;

/** A team's crest, for whichever team that turns out to be: see `MatchHud.dress`. */
const crest = (id: string): string => `<img class="crest" data-id="${id}" alt="" width="320" height="320" draggable="false" />`;

/** One of the three stars at the end of a match, and what it is for. */
const MERIT = `<div class="merit">${STAR}<b></b></div>`;

const HTML = `
  ${STAR_LIGHTS}
  <div class="hud mhud">
    <div class="board">
      <div class="side is-mine" data-id="plateMe"><span>You</span>${crest("crestMe")}<b data-id="scoreMe">0</b></div>
      <div class="clock"><b data-id="clock"></b><small data-id="half"></small></div>
      <div class="side is-theirs" data-id="plateThem"><span data-id="nameThem">Computer</span>${crest("crestThem")}<b data-id="scoreThem">0</b></div>
      <small class="fouls is-mine" data-id="foulsMe"></small>
      <small class="fouls is-theirs" data-id="foulsThem"></small>
      <div class="shot" data-id="shot"></div>
    </div>
    <div class="calls"><div class="call" data-id="call"><p><i data-id="callPoints"></i><b class="lit" data-id="callWord"><em></em></b></p><span data-id="callNote"></span></div></div>
    <div class="shout" data-id="shout"><i class="band"></i><b class="lit" data-id="shoutWord"><em></em></b><i class="worth" data-id="shoutPoints"></i><span data-id="shoutNote"></span></div>
    <div class="edges" data-id="edges"></div>
    <div class="grade" data-id="grade"><b class="lit" data-id="gradeWord"><em></em></b></div>
    <div class="hint mhint" data-id="hint"></div>
    <div class="aims" data-id="aims" hidden><b class="lit" data-text="${LABELS.goals}"><em>${LABELS.goals}</em></b></div>
    <div class="aim-note" data-id="aimNote"></div>
  </div>
  <button class="pause" data-ui data-id="pause" type="button" aria-label="Pause"><span></span></button>
  <div class="main" data-id="main" hidden><i class="halo"></i><img class="skin" src="${SHOOT_FILE}" alt="" width="288" height="288" draggable="false" />${glyphs("steal", "block", "jump")}<b class="lit" data-id="mainWord"><em></em></b></div>
  <div class="second" data-ui data-id="second" role="button" hidden>${glyphs("pass", "switch", "lob")}<b class="lit" data-id="secondWord"><em></em></b></div>
  <div class="scorer" data-id="scorer"><i>${crest("scorerCrest")}</i><p><b class="lit" data-id="scorerWord"><em></em></b><span data-id="scorerNote"></span></p></div>
  <div class="notice" data-id="notice" hidden></div>
  <div class="meet" data-id="meet" hidden>
    <div class="sides">
      <div class="side is-mine">${crest("meetCrestMe")}<span>${LABELS.you}</span><strong data-id="meetMe"></strong></div>
      <div class="side is-theirs">${crest("meetCrestThem")}<span data-id="meetWho"></span><strong data-id="meetThem"></strong></div>
      <b class="lit" data-text="${LABELS.versus}" aria-hidden="true"><em>${LABELS.versus}</em></b>
    </div>
    <b class="lit" data-id="meetIn"><em></em></b>
  </div>
  <div class="replay" data-id="replay" hidden>
    <div class="replay-tag">${ICONS.replay}<b>${LABELS.replay}</b></div>
    <span>${LABELS.skip}</span>
  </div>
  <div class="wipe" data-id="wipe" aria-hidden="true" hidden><div data-id="band"></div><img data-id="wipeBall" src="${BALL_FILE}" alt="" width="480" height="480" draggable="false" /><b class="lit sign" data-id="sign"><em></em></b></div>
  <div class="ask" data-ui data-id="ask" hidden>
    <span><b data-id="askFrom"></b> wants to play</span>
    <div>
      <button class="action" type="button" data-id="askYes">${LABELS.accept}</button>
      <button class="action is-second" type="button" data-id="askNo">${LABELS.decline}</button>
    </div>
  </div>
  <div class="screen menu" data-ui data-id="menu">
    <button class="my-ball" type="button" data-id="ball">${BALL_ART}<b>${LABELS.ball}</b><span class="is-won">${STAR}<em data-id="ballStars"></em></span><i class="ribbon" data-id="ballNew"></i></button>
    <div class="marquee">${NAME}</div>
    <div class="courts" data-id="courts" role="group" aria-label="Court"></div>
    <div class="deck">
      <div class="modes" data-id="kinds" role="group" aria-label="Kind of match"></div>
      <div class="levels" data-id="levels" role="group" aria-label="How good the computer is"></div>
      <div class="plays">
        <button class="action is-play is-first" type="button" data-id="play"><span><b>${LABELS.play}</b><small data-id="next"></small></span><img src="${BALL_FILE}" alt="" width="480" height="480" draggable="false" /></button>
        <button class="action is-play is-season" type="button" data-id="season"><span><b>${LABELS.season}</b><small data-id="seasonNote"></small></span><i class="ribbon" data-id="seasonNew"></i>${badge(0, "seasonBadge")}</button>
        <button class="action is-play is-cup" type="button" data-id="cup"><span><b>${LABELS.championship}</b><small data-id="cupNext"></small></span><img data-id="cupHome" src="${cupFile(2)}" alt="" width="374" height="520" draggable="false" /></button>
        <button class="action is-play is-online" type="button" data-id="online" hidden><span><b>${LABELS.online}</b><small data-id="onlineNote"></small></span><img src="${RIVALS_FILE}" alt="" width="249" height="264" draggable="false" /></button>
      </div>
      <div class="dock">
        <button class="is-demo" type="button" data-id="tour">${ICONS.tour}<span>${LABELS.tour}</span><i class="ribbon" data-id="fresh" hidden>${LABELS.startHere}</i></button>
        <button type="button" data-id="drill" aria-label="${LABELS.drill}">${ICONS.drill}<span>${LABELS.practice}</span></button>${SWITCHES}
        <button type="button" data-id="toCredits">${ICONS.credits}<span>${LABELS.credits}</span></button>
      </div>
    </div>
  </div>
  <div class="screen credits" data-ui data-id="credits" hidden>
    <div class="deck">
      <span class="title">${LABELS.credits}</span>
      <pre data-id="creditsText"></pre>
      <button class="action is-second" type="button" data-id="creditsBack">${LABELS.back}</button>
    </div>
  </div>
  <div class="screen lobby" data-ui data-id="lobby" hidden>
    <div class="deck">
      <span class="title">${LABELS.online}</span>
      <div data-id="versus">
        <div class="sides">
          <div class="side is-mine" data-id="lobbyMine">${crest("lobbyCrest")}<span data-id="lobbyMe"></span><strong data-id="myTeamName"></strong><i>${LABELS.you}</i></div>
          <div class="side is-theirs is-unknown" data-id="rival"><div class="crest" aria-hidden="true"><em>?</em><div class="spin" data-id="spin"></div></div><span data-id="rivalWho"></span><strong data-id="rivalHow"></strong></div>
          <b class="lit" data-text="${LABELS.versus}" aria-hidden="true"><em>${LABELS.versus}</em></b>
        </div>
        <div class="crests is-row" data-id="myCrests" role="group" aria-label="${LABELS.team}"></div>
      </div>
      <span class="lobby-note" data-id="lobbyNote"></span>
      <div class="lobby-idle" data-id="lobbyIdle">
        <button class="action" type="button" data-id="quick">${LABELS.quick}</button>
        <button class="action is-second is-told" type="button" data-id="invite">${ICONS.invite}<b>${LABELS.invite}</b><span>${LABELS.inviteHow}</span></button>
        <span class="who-title">${LABELS.now}</span>
        <div class="who" data-id="who"></div>
      </div>
      <div class="lobby-wait" data-id="lobbyWait" hidden>
        <span class="wait" data-id="waitText"></span>
        <span class="link" data-id="waitLink" hidden></span>
        <button class="action" type="button" data-id="share" hidden></button>
        <button class="action" type="button" data-id="instead" hidden>${LABELS.play}</button>
        <button class="action is-second" type="button" data-id="cancel">${LABELS.cancel}</button>
      </div>
      <button class="quiet" type="button" data-id="lobbyBack">${LABELS.toMenu}</button>
    </div>
  </div>
  <div class="screen paused" data-ui data-id="paused" hidden>
    <div class="deck">
      <span class="title" data-id="pausedTitle">${LABELS.paused}</span>
      <div class="aims" data-id="pausedAims" hidden></div>
      <button class="action" type="button" data-id="resume">${LABELS.carryOn}</button>
      <button class="action is-second" type="button" data-id="leave">${LABELS.leave}</button>
      <div class="dock">${SWITCHES}
      </div>
    </div>
  </div>
  <div class="screen results mresults" data-ui data-id="results" hidden>
    <div class="deck">
      <div class="verdict"><b class="lit" data-id="verdict"><em></em></b></div>
      <p class="why" data-id="why" hidden></p>
      <div class="final">
        <div class="side is-mine" data-id="finalMe"><span>You</span><strong data-id="clubMe"></strong>${crest("finalCrestMe")}<b data-id="totalMe"></b></div>
        <div class="side is-theirs" data-id="finalThem"><span data-id="headThem">Computer</span><strong data-id="clubThem"></strong>${crest("finalCrestThem")}<b data-id="totalThem"></b></div>
      </div>
      <div class="climb" data-id="climb" hidden><img data-id="climbCup" alt="" width="374" height="520" draggable="false" /><b data-id="climbName"></b>${PIPS}<span data-id="climbNote"></span></div>
      <div class="earned" data-id="earned" hidden>${MERIT.repeat(3)}<p data-id="earnedNote"></p><button class="won-ball" type="button" data-id="wonBall" hidden>${BALL_ART}<span data-id="wonLine"></span><b data-id="wonDo"></b></button></div>
      <div class="gain" data-id="gain" hidden>
        <button class="gained" type="button" data-id="gained">${badge(0, "gainedBadge")}<b data-id="gainedPoints"></b><span data-id="gainedNote"></span><i class="far" data-id="gainedBar"><i></i></i></button>
        <button class="placed" type="button" data-id="placed" hidden><img data-id="placedCup" alt="" width="374" height="520" draggable="false" /><b data-id="placedWorld"></b><span>${LABELS.world}</span><b data-id="placedHome"></b><span data-id="placedCountry"></span><em>${ICONS.jump}<i data-id="placedUp"></i></em></button>
      </div>
      <table class="stats"><tbody data-id="rows"></tbody></table>
      <button class="action" type="button" data-id="again">${LABELS.again}</button>
      <div class="ways">
        <button class="quiet" type="button" data-id="teams">${LABELS.changeTeams}</button>
        <button class="quiet" type="button" data-id="change">${LABELS.menu}</button>
      </div>
    </div>
  </div>`;

/** What is counted, how it is said, and which way is better: 1 for more, -1 for fewer. */
type Row = readonly [label: string, value: (t: TeamStats) => number, better: 1 | -1, of?: (t: TeamStats) => number];
const ROWS: readonly Row[] = [
  [COUNTS.made, (t) => t.makes, 1, (t) => t.shots],
  [COUNTS.perfects, (t) => t.perfects, 1],
  [COUNTS.freeThrows, (t) => t.freeThrowsMade, 1, (t) => t.freeThrows],
  [COUNTS.steals, (t) => t.steals, 1],
  [COUNTS.blocks, (t) => t.blocks, 1],
  [COUNTS.rebounds, (t) => t.rebounds, 1],
  [COUNTS.fouls, (t) => t.fouls, -1],
];
const PASSES: Row = [COUNTS.passes, (t) => t.passes, 1];

/** What the main button says, by what it would do. */
const MAIN_LABELS: Record<Main, string> = {
  [Main.None]: "",
  [Main.Shoot]: LABELS.shoot,
  [Main.Steal]: LABELS.steal,
  [Main.Block]: LABELS.block,
  [Main.Jump]: LABELS.jump,
  [Main.Layup]: LABELS.layup,
  [Main.Dunk]: LABELS.dunk,
  [Main.Long]: LABELS.long,
  [Main.Far]: LABELS.far,
};
/** The same, for the page: which picture goes with it, and how it is lit. */
const MAIN_ACTS: Record<Main, string> = {
  [Main.None]: "",
  [Main.Shoot]: "shoot",
  [Main.Steal]: "steal",
  [Main.Block]: "block",
  [Main.Jump]: "jump",
  [Main.Layup]: "layup",
  [Main.Dunk]: "dunk",
  [Main.Long]: "long",
  [Main.Far]: "far",
};
/** What the second button says, and the same for the page. */
const SECOND_LABELS: Record<Second, string> = { [Second.None]: "", [Second.Pass]: LABELS.pass, [Second.Switch]: LABELS.switch, [Second.Lob]: LABELS.lob };
const SECOND_ACTS: Record<Second, string> = { [Second.None]: "", [Second.Pass]: "pass", [Second.Switch]: "switch", [Second.Lob]: "lob" };
/** How a release is lit, by its grade. */
const GRADE_KINDS: Record<Grade, string> = {
  [Grade.None]: "",
  [Grade.Perfect]: "perfect",
  [Grade.Good]: "good",
  [Grade.Early]: "early",
  [Grade.Late]: "late",
  [Grade.Far]: "far",
};
const SIDES: Record<Side, string> = { [Side.Mine]: "mine", [Side.Theirs]: "theirs", [Side.Both]: "both" };
/** What an arrow at the edge of the picture can say: see `Edges`. */
const EDGE_STATES = ["", "open", "shut", "me"] as const;

/** Writes on the main button what it would do. It is dimmed while a press would do nothing. */
function mainSays(el: HTMLElement, word: HTMLElement, action: Main, ready: boolean): void {
  el.hidden = action === Main.None;
  el.classList.toggle("is-off", !ready);
  // With the ball the button is the ball.
  el.dataset["ball"] = SHOTS.includes(action) ? "1" : "0";
  el.dataset["act"] = MAIN_ACTS[action];
  if (action !== Main.None) lit(word, MAIN_LABELS[action]);
}

/** The same for the second one. */
function secondSays(el: HTMLElement, word: HTMLElement, action: Second, ready: boolean): void {
  el.hidden = action === Second.None;
  el.classList.toggle("is-off", !ready);
  el.dataset["act"] = SECOND_ACTS[action];
  if (action !== Second.None) lit(word, SECOND_LABELS[action]);
}

const LESSONS: Record<Lesson, readonly [touch: string, keys: string]> = {
  [Lesson.Move]: ["Drag on the left to move", "Move with W, A, S and D"],
  [Lesson.Shoot]: ["Hold Shoot. Let go at the top of the jump", "Hold Space. Let go at the top of the jump"],
  [Lesson.Closer]: ["Get closer to the basket, then shoot", "Get closer to the basket, then shoot"],
  [Lesson.Pass]: ["Covered? Tap Pass. Drag on the left to choose who gets it", "Covered? Press Shift to pass. Steer to choose who gets it"],
  [Lesson.Cross]: ["Swipe on the right to step past them", "Press Q or E to step past them"],
  [Lesson.Guard]: ["No ball? Hold the big button to put your hands up", "No ball? Hold Space to put your hands up"],
  [Lesson.Switch]: ["Tap Switch to take the defender nearest the ball", "Press Shift to take the defender nearest the ball"],
  [Lesson.Steal]: ["Up close, tap Steal as their dribble hits the floor", "Up close, tap Space as their dribble hits the floor to steal"],
  [Lesson.Jump]: ["Hold the big button, then let go as they shoot to jump", "Hold Space, then let go as they shoot to jump"],
  [Lesson.Line]: ["Free throw. Hold Shoot, let go at the top of the jump", "Free throw. Hold Space, let go at the top of the jump"],
  [Lesson.ReachFoul]: [
    "A hand on the ball up high is a foul. Tap Steal as it hits the floor",
    "A hand on the ball up high is a foul. Tap Space as it hits the floor",
  ],
  [Lesson.JumpFoul]: ["Jumping into a shooter is a foul. Stop, then jump", "Jumping into a shooter is a foul. Stop, then jump"],
  // The moves that open one after another, at a moment for each.
  [Lesson.StepBack]: ["New: flick down on the right to hop back, then shoot", "New: press C to hop back, then shoot"],
  [Lesson.Lob]: ["Pass is gold: tap it, then tap again as the ball gets there", "Pass is gold: press Shift, then Space as the ball gets there"],
  [Lesson.Spin]: ["New: flick up on the right to spin past them", "New: press V to spin past them"],
  [Lesson.Round]: ["New: hold Dunk and slide sideways to turn in the air", "New: hold Space and press Q or E to turn in the air"],
  [Lesson.Euro]: ["New: hold Lay-up and slide sideways to go round them", "New: hold Space and press Q or E to go round them"],
  [Lesson.Fade]: ["New: pull the stick back as you shoot to fade away", "New: hold S as you shoot to fade away"],
};

export class MatchHud {
  /** The page everything over the picture is on. */
  readonly root = document.createElement("div");
  private readonly els = new Map<string, HTMLElement>();
  private readonly levelButtons: HTMLButtonElement[] = [];
  /** The eight teams on the page for playing online. */
  private readonly myTeams: ReadonlyMap<TeamId, HTMLButtonElement>;
  private readonly word = new SteadyWord();
  /** The goals of the match: over the picture as it begins, on the page while it waits, and the one that is said of in play. */
  private readonly goalRows: readonly (readonly [GoalRow, GoalRow])[];
  private readonly goalNote = new GoalRow();
  /** Those that have come further and have still to be told of, the one that is up, and since when. */
  private readonly goalsDue: Readonly<Goal>[] = [];
  private goalUp: Readonly<Goal> | null = null;
  private goalSince = 0;
  /** Played with thumbs, and not with keys. */
  readonly touch: boolean;
  private scoreMe = -1;
  private scoreThem = -1;
  private seconds = -1;
  private half = -1;
  private shot = -2;
  private offence = -1;
  private foulsMe = -1;
  private foulsThem = -1;
  /** What the second button says, doubled, plus one while a tap would count. */
  private second = -1;
  /** What the main button says, doubled, plus one while a press would count. */
  private main = -1;
  /** Whose plate burns: one for the person's own, and two for the other. */
  private hot = 0;
  private lesson: Lesson | null = null;
  /** Something said in place of the lessons, and until when. */
  private aside = "";
  private asideUntil = 0;
  private guard = 0;
  private gradeX = -1;
  private gradeY = -1;
  private gradeUntil = 0;
  /** Until when the last basket has the picture to itself, and what waits for that. */
  private momentUntil = 0;
  private callTimer = 0;
  /** The room the word for a release needs, in CSS pixels, from the edge of the screen to its near side. */
  gradeWide = 0;
  /** The ball that the last match has opened. */
  private wonBall: Look | null = null;
  /** The table that the strip on the page after a match speaks of. */
  private board: BoardName = "week";
  private readonly widths = new Widths();
  private them = "Computer";
  private noticeText: string | null = null;
  private meetIn: number | null = null;
  private isOpening = false;
  private isStarring = false;
  private isReplaying = false;
  private cover = 0;

  constructor(
    private readonly host: HTMLElement,
    levels: readonly LevelName[],
    private me: number,
    kinds: MatchKinds,
    courts: CourtChoice,
    private readonly h: MatchHudHandlers,
  ) {
    this.root.className = "ui";
    this.root.innerHTML = HTML;
    for (const el of this.root.querySelectorAll<HTMLElement>("[data-id]")) this.els.set(el.dataset["id"] ?? "", el);
    host.append(this.root);
    this.touch = window.matchMedia?.("(pointer: coarse)").matches ?? true;
    this.goalRows = ["aims", "pausedAims"].map((id) => {
      const pair = [new GoalRow(), new GoalRow()] as const;
      this.el(id).append(...pair.map((row) => row.el));
      return pair;
    });
    this.el("aimNote").append(this.goalNote.el);

    levels.forEach(({ name, label }, index) => {
      const button = choice(name, bars(index + 1), PIPS);
      button.dataset["name"] = label;
      button.addEventListener("click", () => h.onLevel(index));
      this.el("levels").append(button);
      this.levelButtons.push(button);
    });
    kinds.names.forEach((name, index) => {
      const button = choice(name, `<span class="art"><img src="${cardFile(index === 0 ? "five" : "one")}" alt="" width="600" height="439" draggable="false" /></span>`);
      button.setAttribute("aria-pressed", String(index === kinds.at));
      button.addEventListener("click", () => {
        if (index !== kinds.at) h.onOther();
      });
      this.el("kinds").append(button);
    });
    courts.names.forEach((name, index) => {
      const button = choice(COURT_LABELS[name], `<span class="post"><img src="${courtFile(name)}" alt="" width="336" height="144" draggable="false" /></span>`);
      button.setAttribute("aria-pressed", String(index === courts.at));
      button.addEventListener("click", () => {
        if (index !== courts.at) h.onCourt(index);
      });
      this.el("courts").append(button);
    });
    this.el("play").addEventListener("click", h.onPlay);
    // It acts as the thumb lands, not as it lifts, and never takes the keyboard's focus.
    const second = this.el("second");
    second.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      h.onSecond();
      restart(second, "is-hit");
    });
    second.addEventListener("contextmenu", (e) => e.preventDefault());
    this.el("ball").addEventListener("click", h.onBall);
    this.el("season").addEventListener("click", h.onSeason);
    this.el("gained").addEventListener("click", () => {
      if (performance.now() >= this.guard) h.onSeason();
    });
    this.el("placed").addEventListener("click", () => {
      if (performance.now() >= this.guard) h.onRanks(this.board);
    });
    this.el("wonBall").addEventListener("click", () => {
      if (performance.now() < this.guard || !this.wonBall) return;
      h.onWear(this.wonBall);
      this.putOn(true);
    });
    this.el("cup").addEventListener("click", h.onCup);
    this.el("tour").addEventListener("click", h.onTour);
    this.el("drill").addEventListener("click", h.onDrill);
    this.el("pause").addEventListener("click", h.onPause);
    this.el("resume").addEventListener("click", h.onResume);
    this.el("leave").addEventListener("click", h.onLeave);
    this.el("change").addEventListener("click", () => {
      if (performance.now() >= this.guard) h.onLeave();
    });
    this.el("again").addEventListener("click", () => {
      if (performance.now() >= this.guard) h.onAgain();
    });
    this.el("teams").addEventListener("click", () => {
      if (performance.now() >= this.guard) h.onTeams();
    });
    this.el("online").addEventListener("click", h.onOnline);
    this.el("quick").addEventListener("click", h.onQuick);
    this.myTeams = crestTiles(this.el("myCrests"), h.onClub);
    // Every crest one under the other and the first once more, so that they can go round for ever.
    for (const team of [...TEAM_IDS, TEAM_IDS[0]]) {
      const img = document.createElement("img");
      img.alt = "";
      img.src = crestFile(team);
      img.draggable = false;
      this.el("spin").append(img);
    }
    this.el("invite").addEventListener("click", h.onInvite);
    this.el("cancel").addEventListener("click", h.onCancel);
    this.el("instead").addEventListener("click", h.onInstead);
    this.el("share").addEventListener("click", h.onShare);
    this.el("lobbyBack").addEventListener("click", h.onLobbyBack);
    this.el("askYes").addEventListener("click", () => h.onAnswer(true));
    this.el("askNo").addEventListener("click", () => h.onAnswer(false));
    for (const el of this.root.querySelectorAll<HTMLElement>("[data-switch]")) {
      el.addEventListener("click", el.dataset["switch"] === "sound" ? h.onSound : h.onMusic);
    }
    this.el("toCredits").addEventListener("click", () => this.credits());
    this.el("creditsBack").addEventListener("click", () => (this.el("credits").hidden = true));
  }

  /** Whether sound and music are on, wherever there is a switch for them. */
  switches(sound: boolean, music: boolean): void {
    for (const el of this.root.querySelectorAll<HTMLElement>("[data-switch]")) {
      const isSound = el.dataset["switch"] === "sound";
      const on = isSound ? sound : music;
      const whole = isSound ? (on ? LABELS.soundOn : LABELS.soundOff) : on ? LABELS.musicOn : LABELS.musicOff;
      const words = el.lastElementChild;
      if (words) words.textContent = !this.el("menu").contains(el) ? whole : isSound ? LABELS.sound : LABELS.music;
      el.setAttribute("aria-label", whole);
      el.classList.toggle("is-off", !on);
    }
  }

  /** Who made what the game is built from. The list ships with the game and is fetched the first time it is asked for. */
  private credits(): void {
    this.el("credits").hidden = false;
    const text = this.el("creditsText");
    if (text.textContent !== "") return;
    text.textContent = "Loading";
    const failed = (): void => {
      text.textContent = "";
      this.el("credits").hidden = true;
      this.notice("The credits could not be loaded. Check the connection and try again.");
      window.setTimeout(() => this.notice(null), 2600);
    };
    fetch(address("credits.txt")).then(
      async (r) => (r.ok ? (text.textContent = await r.text()) : failed()),
      failed,
    );
  }

  /** Where the arrows for players off the edge of the picture go. */
  get edgeHost(): HTMLElement {
    return this.el("edges");
  }

  private el(id: string): HTMLElement {
    const e = this.els.get(id);
    if (!e) throw new Error(`No element ${id}`);
    return e;
  }

  /** Shows one screen, or none during play. The Demo, the choice of teams, the championship and the season keep pages of their own (tourHud.ts, teamsPage.ts, cupPages.ts, seasonPage.ts). */
  screen(name: "menu" | "paused" | "results" | "lobby" | "lessons" | "ready" | "teams" | "ball" | "cup" | "crown" | "season" | "week" | "ranks" | null): void {
    for (const id of ["menu", "paused", "results", "lobby"]) this.el(id).hidden = id !== name;
    this.el("credits").hidden = true;
    this.root.classList.toggle("is-menu", name === "menu");
    this.root.classList.toggle("is-playing", name === null);
    this.root.classList.toggle("is-paused", name === "paused");
    if (name === "results") this.guard = performance.now() + RESULTS_GUARD_MS;
    // The next time the home screen comes, its name just lands: only the first time it comes together out of its explosion.
    if (name !== "menu") {
      const word = this.el("wordmark");
      stop(word, "is-in");
      word.classList.remove("is-topped", "is-whole");
    }
  }

  /**
   * Writes what the page on show leaves of the picture. It reads the page's layout, so it is for when
   * a page comes or goes or the window changes, and not for every frame.
   */
  clear(out: Clear): void {
    const { host, root } = this;
    const page = root.querySelector<HTMLElement>(".screen:not([hidden])");
    const deck = page?.querySelector<HTMLElement>(".deck") ?? null;
    const head = page?.querySelector<HTMLElement>(".marquee") ?? root.querySelector<HTMLElement>(".board");
    let under = head ? head.offsetTop + head.offsetHeight : 0;
    let foot = deck?.offsetTop ?? 0;
    let least: number | undefined;
    const courts = page?.querySelector<HTMLElement>(".courts");
    if (courts) {
      // Under the letters of the name the picture begins, and it goes on between the courts there are to choose from.
      const word = this.name;
      under = word.offsetTop + word.offsetHeight * LETTERS;
      foot = courts.offsetTop + courts.offsetHeight;
      least = WINDOW;
    }
    clearOf(host.clientWidth, host.clientHeight, under, deck ? { left: deck.offsetLeft, top: foot } : null, out, page?.dataset["between"] !== undefined, least);
  }

  /** The name of the game on the home screen. */
  get name(): HTMLElement {
    return this.el("wordmark");
  }

  /** A basket in the match behind the home screen: the ball on the name gives a hop, and light runs over its letters. */
  basket(): void {
    const name = this.el("wordmark");
    // Not while it is still coming, nor in the middle of its answer to the one before.
    if (name.getAnimations({ subtree: true }).length === 0) restart(name, "is-in");
  }

  /** While the picture is on its way to the match there is nothing to press yet. */
  opening(on: boolean): void {
    if (on === this.isOpening) return;
    this.isOpening = on;
    this.root.classList.toggle("is-opening", on);
  }

  /** While whoever has just scored is shown close by there is nothing to press, and under them stands what they have made so far. */
  starring(on: boolean, credit: Readonly<Credit>): void {
    if (on === this.isStarring) return;
    this.isStarring = on;
    if (on) {
      this.hush();
      lit(this.el("scorerWord"), `${credit.points} ${COUNTS.points}`);
      put(this.el("scorerNote"), credit.note || (credit.baskets === 1 ? "First basket" : `${credit.baskets} baskets so far`));
    }
    this.root.classList.toggle("is-star", on);
  }

  /** While a replay is shown there is only its name, and how to be rid of it. What was called before it is not called again after it. */
  replaying(on: boolean): void {
    this.isReplaying = on;
    this.el("replay").hidden = !on;
    this.root.classList.toggle("is-replay", on);
    if (on) this.hush();
  }

  /** What was just called, and how the last release was, are gone at once: the picture is about to be another one. */
  hush(): void {
    stop(this.el("call"), "is-on");
    stop(this.el("shout"), "is-on");
    stop(this.el("grade"), "is-on");
    this.gradeUntil = this.momentUntil = 0;
    window.clearTimeout(this.callTimer);
    // A goal nobody has had the time to read is told of again afterwards.
    if (this.goalUp && performance.now() - this.goalSince < GOAL_SEEN_MS) this.goalsDue.unshift(this.goalUp);
    this.lowerGoal();
  }

  /** The goals of the match that begins, or null for one that has none. They are up as it begins, at half time, and while it waits. */
  goals(rows: readonly Readonly<Goal>[] | null): void {
    this.goalsDue.length = 0;
    this.lowerGoal();
    for (const id of ["aims", "pausedAims"]) this.el(id).hidden = !rows;
    if (rows) this.writeGoals(rows);
  }

  private writeGoals(rows: readonly Readonly<Goal>[]): void {
    for (const pair of this.goalRows) pair.forEach((line, k) => rows[k] && line.show(rows[k]));
  }

  /** Those of `rows` that `moved` names, 1 for the first and 2 for the second, have come further. It is said as soon as nothing else has the picture. */
  goalsMoved(rows: readonly Readonly<Goal>[], moved: number): void {
    this.writeGoals(rows);
    rows.forEach((row, k) => {
      if (((moved >> k) & 1) === 1 && !this.goalsDue.includes(row)) this.goalsDue.push(row);
    });
  }

  private lowerGoal(): void {
    if (!this.goalUp) return;
    this.goalUp = null;
    stop(this.el("aimNote"), "is-on");
    this.root.classList.remove("is-noted");
  }

  /** Puts up what there is to say of a goal when its turn has come, and takes it down again. */
  private tellGoals(): void {
    if (!this.goalUp && this.goalsDue.length === 0) return;
    const now = performance.now();
    if (this.goalUp && now - this.goalSince >= GOAL_MS) this.lowerGoal();
    if (this.goalUp || this.isOpening || this.isStarring || this.isReplaying || now < this.momentUntil) return;
    const next = this.goalsDue.shift();
    if (!next) return;
    this.goalUp = next;
    this.goalSince = now;
    this.goalNote.show(next);
    this.root.classList.add("is-noted");
    restart(this.el("aimNote"), "is-on");
    this.h.onGoal(next.done);
  }

  /**
   * The band that covers a change of picture, and the ball that rolls across with it. At 0 there is
   * none, at 1 it covers everything, and by 2 it has gone off the other side. It slows as it closes and
   * is quick to leave.
   */
  wipe(cover: number): void {
    if (cover === this.cover) return;
    if (cover <= 0 !== this.cover <= 0) this.el("wipe").hidden = cover <= 0;
    this.cover = cover;
    const x = cover < 1 ? -((1 - cover) ** 3) : (cover - 1) ** 3;
    this.el("band").style.transform = `translate3d(${(x * 100).toFixed(2)}%, 0, 0)`;
    // It is ahead of the band both ways, and it turns as far as it rolls.
    this.el("wipeBall").style.transform = `translate3d(${(x * 190).toFixed(2)}%, 0, 0) rotate(${(x * 218).toFixed(1)}deg)`;
    this.el("sign").style.transform = `translate3d(${(x * 460).toFixed(1)}px, 0, 0) skewX(var(--lean))`;
  }

  /** What is written on that band, or nothing. */
  sign(text: string): void {
    lit(this.el("sign"), text);
  }

  /** A ribbon on the Demo for somebody who has never been here. */
  fresh(on: boolean): void {
    this.el("fresh").hidden = !on;
  }

  /** Where something on the page is, as shares of its width and height. False while it is not to be seen. */
  at(id: "main" | "second" | "plateMe" | "plateThem" | "clock" | "shot" | "foulsMe", across: number, down: number, out: { x: number; y: number }): boolean {
    const box = this.el(id).getBoundingClientRect();
    if (box.width === 0) return false;
    const host = this.host.getBoundingClientRect();
    out.x = box.left - host.left + box.width * across;
    out.y = box.top - host.top + box.height * down;
    return true;
  }

  /** The second button has been pressed, by whoever is showing how. */
  tapped(): void {
    restart(this.el("second"), "is-hit");
  }

  /** The menu's level buttons: which one is picked, how many of its steps have been won, and what a match would bring. */
  levels(picked: number, ups: readonly number[], next: string): void {
    this.levelButtons.forEach((button, index) => {
      const up = ups[index] ?? 0;
      button.setAttribute("aria-pressed", String(index === picked));
      button.setAttribute("aria-label", `${button.dataset["name"] ?? ""}. ${up} of ${STEPS} steps won`);
      steps(button, up, false);
    });
    this.el("next").textContent = next;
  }

  /** The way to the championship: what is next in it, and the cup it is for. */
  cup(line: string, rank: number): void {
    this.el("cupNext").textContent = line;
    this.picture("cupHome", cupFile(rank));
  }

  /** The team the person plays for, and so which score is theirs. Everything is written again. */
  setMe(team: number): void {
    this.me = team;
    this.scoreMe = this.scoreThem = this.foulsMe = this.foulsThem = this.offence = this.second = this.main = -1;
  }

  /** Whose match it is: the colours, the crests and the names of the two teams, wherever the page shows them. */
  dress(mine: Banner, theirs: Banner): void {
    for (const [name, value] of lightsOf(mine, theirs)) this.root.style.setProperty(name, value);
    for (const id of ["crestMe", "finalCrestMe", "scorerCrest", "meetCrestMe"]) this.picture(id, crestFile(mine.club));
    for (const id of ["crestThem", "finalCrestThem", "meetCrestThem"]) this.picture(id, crestFile(theirs.club));
    for (const id of ["clubMe", "meetMe"]) this.el(id).textContent = mine.name;
    for (const id of ["clubThem", "meetThem"]) this.el(id).textContent = theirs.name;
  }

  private picture(id: string, file: string): void {
    const img = this.el(id) as HTMLImageElement;
    if (img.getAttribute("src") !== file) img.src = file;
  }

  /** What the other side is called, on the board. */
  names(them: string): void {
    if (them === this.them) return;
    this.them = them;
    this.el("nameThem").textContent = them;
    this.el("meetWho").textContent = them;
  }

  /** The button on the menu that leads to playing another person, and a word beside it. */
  onlineButton(show: boolean, note: string): void {
    this.el("online").hidden = !show;
    this.el("onlineNote").textContent = note;
  }

  /** Resolves when the menu's pictures and the letters are here, or are known not to be coming, and the page knows its lines. */
  async ready(): Promise<void> {
    const letters = ['900 50px "Big Shoulders"', '600 19px "Barlow Condensed"'].map((face) => document.fonts?.load(face));
    await Promise.all([...this.el("menu").querySelectorAll("img")].map(here));
    await Promise.allSettled(letters);
    this.rehearse();
  }

  /** Resolves when all that can stand over the play has been painted once, so that the browser knows how. For behind the loading screen, once it is `ready`. */
  painted(): Promise<void> {
    return paintOnce(this.root, this.showings());
  }

  /** All that can stand over the play, a few things at a time, for a copy of it that is painted and not seen. */
  private showings(): ((copy: HTMLElement) => void)[] {
    const part = (copy: HTMLElement, id: string): HTMLElement => copy.querySelector(`[data-id="${id}"]`) as HTMLElement;
    const some = <T>(from: readonly T[], i: number): T => from[i % from.length] as T;
    const seconds = Object.values(Second).filter((s) => s !== Second.None);
    const grades = Object.values(Grade).filter((g) => g !== Grade.None);
    const words = Object.values(CALLS);
    const play = Object.values(Main)
      .filter((main) => main !== Main.None)
      .map((main, i) => (copy: HTMLElement): void => {
        const el = (id: string): HTMLElement => part(copy, id);
        const ready = i % 2 === 0;
        if (i === 0) {
          for (const [id, text] of [["scoreMe", "12"], ["scoreThem", "9"], ["clock", "1:29"], ["half", CLOCK.first], ["shot", "14"], ["foulsMe", "3"], ["foulsThem", "4"], ["callPoints", "+2"], ["shoutPoints", "+3"]] as const) put(el(id), text);
          for (const id of ["hint", "callNote", "shoutNote", "notice"]) put(el(id), LESSONS[Lesson.Shoot][this.touch ? 0 : 1]);
          put(el("aimNote").querySelector("b") as HTMLElement, CLOCK.extra);
          el("shot").classList.add("is-on");
          el("foulsThem").classList.add("is-out");
          el("notice").hidden = false;
        }
        mainSays(el("main"), el("mainWord"), main, ready);
        secondSays(el("second"), el("secondWord"), some(seconds, i), ready);
        el("grade").dataset["kind"] = GRADE_KINDS[some(grades, i)];
        lit(el("gradeWord"), RELEASES[some(grades, i)]);
        el("call").dataset["side"] = some(Object.values(SIDES), i);
        lit(el("callWord"), some(words, i));
        lit(el("shoutWord"), some(words, i + 3));
        el("shout").classList.toggle("is-long", ready);
        el("shot").dataset["side"] = ready ? "0" : "1";
        el("shot").classList.toggle("is-low", !ready);
        el("plateMe").classList.toggle("is-hot", !ready);
        el("aimNote").firstElementChild?.classList.toggle("is-won", !ready);
        copy.querySelectorAll<HTMLElement>(".edge").forEach((edge, n) => {
          edge.dataset["state"] = some(EDGE_STATES, i + n);
          if (edge.lastElementChild) put(edge.lastElementChild as HTMLElement, String(n + 4));
        });
      });
    return [
      ...play,
      (copy) => {
        copy.classList.add("is-star");
        lit(part(copy, "scorerWord"), some(words, 0));
        put(part(copy, "scorerNote"), LABELS.you);
      },
      (copy) => {
        copy.classList.replace("is-star", "is-replay");
        for (const id of ["replay", "wipe"]) part(copy, id).hidden = false;
        lit(part(copy, "sign"), some(words, 1));
      },
      (copy) => {
        copy.classList.remove("is-replay");
        part(copy, "wipe").hidden = true;
        part(copy, "meet").hidden = false;
        lit(part(copy, "meetIn"), "3");
      },
    ];
  }

  /**
   * Says everything a match can say, in one breath, so that nobody sees it. The first time a letter is used at a size the
   * browser has to make it ready: at the first whistles of a match a slow phone missed three pictures for that.
   */
  private rehearse(): void {
    const { root } = this;
    if (root.classList.contains("is-playing")) return;
    const hidden = [this.el("main"), this.el("second")];
    const plain = ["scoreMe", "scoreThem", "clock", "half", "shot", "foulsMe", "foulsThem", "hint", "callPoints", "callNote", "shoutPoints", "shoutNote", "scorerNote"].map((id) => this.el(id));
    const bright = ["mainWord", "secondWord", "callWord", "shoutWord", "scorerWord"].map((id) => this.el(id));
    const call = this.el("call");
    const grade = this.el("gradeWord");
    root.classList.add("is-rehearsing");
    for (const el of hidden) el.hidden = false;
    for (const el of plain) put(el, EVERY_LETTER);
    for (const el of bright) lit(el, EVERY_LETTER);
    for (const how of Object.values(Grade)) {
      if (how === Grade.None) continue;
      this.el("grade").dataset["kind"] = GRADE_KINDS[how];
      lit(grade, RELEASES[how]);
      this.widths.of(grade, RELEASES[how]);
    }
    for (const side of Object.values(SIDES)) {
      call.dataset["side"] = side;
      void call.offsetWidth;
    }
    this.el("shout").classList.add("is-long");
    void this.el("shout").offsetWidth;
    for (const el of plain) put(el, "");
    for (const el of bright) lit(el, "");
    lit(grade, "");
    for (const el of hidden) el.hidden = true;
    root.classList.remove("is-rehearsing");
    // What is always up is written again with the next picture.
    this.scoreMe = this.scoreThem = this.seconds = this.half = this.foulsMe = this.foulsThem = this.second = this.main = -1;
    this.shot = -2;
  }

  /** The online screen. Called when something on it changes, never every frame. */
  lobby(p: LobbyPanel): void {
    // There is nothing to be asked of a server that is full, or not there.
    const shut = p.full || p.gone;
    this.el("lobbyNote").textContent = p.note;
    this.el("versus").hidden = shut;
    this.el("lobbyMe").textContent = p.name;
    // It can still be changed while somebody is looked for.
    const { name } = TEAMS[p.club];
    const changed = this.el("myTeamName").textContent !== name && this.el("myTeamName").textContent !== "";
    this.el("myTeamName").textContent = name;
    this.picture("lobbyCrest", crestFile(p.club));
    this.el("lobbyMine").classList.toggle("is-long", name.length > LONG_NAME);
    if (changed) restart(this.el("lobbyMine"), "is-hit");
    for (const [team, tile] of this.myTeams) tile.setAttribute("aria-pressed", String(team === p.club));
    const [rival, how] = rivalPlate(p, p.connected);
    this.el("rivalWho").textContent = rival;
    this.el("rivalHow").textContent = how;
    this.el("rival").classList.toggle("is-long", how.length > LONG_NAME);
    this.el("rival").classList.toggle("is-looking", p.connected && p.waiting === "quick");
    const waiting = shut || (p.connected && p.waiting !== "");
    this.el("lobbyIdle").hidden = !p.connected || waiting;
    this.el("lobbyWait").hidden = !waiting;
    if (waiting) {
      const link = !shut && p.waiting === "invite" && p.link !== "";
      this.el("waitText").textContent = waitingFor(p);
      this.el("waitLink").hidden = !link;
      this.el("waitLink").textContent = p.link;
      this.el("share").hidden = !link;
      this.el("share").textContent = p.canShare ? LABELS.share : LABELS.copy;
      this.el("instead").hidden = !p.late && !shut;
      this.el("cancel").hidden = shut;
      return;
    }
    const who = this.el("who");
    who.textContent = "";
    if (p.players.length === 0) {
      const none = document.createElement("span");
      none.className = "nobody";
      none.textContent = "Nobody else is here yet";
      who.append(none);
      return;
    }
    for (const player of p.players) {
      const row = document.createElement("div");
      const name = document.createElement("b");
      name.textContent = player.name;
      row.append(name);
      if (player.busy) {
        const busy = document.createElement("span");
        busy.textContent = LABELS.busy;
        row.append(busy);
      } else {
        const ask = document.createElement("button");
        ask.type = "button";
        ask.className = "action is-second";
        ask.textContent = LABELS.ask;
        const id = player.id;
        ask.addEventListener("click", () => this.h.onAsk(id));
        row.append(ask);
      }
      who.append(row);
    }
  }

  /** Someone has asked for a match, or null to take the question away. */
  asking(from: string | null): void {
    this.el("ask").hidden = from === null;
    if (from !== null) this.el("askFrom").textContent = from;
  }

  /** An online match cannot be stopped, only left. */
  pausing(online: boolean): void {
    this.el("pausedTitle").textContent = online ? "Leave the Match?" : LABELS.paused;
  }

  /** What the match looks like now. (mx, mz) is how the person's stick is pushed. */
  update(s: MatchState, mx = 0, mz = 0): void {
    this.tellGoals();
    const mine = s.score[this.me] ?? 0;
    const theirs = s.score[1 - this.me] ?? 0;
    if (mine !== this.scoreMe) {
      if (mine > this.scoreMe && this.scoreMe >= 0) restart(this.el("plateMe"), "is-hit");
      this.scoreMe = mine;
      put(this.el("scoreMe"), String(mine));
      this.el("scoreMe").classList.toggle("is-long", mine > 99);
    }
    if (theirs !== this.scoreThem) {
      if (theirs > this.scoreThem && this.scoreThem >= 0) restart(this.el("plateThem"), "is-hit");
      this.scoreThem = theirs;
      put(this.el("scoreThem"), String(theirs));
      this.el("scoreThem").classList.toggle("is-long", theirs > 99);
    }
    const seconds = Math.ceil(s.clock / SIM_HZ);
    if (seconds !== this.seconds) {
      this.seconds = seconds;
      const clock = this.el("clock");
      put(clock, `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`);
      const low = seconds <= 10 && s.half <= 2;
      clock.classList.toggle("is-low", low);
      if (low) restart(clock, "bump");
    }
    // At the line the half gives way to which free throw this is. One in the air is still that one.
    const atLine = s.phase === MatchPhase.FreeThrow;
    const throwNo = s.ftOf - s.ftLeft + (s.ballMode === BallMode.Held ? 1 : 0);
    const half = atLine ? 100 + s.ftOf * 10 + throwNo : s.half;
    if (half !== this.half) {
      this.half = half;
      const el = this.el("half");
      if (atLine) put(el, `Shot ${throwNo} of ${s.ftOf}`);
      else put(el, s.half === 1 ? CLOCK.first : s.half === 2 ? CLOCK.second : CLOCK.extra);
      el.classList.toggle("is-line", atLine);
    }
    const live = s.phase === MatchPhase.Live || s.phase === MatchPhase.Reset;
    const shot = live ? Math.ceil(s.shotClock / SIM_HZ) : -1;
    if (shot !== this.shot) {
      this.shot = shot;
      const el = this.el("shot");
      el.classList.toggle("is-on", shot >= 0);
      el.classList.toggle("is-low", shot >= 0 && shot <= 3);
      if (shot >= 0) put(el, String(shot));
    }
    const foulsMe = s.fouls[this.me] ?? 0;
    if (foulsMe !== this.foulsMe) {
      this.foulsMe = foulsMe;
      this.fouls(this.el("foulsMe"), foulsMe);
    }
    const foulsThem = s.fouls[1 - this.me] ?? 0;
    if (foulsThem !== this.foulsThem) {
      this.foulsThem = foulsThem;
      this.fouls(this.el("foulsThem"), foulsThem);
    }
    const hot = (onFire(s, this.me) ? 1 : 0) + (onFire(s, 1 - this.me) ? 2 : 0);
    if (hot !== this.hot) {
      this.hot = hot;
      this.el("plateMe").classList.toggle("is-hot", hot % 2 === 1);
      this.el("plateThem").classList.toggle("is-hot", hot > 1);
    }
    if (s.offence !== this.offence) {
      this.offence = s.offence;
      this.el("shot").dataset["side"] = s.offence === this.me ? "0" : "1";
    }
    // The second button says what it would do right now.
    const other = secondAction(s, this.me, mx, mz);
    const second = other * 2 + (secondReady(s, this.me) ? 1 : 0);
    if (second !== this.second) {
      this.second = second;
      secondSays(this.el("second"), this.el("secondWord"), other, second % 2 === 1);
    }
    // So does the main one.
    const action = this.word.read(s, this.me);
    const main = action * 2 + (mainReady(s, this.me) ? 1 : 0);
    if (main !== this.main) {
      this.main = main;
      mainSays(this.el("main"), this.el("mainWord"), action, main % 2 === 1);
    }
  }

  /** The thumb is on the main button, or has come off it. */
  pressed(down: boolean): void {
    this.el("main").classList.toggle("is-down", down);
  }

  /** A team's fouls this half. It is marked once the next one will cost free throws. */
  private fouls(el: HTMLElement, n: number): void {
    // None is nothing to tell anybody.
    put(el, n > 0 ? `Fouls ${n}` : "");
    el.classList.toggle("is-out", n >= FREE_FOULS);
    if (n > 0) restart(el, "bump");
  }

  /** One line of teaching, or none. */
  teach(lesson: Lesson | null): void {
    const aside = this.aside !== "" && performance.now() < this.asideUntil;
    if (lesson === this.lesson && aside === (this.aside !== "")) return;
    this.lesson = lesson;
    if (aside) return;
    this.aside = "";
    const el = this.el("hint");
    if (lesson !== null) put(el, LESSONS[lesson][this.touch ? 0 : 1]);
    el.classList.toggle("is-on", lesson !== null);
  }

  /** Something else to say in that place, for a moment: why nothing came of what was just done. */
  tell(text: string): void {
    this.aside = text;
    this.asideUntil = performance.now() + ASIDE_MS;
    const el = this.el("hint");
    put(el, text);
    el.classList.add("is-on");
  }

  /** Says what just happened, on the side of the screen it belongs to. */
  call(c: Call): void {
    window.clearTimeout(this.callTimer);
    const wait = this.momentUntil - performance.now();
    if (wait > 0) this.callTimer = window.setTimeout(() => this.say(c), wait);
    else this.say(c);
  }

  private say(c: Call): void {
    this.momentUntil = performance.now() + itsMoment(c);
    if (c.big) {
      stop(this.el("call"), "is-on");
      put(this.el("shoutPoints"), `+${c.points}`);
      lit(this.el("shoutWord"), c.word);
      put(this.el("shoutNote"), c.note);
      this.el("shout").classList.toggle("is-long", c.word.length > LONG_WORD);
      restart(this.el("shout"), "is-on");
      return;
    }
    stop(this.el("shout"), "is-on");
    put(this.el("callPoints"), c.points > 0 ? `+${c.points}` : "");
    lit(this.el("callWord"), c.word);
    put(this.el("callNote"), c.note);
    this.el("call").dataset["side"] = SIDES[c.side];
    this.el("call").classList.toggle("is-long", c.long);
    restart(this.el("call"), "is-on");
  }

  /** Says how the person's release was, beside the meter that measured it. */
  released(grade: Grade): void {
    const el = this.el("grade");
    if (grade === Grade.None) return;
    lit(this.el("gradeWord"), RELEASES[grade]);
    el.dataset["kind"] = GRADE_KINDS[grade];
    restart(el, "is-on");
    this.gradeWide = this.widths.of(this.el("gradeWord"), RELEASES[grade]) + GRADE_ROOM;
    this.gradeUntil = performance.now() + 1150;
  }

  /** True while the word for a release is showing and wants to be kept beside the player. */
  get gradeShowing(): boolean {
    return performance.now() < this.gradeUntil;
  }

  /** Puts that word at (x, y): to the right of it when `side` is 1, and to the left when it is -1. */
  placeGrade(x: number, y: number, side: number): void {
    const rx = Math.round(x) * side;
    const ry = Math.round(y);
    if (rx === this.gradeX && ry === this.gradeY) return;
    this.gradeX = rx;
    this.gradeY = ry;
    this.el("grade").style.transform = `translate(${rx * side}px, ${ry}px) translate(${side > 0 ? "0" : "-100%"}, -50%)`;
  }

  results(r: MatchResults): void {
    const mine = r.score[r.me] ?? 0;
    const theirs = r.score[1 - r.me] ?? 0;
    lit(this.el("verdict"), r.verdict ?? (r.won ? CALLS.won : r.online ? `${r.them} Wins` : CALLS.lost));
    this.el("why").textContent = r.why ?? "";
    this.el("why").hidden = !r.why;
    this.el("headThem").textContent = r.them;
    for (const [id, total] of [["totalMe", mine], ["totalThem", theirs]] as const) {
      this.el(id).textContent = String(total);
      this.el(id).classList.toggle("is-long", total > 99);
    }
    this.el("again").textContent = r.online ? LABELS.onlineAgain : r.cup ? LABELS.carryOn : LABELS.again;
    // Who plays another person changes theirs in the lobby, which is where that button leads. In a championship nobody changes.
    this.el("teams").hidden = r.online || r.cup !== undefined;
    // With a verdict of its own the match was not decided on the board, and neither side is shown as the winner.
    const decided = r.verdict === undefined;
    this.el("results").classList.toggle("is-lost", decided && !r.won);
    this.el("results").classList.toggle("is-won", decided && r.won);
    this.el("finalMe").classList.toggle("is-winner", decided && r.won);
    this.el("finalThem").classList.toggle("is-winner", decided && !r.won);
    const { climb, cup } = r;
    this.el("climb").hidden = !climb && !cup;
    this.el("climb").classList.toggle("is-cup", cup !== undefined);
    if (cup) {
      this.picture("climbCup", cup.picture);
      this.el("climbName").textContent = cup.name;
      this.el("climbNote").textContent = cup.note;
    } else if (climb) {
      this.el("climb").dataset["level"] = String(climb.level);
      this.el("climbName").textContent = climb.name;
      this.el("climbNote").textContent = climb.note;
      steps(this.el("climb"), climb.up, climb.fresh);
    }
    const { stars } = r;
    const ball = stars ? opened(stars.before, stars.after) : null;
    this.wonBall = ball;
    this.el("earned").hidden = !stars;
    this.el("results").classList.toggle("has-stars", stars !== undefined);
    if (stars) {
      const merits = [{ words: WIN, won: r.won }, ...stars.goals.map((row) => ({ words: wordsOf(row.goal), won: row.done }))];
      this.el("earned").querySelectorAll<HTMLElement>(".merit").forEach((el, k) => {
        const { words, won } = merits[k] ?? { words: "", won: false };
        el.classList.toggle("is-won", won);
        el.setAttribute("aria-label", `${words}. ${won ? "A star" : "No star"}`);
        if (el.lastElementChild) el.lastElementChild.textContent = words;
      });
      this.el("earnedNote").hidden = ball !== null;
      this.el("earnedNote").textContent = ball ? "" : starLine(stars.before, stars.after);
      this.el("wonBall").hidden = !ball;
      if (ball) {
        this.art("wonBall", ball);
        put(this.el("wonLine"), starLine(stars.before, stars.after));
        this.putOn(false);
      }
    }
    this.el("results").classList.toggle("has-ball", ball !== null);
    const { season } = r;
    this.el("gain").hidden = !season;
    this.placed(null);
    this.el("results").classList.toggle("has-season", season !== undefined);
    if (season) {
      showBadge(this.el("gainedBadge"), season.division);
      put(this.el("gainedPoints"), `+${season.points}`);
      put(this.el("gainedNote"), season.note);
      const [from, to] = season.bar;
      this.el("gainedBar").style.setProperty("--from", String(from));
      this.el("gainedBar").style.setProperty("--to", String(to));
      this.el("gained").setAttribute("aria-label", `${LABELS.season}. ${season.points} points. ${season.note}`);
    }
    const rows = this.el("rows");
    rows.textContent = "";
    const us = r.stats[r.me] ?? EMPTY;
    const them = r.stats[1 - r.me] ?? EMPTY;
    for (const [label, value, better, of] of r.teams ? [...ROWS, PASSES] : ROWS) {
      // A row of nothing on both sides says nothing, and the picture above can use the room.
      const count = of ?? value;
      if (count(us) === 0 && count(them) === 0) continue;
      const tr = document.createElement("tr");
      const lead = (value(us) - value(them)) * better;
      const cell = (t: TeamStats, isBetter: boolean): HTMLElement => {
        const td = document.createElement("td");
        td.textContent = of ? `${value(t)} of ${of(t)}` : String(value(t));
        td.classList.toggle("is-better", isBetter);
        return td;
      };
      const name = document.createElement("th");
      name.textContent = label;
      // The two figures again as one bar, each side's share of it from its own end.
      const bar = document.createElement("i");
      const all = value(us) + value(them);
      if (all > 0) bar.style.setProperty("--us", `${Math.round((100 * value(us)) / all)}%`);
      bar.classList.toggle("is-none", all === 0);
      name.append(bar);
      tr.append(cell(us, lead >= 0), name, cell(them, lead <= 0));
      rows.append(tr);
    }
  }

  /** The strip with the season's points turns over, and says where the match has brought them on the tables. Null for its first side. */
  placed(news: RankNews | null): void {
    this.el("placed").hidden = !news;
    const front = this.el("gained") as HTMLButtonElement;
    front.classList.toggle("is-over", news !== null);
    front.disabled = news !== null;
    if (!news) return;
    this.board = news.board;
    this.picture("placedCup", news.board === "cup" ? WEEKLY_FILE : cupFile(2));
    put(this.el("placedWorld"), news.world);
    put(this.el("placedHome"), news.home);
    put(this.el("placedCountry"), news.home && news.country);
    const back = this.el("placed");
    back.classList.toggle("is-up", news.up > 0);
    back.classList.toggle("is-first", news.first);
    put(this.el("placedUp"), news.first ? LABELS.isNew : news.up > 0 ? amountOf(news.up) : "");
    // With both numbers as long as they get the words make room.
    back.classList.toggle("is-long", news.world.length + news.home.length > 9);
    back.setAttribute("aria-label", `${LABELS.leaderboard}. ${LABELS.world} ${news.world}${news.home ? `, ${news.country} ${news.home}` : ""}${news.up > 0 ? `. ${amountOf(news.up)} up` : ""}`);
    this.guard = performance.now() + TURN_GUARD_MS;
  }

  /** Whether the ball that has just been won is the one that is played with. */
  private putOn(on: boolean): void {
    put(this.el("wonDo"), on ? LABELS.inPlay : LABELS.use);
    (this.el("wonBall") as HTMLButtonElement).disabled = on;
  }

  /** The small picture of a ball in one of the buttons. */
  private art(id: string, look: Look): void {
    const el = this.el(id).querySelector<HTMLElement>(".ball-art");
    if (el) showBall(el, look);
  }

  /** On the home screen: the ball that is played with, the stars there are, and whether another has opened that nobody has looked at yet. */
  ball(worn: Look, stars: number, fresh: boolean): void {
    this.art("ball", worn);
    put(this.el("ballStars"), starCount(stars));
    put(this.el("ballNew"), fresh ? LABELS.isNew : "");
  }

  /** The way to the season: the badge of their division, how the day's goals stand, and whether there is something new. */
  season(division: number, line: string, fresh: boolean): void {
    showBadge(this.el("seasonBadge"), division);
    put(this.el("seasonNote"), line);
    put(this.el("seasonNew"), fresh ? LABELS.isNew : "");
  }

  notice(text: string | null): void {
    if (text === this.noticeText) return;
    this.noticeText = text;
    const el = this.el("notice");
    el.hidden = text === null;
    el.textContent = text ?? "";
  }

  /** Who is about to play whom, over the court, and in how many seconds. Null once they do. */
  meet(seconds: number | null): void {
    if (seconds === this.meetIn) return;
    this.meetIn = seconds;
    this.el("meet").hidden = seconds === null;
    if (seconds === null) return;
    lit(this.el("meetIn"), String(seconds));
    restart(this.el("meetIn"), "is-hit");
  }
}

const EMPTY: TeamStats = {
  shots: 0, makes: 0, perfects: 0, steals: 0, blocks: 0, rebounds: 0, passes: 0, fouls: 0, freeThrows: 0, freeThrowsMade: 0,
};

/** Lights the steps of a level inside `el`: so many won, the last of them just now or not, and the one after them next. */
function steps(el: HTMLElement, up: number, fresh: boolean): void {
  el.querySelectorAll(".pips i").forEach((pip, i) => {
    pip.className = i < up ? (fresh && i === up - 1 ? "is-up is-new" : "is-up") : i === up ? "is-next" : "";
  });
}

/** One of a few to choose from: a picture, what it is called, and whatever comes after. */
function choice(name: string, picture: string, after = ""): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.innerHTML = `${picture}<b>${name}</b>${after}`;
  return button;
}
