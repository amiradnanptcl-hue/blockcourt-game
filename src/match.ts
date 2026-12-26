// A match on the full court: five a side, with the person steering one player of their team
// at a time, against the computer or against another person through the match server.
// `?size=3` is three a side and `?size=1` is one against one, both against the computer.
// This file only joins the parts up: thumbs to the simulation, the simulation to the picture,
// sound and HUD, and for an online match the connection to all of them.
import "./style.css";
import "./ui/match.css";
import "./ui/tour.css";
import "./ui/teams.css";
import "./ui/progress.css";
import "./ui/cup.css";
import "./ui/goals.css";
import "./ui/balls.css";
import "./ui/season.css";
import "./ui/story.css";
import "./ui/ranks.css";
import { haptics } from "./audio/haptics";
import { MatchSound, type Scene } from "./audio/matchSound";
import { Sound, switched } from "./audio/sound";
import { champion, clubsOf, courtOf, type Cup, CUPS, nextMatch, Stage } from "./cup/cup";
import { type Cups, isOpen, readCups, started, stepOf, stopped, took, writeCups } from "./cup/cupStore";
import { afterLine, CUP_LABELS, homeLine as cupLine, matchName } from "./cup/words";
import { goalsFor } from "./goals/goals";
import { type Look, lookOf, opened } from "./goals/looks";
import { Tally } from "./goals/tally";
import { onAnyTouch } from "./input/anyTouch";
import { MatchControls } from "./input/matchControls";
import { Pad } from "./input/pad";
import { eventTick } from "./input/timing";
import { demoRules, teamLevels } from "./levels/fiveASide";
import { bannersFor, type Clubs, type Dress, UNDRESSED } from "./levels/matchUp";
import { MEDIUM, oneOnOne } from "./levels/oneOnOne";
import { COURT_NAMES, courtAsked, courtFor } from "./levels/courts";
import { Halls } from "./net/halls";
import { Link } from "./net/link";
import { NetMatch, type Start } from "./net/netMatch";
import { poster } from "./net/post";
import { pageAddress } from "./pageAddress";
import { type AtoshiPlatform, type Invitation, MockPlatform, type OnlinePlayer } from "./platform/atoshi";
import { GuestLobby, GuestPlatform, invitationLink } from "./platform/guestLobby";
import { climbOf, counted, finished, matchAt, type Progress, readProgress, starred, stepFor, writeProgress } from "./progress/ladder";
import type { NewMove } from "./progress/moves";
import { climbLine, closedLine, homeLine, lessonLine } from "./progress/words";
import { BallShow } from "./render/ballShow";
import { Take } from "./render/director";
import { FaceOff } from "./render/faceOff";
import { type CourtModel, MatchView } from "./render/matchView";
import { Podium } from "./render/podium";
import { Replay } from "./render/replay";
import { ArenaModel } from "./render/arena";
import { BEACH_FILES, BeachModel } from "./render/beach";
import { AthleteModel, headFiles } from "./render/athlete";
import { due, inTurn, type More, unpackAgain } from "./render/downloads";
import { NameBurst } from "./render/nameBurst";
import { headsOf, squads } from "./render/people";
import { STREET_FILES, StreetModel } from "./render/street";
import { createQuality, updateQuality } from "./render/quality";
import type { Award } from "./season/awards";
import { Desk } from "./season/desk";
import { ballOf, dressFor, wearing } from "./season/looks";
import { Ranks } from "./season/ranks";
import { type RankNews, rankNews, whereLine } from "./season/ranksWords";
import { owned } from "./season/season";
import type { Stop } from "./season/track";
import { courtOfWeek, matchesOf } from "./season/weekly";
import { barOf, cupLine as weekCupLine, gainLine, homeLine as seasonLine, rewardRows, weekLevel } from "./season/words";
import { advanceClock, createClock } from "./sim/clock";
import { RIM_HEIGHT, SIM_HZ } from "./sim/constants";
import { EventType, type SimEvent } from "./sim/events";
import { finishes } from "./sim/finish";
import { commandLag, commandMove, commandSwipe, encodeRecord, Move, STICK_MAX } from "./sim/match/command";
import { attackSign, HOOP_Z } from "./sim/match/court";
import { Match } from "./sim/match/match";
import { type MatchRules, Open } from "./sim/match/rules";
import { Act, BallMode, MatchPhase, type MatchState } from "./sim/match/state";
import { CODE, type ServerMessage } from "./sim/match/wire";
import { dayOf } from "./sim/season/calendar";
import { kindOf, type Played, rulesOf, seedOf } from "./sim/season/played";
import type { BoardName, Ticket } from "./sim/season/talk";
import { Grade } from "./sim/shot";
import { createPointing, pointAt } from "./tour/pointing";
import { Point } from "./tour/script";
import { Part, STEPS } from "./tour/steps";
import { Tour, Turn } from "./tour/tour";
import { AwardPage } from "./ui/awardPage";
import { BallPage } from "./ui/ballPage";
import { cupFile, SEASON_FILES, WEEKLY_FILE } from "./ui/brand";
import { Caller, Side } from "./ui/calls";
import { Choosing } from "./ui/choosing";
import { Coach, type Lesson } from "./ui/coach";
import { copyText } from "./ui/copy";
import { CupPages } from "./ui/cupPages";
import { Curtain } from "./ui/curtain";
import { DebugOverlay } from "./ui/debug";
import { Edges } from "./ui/edges";
import { whyWon } from "./ui/ending";
import { CALLS, LABELS } from "./ui/labels";
import { type ClimbNews, type CupNews, MatchHud, type SeasonNews, type StarNews } from "./ui/matchHud";
import { NewsPage } from "./ui/newsPage";
import { bring } from "./ui/pictures";
import { RanksPage, type RanksView } from "./ui/ranksPage";
import { SeasonPage, type SeasonTab, type SeasonView } from "./ui/seasonPage";
import { Splash } from "./ui/splash";
import { lasts, readClubs, readLook, readSwitch, readTab, readText, remembers, saveClubs, saveLook, saveSwitch, saveTab, saveText } from "./ui/store";
import { StoryPage } from "./ui/storyPage";
import type { StorySound } from "./ui/storyParts";
import { TeamsPage } from "./ui/teamsPage";
import { type Spot, TourHud } from "./ui/tourHud";
import { Leads, Page, restPage } from "./ui/tourPage";
import { lineTrouble, matchLost, onlineLine } from "./ui/waiting";
import { WeekPage } from "./ui/weekPage";

const host = document.getElementById("app");
if (!host) throw new Error("#app missing");

const params = new URLSearchParams(window.location.search);
const debugOn = params.get("debug") === "1";
/** Players a side. Five is the match. Three is kept to compare on a phone, and one is practice. */
const SIZE = params.get("size") === "1" ? 1 : params.get("size") === "3" ? 3 : 5;
const LEVELS = SIZE === 1 ? oneOnOne : teamLevels(SIZE);
const COURT_KEY = "blockcourt.court";
/** The court it is played on: `?court=beach`, or the one chosen last time, or the usual one for so many a side. */
const LOOK = courtFor(courtAsked(params.get("court"), readText(COURT_KEY)), SIZE);
const STEP_MS = 1000 / SIM_HZ;

/**
 * What the eye sees is a little behind the simulation: one step of interpolation plus the
 * time a screen takes to show a frame. A release is judged this much earlier to make up for
 * it. Try other values on a real phone with ?latency=40.
 */
const DEFAULT_LATENCY_MS = 25;
const latencyParam = params.get("latency");
const latencyMs =
  latencyParam !== null && Number.isFinite(Number(latencyParam))
    ? Math.min(100, Math.max(0, Number(latencyParam)))
    : DEFAULT_LATENCY_MS;
const latencyTicks = (latencyMs * SIM_HZ) / 1000;

/** Behind the menu the computer plays itself, so the first thing anyone sees is the game. */
const DEMO: MatchRules =
  SIZE === 1 ? { halfSeconds: 90, shotClockSeconds: 12, teamSize: 1, skills: [MEDIUM, MEDIUM], mates: [MEDIUM, MEDIUM], guide: 0 } : demoRules(SIZE);
/** The match behind the menu is this old when it is first seen, in steps. Nobody is to come in on ten men who are still walking to their places. */
const UNDER_WAY = 7 * SIM_HZ;
const RESULTS_DELAY_MS = 1300;
/** The page after a match has been read by then, and a move that has opened may have the screen. */
const NEWS_DELAY_MS = 2100;
/** On that page the stars land one after another, the first after so long and the next so much later. In time with ui/goals.css. */
const STARS_DELAY_MS = 760;
const STAR_MS = 210;
/** Each a little higher than the one before: a chord, one note at a time. */
const STAR_NOTES: readonly number[] = [1, 1.26, 1.5];
/** Somebody who has looked for a person to play for this long is offered the computer. */
const LATE_MS = 15_000;
/** A page that may be heard without a touch is heard after so long, in milliseconds. */
const KNOWN_MS = 400;
const LESSONS_KEY = "blockcourt.lessons";
const LEVEL_KEY = "blockcourt.level";
const PROGRESS_KEY = "blockcourt.progress";
const CUPS_KEY = "blockcourt.cups";
const SEASON_KEY = "blockcourt.season";
/** How many stars there were when the page with the balls was last looked at: whatever has opened since is new. */
const SEEN_KEY = "blockcourt.seen";
/** The page of the season waits so long with the news of a Monday, so that the home screen is seen first. */
const MONDAY_MS = 900;
/** The first time that is after the name of the game has come together. */
const FIRST_MONDAY_MS = 2600;
/** Set once somebody has opened the Demo or played, so that a hand no longer points the Demo out to them. */
const BEEN_KEY = "blockcourt.been";
/** Nobody has had the game open on this phone before. Looked up before anything is written down here. */
const NEWCOMER = [BEEN_KEY, PROGRESS_KEY, LESSONS_KEY, SEASON_KEY].every((key) => readText(key) === "");
/** The strip on the page after a match is read by then, and may turn over to the new place on the tables. */
const TURN_MS = 900;
/** How long the band stands with a word on it, in seconds. */
const SIGN_S = 0.5;
/** The computer is always called the computer, wherever it plays. */
const COMPUTER = "Computer";

/** Where the match servers are, in the order they are to fill, or none when this build has no online play. */
function serverAddresses(): string[] {
  const set = import.meta.env.VITE_MATCH_SERVER ?? "";
  if (set === "") return [];
  // On the machine the page came from: how it is tested at home, with a phone on the same Wi-Fi.
  if (set === "auto") return [`${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.hostname}:8787`];
  return set.split(",").map((address) => address.trim());
}
const SERVERS = serverAddresses();

/** The ways in to the server that keeps the tables, or none when this build has no tables. */
function tableAddresses(): string[] {
  const set = import.meta.env.VITE_SEASON_SERVER ?? "";
  if (set === "") return [];
  // The same machine at home as for a match.
  if (set === "auto") return [`${window.location.protocol}//${window.location.hostname}:8787/season`];
  return set.split(/\s+/);
}
const TABLES = tableAddresses();
/**
 * The guest token is kept for this tab only, so two windows on one device are two people.
 * `?as=b` keeps a second one apart where two games share a tab, as in a test page.
 */
const GUEST_KEY = `blockcourt.guest${/^[a-z0-9]{1,8}$/.test(params.get("as") ?? "") ? `.${params.get("as")}` : ""}`;

// The seed comes from outside the simulation. Online, the server issues it.
function pickSeed(): number {
  const fromUrl = Number(params.get("seed"));
  if (Number.isInteger(fromUrl) && fromUrl > 0) return fromUrl >>> 0;
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] ?? 1;
}

type Screen = "menu" | "teams" | "ball" | "play" | "paused" | "results" | "lobby" | "lessons" | "ready" | "cup" | "crown" | "season" | "week" | "ranks";

let platform: AtoshiPlatform = new MockPlatform();
const clock = createClock();
const quality = createQuality(window.devicePixelRatio || 1);
const sound = new Sound(LOOK.venue);
const heard = new MatchSound(sound, LOOK.venue);
const pad = new Pad();
const coach = new Coach(readText(LESSONS_KEY).split(","));
const caller = new Caller();
const replay = new Replay();
const spot = { x: 0, y: 0, side: 1 };
/** The players who may be off the edge of the picture and need an arrow: the person's own first. */
const edgeSlots: number[] = [];
const numberOf = (slot: number): number => men[slot < SIZE ? 0 : 1][slot % SIZE]?.number ?? 0;

/** The side the person is on. Against the computer it is always the first; online the server says. */
let me = 0;
/** The team this person has chosen, and the one for the computer. */
let chosen: Clubs = readClubs();
/** The championships of this person: the one that is on, and the cups they have won. */
let cups = readCups(readText(CUPS_KEY));
/** This page was opened for the next match of the championship, from one of another court. */
const cupAsked = params.has("cup") && SIZE === 5 && cups.cup !== null && nextMatch(cups.cup) !== null;
/** The match on the court is one of the championship, and how that stood before it. */
let inCup = false;
let cupWas: Cup | null = null;
/** What day it is. `?debug=1&days=3` is three days from now, to see what the season makes of them. */
const DAYS_ON = params.get("debug") === "1" ? (Number(params.get("days")) || 0) * 86_400_000 : 0;
const now = (): number => Date.now() + DAYS_ON;
/** The season: its goals, its points and what it has opened, and what this person's team has on of that. */
const desk = new Desk({ read: readText, save: saveText }, now, platform.rewards, platform.account({ read: readText, save: saveText }, now));
/** The tables of the world and of every country. Somebody whom the phone would not know the next time is not on them: they would be somebody new every time. */
const ranks = new Ranks({ read: readText, save: saveText }, now, TABLES.length > 0 && remembers() ? poster(TABLES, { read: readText, save: saveText }) : null, NEWCOMER, () => ranked());
/** The start of the match on the court, if the server has handed it out: then it may count on the tables. */
let ticket: Ticket | null = null;
/** Where the last match has brought this person, once the server has said so and until they have been told. And whether everything else of that match has been. */
let place: RankNews | null = null;
let told = false;
/** This page was opened for a match of the Weekly Cup, from one of another court: 1 to 3, or 0. */
const weekAsked = SIZE === 5 ? [1, 2, 3].find((n) => params.get("week") === String(n)) ?? 0 : 0;
/** Which of its three the match on the court is, or -1. */
let inWeek = -1;
/** The match on the court as a server is told of it, or null for one online, for the Demo, and for the one behind the menu. */
let playing: Played | null = null;
/** What the match counts towards the day's goals. */
let counting: Tally | null = null;
/** The season's news that the last match has brought and nobody has been told yet. */
let awards: Award[] = [];
/** The two on court, and who plays for them. */
let clubs: Clubs = (cupAsked && cups.cup && clubsOf(cups.cup)) || (weekAsked > 0 ? weekClubs(weekAsked - 1) : chosen);
let men = squads(clubs, SIZE);
/** What somebody online on the other side has put on. The computer never has anything of its own. */
let rival: Dress = UNDRESSED;
/** The page where they are chosen: what is on it, and the two captains it is a picture of. */
const choosing = new Choosing(chosen);
const stage = new FaceOff(SIZE);
/** And the winners of a championship, with their cup. */
const podium = new Podium(SIZE);
/** How this person is getting on against the computer. */
let progress = readProgress(readText(PROGRESS_KEY));
/** The ball this person plays with, and the one they are looking at on the page where it is picked. */
let worn = readLook(progress.stars, owned(desk.season));
let looking = worn;
let seen = Number(readText(SEEN_KEY)) || 0;
const shelf = new BallShow(SIZE);
/** A move that has just opened and has still to be told of. */
let opening: NewMove | null = null;
/** The two goals of the match on the court, against the computer, and how far they have come. */
let tally: Tally | null = null;
/** Stars that the match has brought and the page at its end has still to show. */
let earned = 0;
let newsTimer = 0;
let levelIndex = Math.max(0, LEVELS.findIndex((l) => l.id === readText(LEVEL_KEY)));
let match = new Match(pickSeed(), DEMO);
let demo = true;
let screen: Screen = "menu";
let take: Take = Take.Menu;
let view: MatchView | null = null;
/** What the venue is made from, once it has downloaded. Until then the view draws a plainer one. */
let court: CourtModel | null = null;
/** The athlete, once it has downloaded. Until then the players are plain figures. */
let athletes: AthleteModel | null = null;
let rafId = 0;
/** The picture can be drawn without a wait, and is. */
let shown = false;
let running = false;
let lastTime = -1;
let rebuildTimer = 0;
/** How often the picture has had to be built again, or was lost once more while it was. */
let rebuilds = 0;
let resultsTimer = 0;
let lastSecond = -1;
let lastShotSecond = -1;
let lesson: Lesson | null = null;
let soundOn = readSwitch("sound");
let musicOn = readSwitch("music");
let lastCommand = 0;
/** Whose release was last graded. The person may be steering someone else by now. */
let gradeSlot = 0;

// ---- the Demo
/** Somebody has asked for less motion. */
const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
/** The lessons, once they have been asked for, and which of them have been done. */
let lessons: Tour | null = null;
/** The same, while it is what is on the court. */
let tour: Tour | null = null;
const curtain = new Curtain(calm);
/** What is to change while the band covers everything. */
let under: (() => void) | null = null;
const pointing = createPointing();
const lightAt = { x: 0, z: 0 };
/** In the last picture everybody was on the way back to where a scene of it began. */
let rewound = false;
/** They go back faster than they came, and the camera keeps up with them so many times faster than it goes by itself. */
const BACK_LOOK = 5;
/** Which way the person is steering, as they see it. */
const steering = { right: 0, up: 0 };

// ---- playing another person
let link: Link | null = null;
let lobby: GuestLobby | null = null;
/** The online match on the court, if there is one. While there is, `match` is not being played. */
let net: NetMatch | null = null;
/** How the online match came out, once that is known: over with a result, or void. */
let outcome: "" | "over" | "void" = "";
/** The other person's name, and what their side is called right now: the computer's, while it plays for them. */
let otherName = "";
let them = COMPUTER;
let otherAway = false;
/** The connection went in the middle of the match and is not back in it yet. */
let netDown = false;
/** The loading screen is gone. Until then nobody has seen the game, and as far as the match server knows nobody is looking at it. */
let entered = false;
/** When it went down, by the phone's calendar: its other clock may stand still while it sleeps. */
let downAt = 0;
/** Others who are online, as the platform last said, and the way to stop being told. */
let online: readonly OnlinePlayer[] = [];
let watching = false;
let unwatch = (): void => {};
/** Someone who has asked for a match and not been answered. */
let invitation: Invitation | null = null;
/** The code of an invitation's link this page was opened with, until the server can be told. */
let linkCode = "";
let lobbyNote = "";
/** The name of the guest this person last asked to a match. */
let askedName = "";
/** This person has waited so long for somebody to play that the computer is offered instead. */
let late = false;
let lateTimer = 0;
/** How far past its step the last picture of an online match was, in milliseconds. */
let netAcc = 0;
let countdown = -1;

// The loading screen, and all that it waits for. Every file is on its way before the page begins with its own work.
// `?plain=1` keeps the plain figures, to see what a phone that never gets the athletes shows.
const wanted = params.get("plain") !== "1";
/** The venue, the menu's own pictures, and the players. */
const PARTS = wanted ? 3 : 2;
/** What each court downloads, by how the names of its files begin. */
const COURT_FILES = { street: STREET_FILES, beach: BEACH_FILES, arena: ["arena_"] } as const;
const COURT_MODELS = { street: StreetModel, beach: BeachModel, arena: ArenaModel } as const;
const placeBytes = due(...COURT_FILES[LOOK.venue]);
const menBytes = wanted ? due("athlete", ...headFiles(headsOf(clubs, SIZE))) : 0;
const splash = new Splash(document.getElementById("splash"), PARTS, placeBytes + menBytes, open);
// The players take the longest to put together, so they come first, and then the place. Nothing can stand in for the
// music, and it is what there is to hear on the home screen: it follows as the last of the pictures come in.
const [menComing, placeComing] = inTurn(
  (bytes) => splash.more(bytes),
  { bytes: menBytes, ask: async (more: More) => (wanted ? AthleteModel.load(headsOf(clubs, SIZE), more) : null) },
  { bytes: placeBytes, ask: (more: More): Promise<CourtModel> => COURT_MODELS[LOOK.venue].load(more) },
  { bytes: 0, ask: () => sound.load("music") },
);

/** The match on the court, as it is shown. */
function current(): MatchState {
  return net ? net.session.state : match.state;
}

/** The player the person is steering right now, or -1 when the computer plays both teams. */
function mine(): number {
  return current().control[me] ?? -1;
}

const hud = new MatchHud(
  host,
  LEVELS,
  me,
  { names: [SIZE === 3 ? LABELS.three : LABELS.five, LABELS.one], at: SIZE === 1 ? 1 : 0 },
  { names: COURT_NAMES, at: COURT_NAMES.indexOf(LOOK.venue) },
  {
    onLevel: (index) => {
      levelIndex = index;
      saveText(LEVEL_KEY, LEVELS[index]?.id ?? "");
      showLevels();
    },
    onPlay: () => toTeams(),
    // A court is a page of its own, so that a phone never holds the pictures of two.
    onCourt: (index) => {
      const court = COURT_NAMES[index];
      if (!court) return;
      saveText(COURT_KEY, court);
      window.location.assign(address({ seed: null, court }));
    },
    onOther: () => window.location.assign(address({ seed: null, size: SIZE === 1 ? null : "1" })),
    onSecond: () => {
      tour?.touch();
      if (screen === "play" && !demo) pad.pass();
    },
    onCup: () => toCup(),
    onSeason: () => toSeason(),
    onRanks: (board) => toRanks(board),
    onBall: () => toBall(),
    onWear: (look) => {
      wear(look);
      seen = progress.stars;
      saveText(SEEN_KEY, String(seen));
      chime(3);
    },
    onTour: () => toLesson(""),
    onDrill: () => window.location.assign("?drill=1"),
    onPause: () => pause(),
    onResume: () => show("play"),
    // A match of the championship that is left is still to be played, and so is one of the Weekly Cup.
    onLeave: () => (screen !== "paused" ? toMenu() : inCup ? toCup() : inWeek >= 0 ? toWeek(inWeek) : toMenu()),
    onAgain: () => {
      if (net) toLobby("");
      else if (handsOver()) cover("", toCrown);
      else if (inCup) toCup(cupWas);
      else if (inWeek >= 0) toWeek();
      else begin();
    },
    onTeams: () => toTeams(),
    // Online is five a side, and that is a page of its own.
    onOnline: () => (SIZE === 5 ? toLobby("") : window.location.assign(address({ online: "1", seed: null, size: null }))),
    onClub: (team) => {
      choosing.clubs = chosen;
      choosing.turn(0);
      if (!choosing.pick(team)) return;
      keep();
      heard.hailed(true);
      refreshLobby();
      void sides();
    },
    onQuick: () => {
      lobbyNote = "";
      lobby?.quick();
    },
    onInvite: () => {
      lobbyNote = "";
      lobby?.invite();
    },
    onAsk: (id) => {
      lobbyNote = "";
      askedName = online.find((p) => p.id === id)?.name ?? "";
      platform.invite(id);
    },
    onCancel: () => {
      lobbyNote = "";
      lobby?.cancel();
    },
    onInstead: () => {
      lobbyNote = "";
      lobby?.cancel();
      toTeams();
    },
    onShare: () => shareLink(),
    onLobbyBack: () => {
      lobby?.cancel();
      showLevels();
      show("menu");
    },
    onAnswer: (yes) => {
      const asked = invitation;
      asks(null);
      if (!asked) return;
      if (!yes) {
        asked.decline();
        return;
      }
      asked.accept();
      toLobby("");
    },
    onGoal: (done) => {
      if (done) chime(2);
      else sound.play("tick", 0.5, 1.3);
    },
    onSound: () => {
      soundOn = switched(soundOn, silent);
      saveSwitch("sound", soundOn);
      switches();
    },
    onMusic: () => {
      musicOn = switched(musicOn, silent);
      saveSwitch("music", musicOn);
      switches();
    },
  },
);
const edges = new Edges(hud.edgeHost, SIZE);
const guide = new TourHud(hud.root, hud.touch, calm, {
  onNext: () => tour?.on(),
  onBack: () => (tour?.turn === Turn.Yours ? tour.watch() : tour?.back()),
  onLesson: (index) => lessonFrom(index),
  onLead: (to) => {
    if (to === Leads.On) carryOn();
    else if (to === Leads.Match) toTeams();
    else toMenu();
  },
  opens: (lesson) => lessonLine(progress, lesson),
});
const news = new NewsPage(hud.root, hud.touch, {
  onTry: (lesson) => toLesson(lesson),
  onClose: () => {
    news.close();
    tellNext();
  },
});
const teams = new TeamsPage(hud.root, {
  onSide: (side) => {
    choosing.turn(side);
    teams.show(choosing);
  },
  onTeam: (team) => {
    if (choosing.pick(team)) chose();
  },
  onSurprise: () => {
    choosing.surprise(Math.random);
    chose();
  },
  onGo: () => begin(),
  onBack: () => toMenu(),
});

const balls = new BallPage(hud.root, {
  onBall: (look) => picked(look),
  onBack: () => toMenu(),
});

const pages = new CupPages(hud.root, calm, {
  onTouch: () => haptics.release(),
  onDraw: (rank, team) => {
    keepCups(started(cups, rank, team, pickSeed()));
    pages.board(cups, null, true);
  },
  onPlay: () => playCup(),
  onLeave: () => {
    keepCups(stopped(cups));
    toShelf();
  },
  onNew: () => toShelf(),
  onMenu: () => toMenu(),
  onLand: (last) => {
    sound.play("tick", last ? 0.7 : 0.5, last ? 1.5 : 1);
    haptics.release();
  },
});

const seasonPage = new SeasonPage(hud.root, calm, {
  onTouch: () => haptics.release(),
  onLook: (stop) => putOn(stop),
  onHop: (last) => {
    sound.play("tick", last ? 0.6 : 0.34, last ? 1.5 : 1.1);
    if (last) haptics.release();
  },
  onHow: () => toGuide(),
  onPlay: () => toTeams(),
  onWeek: () => toWeek(),
  onRanks: () => toRanks(),
  onMenu: () => toMenu(),
});
const weekPage = new WeekPage(hud.root, calm, {
  onTouch: () => haptics.release(),
  onPlay: (level) => playWeek(level),
  onSeason: () => toSeason(),
  onRanks: () => toRanks("cup"),
  onMenu: () => toMenu(),
});
const ranksPage = new RanksPage(hud.root, calm, {
  onTouch: () => haptics.release(),
  onName: async () => {
    const was = ranks.name;
    await ranks.rename();
    return ranks.name !== was;
  },
  onForget: () => ranks.forget(),
  onJoin: () => void ranks.join(),
  // A page that is older than the server is only helped by the newer one.
  onAgain: () => (ranks.state === "old" ? window.location.reload() : void ranks.look()),
  onPlay: (board) => (board === "cup" ? toWeek() : toTeams()),
  onSeason: () => toSeason(),
  onMenu: () => toMenu(),
});
const award = new AwardPage(hud.root, {
  onWear: (stop) => putOn(stop, true),
  onClose: () => {
    award.close();
    tellNext();
  },
});

const story = new StoryPage(hud.root, calm, {
  onSound: (what, step) => storySound(what, step),
  onPlay: () => {
    story.close();
    toTeams();
  },
  onClose: () => {
    story.close();
    haptics.release();
  },
});

/** This page's own address with some of what is asked of it changed, or taken out. */
const address = (changes: Readonly<Record<string, string | null>>): string => pageAddress(window.location.pathname, params, changes);

/** Whether the picture behind this page is not of a match. */
const posed = (page: Screen): boolean => page === "teams" || page === "crown" || page === "ball";

/** Shows a page and hides the others. */
function show(next: Screen): void {
  // The two captains are not in the match behind the other pages, and no more are the winners with their cup. Nobody is to slide over from where they stood.
  if (next !== screen && (posed(next) || posed(screen))) view?.reset();
  // One that is not theirs yet stays on its page.
  if (screen === "ball" && next !== "ball") view?.wear(worn);
  screen = next;
  watch(next === "lobby");
  pace();
  hud.screen(next === "play" ? null : next);
  guide.page(next === "lessons" || next === "ready");
  teams.open(next === "teams");
  balls.open(next === "ball");
  if (next !== "cup") pages.close();
  if (next !== "season") seasonPage.close();
  if (next !== "week") weekPage.close();
  if (next !== "ranks") ranksPage.close();
  story.close();
  if (next === "menu" || next === "lobby" || next === "ready" || next === "cup" || next === "season" || next === "week" || next === "ranks") film(Take.Menu);
  else if (next === "teams") film(Take.Teams);
  else if (next === "crown") film(Take.Crown);
  else if (next === "ball") film(Take.Ball);
  else if (next === "results") {
    film(Take.Winners);
    chime(earned, STARS_DELAY_MS);
    earned = 0;
    window.clearTimeout(newsTimer);
    newsTimer = window.setTimeout(tellNext, NEWS_DELAY_MS);
  }
}

/** The next piece of news on the page after a match, one at a time: a move that has opened, and then what the season has. */
function tellNext(): void {
  if (screen !== "results") return;
  const move = opening;
  opening = null;
  if (move) news.tell(move);
  else {
    const next = awards.shift();
    if (!next) {
      told = true;
      placed();
      return;
    }
    award.tell(next);
  }
  heard.opened();
}

/** Last of all, and whenever the server has said it: where the match has brought this person on the tables. */
function placed(): void {
  if (!place || !told || screen !== "results") return;
  const news = place;
  place = null;
  newsTimer = window.setTimeout(() => {
    if (screen !== "results") return;
    hud.placed(news);
    if (news.up > 0 || news.first) heard.opened();
    haptics.release();
  }, TURN_MS);
}

/** How the last week came out in the league, over the home screen, once. */
function tellMonday(after: number): void {
  window.setTimeout(() => {
    if (screen !== "menu" || !entered || !splash.past) return;
    const next = desk.monday();
    if (!next) return;
    showLevels();
    award.tell(next);
    heard.opened();
  }, after);
}

/** What the camera is to show: the match, or something between matches. */
function film(next: Take): void {
  take = next;
  view?.director.show(next);
  frameUp();
}

/** Tells the camera what the page on show leaves clear. */
function frameUp(): void {
  if (view) hud.clear(view.director.clear);
}

function switches(): void {
  sound.setOn(soundOn, musicOn);
  hud.switches(soundOn, musicOn);
}

/**
 * Who plays for whom, wherever it shows: on the players, round the court, on the scoreboard and in the
 * calls. Resolves once they are all on the court, or to false if others have been asked for since.
 */
function sides(): Promise<boolean> {
  men = squads(clubs, SIZE);
  const own = dressed();
  hud.dress(...bannersFor(clubs, me, own.kit, rival.kit));
  hud.setMe(me);
  hud.names(them);
  caller.sides(me, them);
  return view ? view.setSides(clubs, me, own, rival) : Promise.resolve(false);
}

/** What this person's team has on from the season's track, for the picture. */
function dressed(): Dress {
  return dressFor(clubs[me === 0 ? 0 : 1], desk.wear);
}

function showLevels(): void {
  const ups = LEVELS.map((l) => climbOf(progress, l.id).up);
  hud.levels(levelIndex, ups, homeLine(progress, ups[levelIndex] ?? 0));
  // For as long as there is a match of it to play it is that cup, and otherwise the best of the three.
  hud.cup(cupLine(cups), cups.cup && nextMatch(cups.cup) ? cups.cup.rank : CUPS.length - 1);
  hud.ball(worn, progress.stars, opened(seen, progress.stars) !== null);
  const season = desk.look();
  hud.season(season.division, seasonLine(season), desk.fresh);
}

/** Clears the court for a new match, of either kind. */
function clear(): void {
  window.clearTimeout(resultsTimer);
  window.clearTimeout(newsTimer);
  opening = null;
  awards = [];
  place = null;
  told = false;
  news.close();
  award.close();
  clock.acc = 0;
  lastSecond = lastShotSecond = -1;
  lesson = null;
  caller.reset();
  heard.reset();
  controls.reset();
  hud.teach(null);
}

/** Puts a new match against the computer on the court. Everything from the last one is let go of. */
function put(next: Match, asDemo: boolean, who: Clubs = chosen): void {
  clear();
  if (net) {
    // However an online match comes to be taken off the court, the server is told, so that
    // it never has this person down as playing when they are not.
    if (outcome === "") net.leave();
    hud.notice(null);
    hud.meet(null);
  }
  net = null;
  outcome = "";
  netDown = false;
  tour = null;
  guide.show(false);
  match = next;
  demo = asDemo;
  // Nobody is watching the match behind the menu closely enough to want it again.
  dropReplay();
  replay.follow(asDemo ? null : next, 0);
  me = 0;
  them = COMPUTER;
  clubs = who;
  rival = UNDRESSED;
  inCup = false;
  inWeek = -1;
  playing = null;
  ticket = null;
  counting = null;
  aim(null);
  void sides();
  view?.reset();
}

/** The goals of the match that has just been put on the court, against the computer of this level, or none. */
function aim(level: number | null): void {
  tally = level === null ? null : new Tally(goalsFor(progress.played, SIZE, level));
  hud.goals(tally?.rows ?? null);
}

/** One of the goals or both have come further, by the bits of `moved`. */
function further(t: Tally, moved: number): void {
  if (moved !== 0) hud.goalsMoved(t.rows, moved);
}

/** So many notes going up, one for each star, `first` milliseconds from now. For as long as the same page is up. */
function chime(notes: number, first = 0): void {
  const page = screen;
  for (let i = 0; i < notes; i++) {
    window.setTimeout(() => {
      if (screen !== page) return;
      sound.play("perfect", 0.42, STAR_NOTES[i % STAR_NOTES.length]);
      haptics.release();
    }, first + i * STAR_MS);
  }
}

/** Something is about to be played. Whoever was asking for a match is told this person is busy. */
function busy(): void {
  invitation?.decline();
  asks(null);
  saveText(BEEN_KEY, "1");
  hud.fresh(false);
}

/**
 * A match against the computer that counts. Its rules and its start are made from what a server is told of it, so they
 * cannot be others there. The start is one that the server has handed out, if there is any here.
 */
function against(p: Played, who: Clubs = chosen): void {
  const from = params.has("seed") ? null : ranks.ticket();
  put(new Match(seedOf(p, from?.seed ?? pickSeed()), rulesOf(p)), false, who);
  playing = p;
  ticket = from;
}

/** The match on the court is over and has counted here. The server plays it again, and says where it has brought this person. Nothing waits for that. */
function toTables(board: BoardName, record: Uint8Array): void {
  const from = ticket;
  ticket = null;
  if (!from || !playing) return;
  const ended = match;
  void ranks.send(from, playing, record).then((known) => {
    if (match !== ended) return;
    place = rankNews(known, board);
    placed();
  });
}

function begin(): void {
  uncover();
  busy();
  against(matchAt(progress, SIZE, stepFor(progress, LEVELS, levelIndex), LOOK.venue));
  counting = new Tally(desk.begin(), me);
  aim(levelIndex);
  show("play");
  film(Take.Opening);
}

// ---------------------------------------------------------------- the championship

function keepCups(next: Cups): void {
  cups = next;
  saveText(CUPS_KEY, writeCups(cups));
}

/** To the championship: the one that is on, or how it ended if `was` says how it stood before the last match, or else the shelf. */
function toCup(was: Cup | null = null): void {
  uncover();
  if (net || !demo) put(new Match(pickSeed(), DEMO), true);
  window.clearTimeout(resultsTimer);
  const { cup } = cups;
  if (!cup || (!was && !nextMatch(cup))) {
    toShelf();
    return;
  }
  show("cup");
  if (champion(cup) === cup.team) {
    pages.prize(cups, afterLine(cup), false);
    heard.opened();
  } else pages.board(cups, was, false);
}

/** The cup stands by from the beginning of the final, so that nothing stalls when it is handed over. */
function standBy(): void {
  const { cup } = cups;
  if (cup && inCup && (nextMatch(cup)?.stage === Stage.Final || champion(cup) === cup.team)) view?.bringCup(cup.rank);
}

/** Whether the person's team has just won the championship and there is a cup to hand to them. */
function handsOver(): boolean {
  const { cup } = cups;
  return inCup && !net && cup !== null && champion(cup) === cup.team && (view?.canHandOver ?? false);
}

/** The cup is handed over, at the middle of the hall. Its page is over the picture. */
function toCrown(): void {
  const { cup } = cups;
  if (!cup || !view) return;
  window.clearTimeout(resultsTimer);
  const { score } = match.state;
  podium.bring(clubs, [score[0] ?? 0, score[1] ?? 0], view.director.calm);
  clock.acc = 0;
  show("crown");
  pages.prize(cups, afterLine(cup), true);
  frameUp();
  heard.opened();
}

/** To the shelf, where a cup and a team are picked: the hardest cup that is open, and the team of the last time. */
function toShelf(): void {
  if (!demo) put(new Match(pickSeed(), DEMO), true);
  show("cup");
  let rank = CUPS.length - 1;
  while (rank > 0 && !isOpen(cups, rank)) rank--;
  pages.shelf(cups, rank, cups.cup?.team ?? chosen[0]);
}

/**
 * On to the next match of it. Each is on the court of its day, and a court is a page of its own: this one is
 * left for that, unless the championship would be forgotten on the way there.
 */
function playCup(): void {
  const next = cups.cup && nextMatch(cups.cup);
  if (!next) return;
  const court = courtOf(next.round);
  if (SIZE !== 5 || (court !== LOOK.venue && lasts(CUPS_KEY))) window.location.assign(address({ cup: "1", court, seed: null, size: null }));
  else beginCup();
}

function beginCup(): void {
  const { cup } = cups;
  const next = cup && nextMatch(cup);
  const who = cup && clubsOf(cup);
  if (!cup || !next || !who) return;
  uncover();
  busy();
  against(matchAt(progress, SIZE, stepOf(cups), LOOK.venue), who);
  inCup = true;
  counting = new Tally(desk.begin(), me);
  aim(cup.rank);
  standBy();
  show("play");
  film(Take.Opening);
  hud.call({ side: Side.Both, points: 0, word: matchName(next), note: CUP_LABELS[cup.rank] ?? "", long: true, big: false });
}

// ---------------------------------------------------------------- the season

/** To the page of the season. The guide to it opens by itself the first time. */
function toSeason(tab: SeasonTab = desk.newLook ? "track" : "today"): void {
  uncover();
  if (net || !demo) put(new Match(pickSeed(), DEMO), true);
  window.clearTimeout(resultsTimer);
  desk.look();
  show("season");
  seasonPage.show(seasonView(), tab);
  desk.seen();
  if (desk.guideDue) toGuide();
}

function seasonView(): SeasonView {
  return { desk, progress, cups, ball: worn.id, now: now(), where: where() };
}

/** What the way to the tables says. */
const where = (): string => (ranks.there ? whereLine(ranks.on ? ranks.standing.week : null, ranks.country) : "");

/** To the tables. They are asked for as the page comes up, and what was known before is shown until they are here. */
function toRanks(board: BoardName = "week"): void {
  uncover();
  if (net || !demo) put(new Match(pickSeed(), DEMO), true);
  window.clearTimeout(resultsTimer);
  show("ranks");
  ranksPage.show(ranksView(), board);
  void ranks.look();
}

const ranksView = (): RanksView => ({ ranks, day: dayOf(now()) });

/** The server of the tables has said something. */
function ranked(): void {
  if (ranksPage.open) ranksPage.refresh(ranksView());
  if (seasonPage.open) seasonPage.placed(where());
}

/** To the pictures that show how a season goes. They cover the whole page, and the match behind them stands still. */
function toGuide(): void {
  desk.guided();
  const season = desk.look();
  story.show({ season, own: chosen[0], told: desk.rewards !== "hidden", test: desk.rewards === "test", rows: rewardRows(season, progress, cups) }, desk.rewards);
}

/** What is heard in those pictures: the game's own sounds, and a note higher each time something opens. */
function storySound(what: StorySound, step: number): void {
  if (what === "open") sound.play("perfect", 0.34, STAR_NOTES[step % STAR_NOTES.length]);
  else if (what === "land") sound.play("floor", 0.5, 1.1);
  else if (what === "stamp") sound.play("slap", 0.5, 0.8);
  else if (what === "coin") sound.play("perfect", 0.5, 1.5);
  else if (what === "swish") sound.play("net", 0.7);
  else if (what === "cheer") sound.play(LOOK.venue === "arena" ? "cheer" : "few", 0.5);
  else if (what === "whoosh") sound.play("whoosh", 0.3);
  else sound.play("tick", 0.4, 1.3);
}

/** A look that is open has been pressed: it goes on, or comes off again. `only` puts it on, whatever they have on. */
function putOn(stop: Stop, only = false): void {
  const ball = ballOf(stop.id);
  if (ball) wear(worn.id === ball.id && !only ? lookOf("") : ball);
  else if (!only || !wearing(desk.wear, stop)) desk.press(stop);
  if (!ball) {
    void sides();
    tellSide();
  }
  heard.opened();
  haptics.make();
  if (seasonPage.open) seasonPage.refresh(seasonView());
}

/** Who plays in one of the three matches of the Weekly Cup. */
function weekClubs(at: number): Clubs {
  const m = matchesOf(desk.season.week, chosen[0])[at];
  return m ? [chosen[0], m.rival] : chosen;
}

/** To the page of the Weekly Cup. `at` is the match that is picked on it, or the next one to win. */
function toWeek(at = -1): void {
  uncover();
  if (net || !demo) put(new Match(pickSeed(), DEMO), true);
  window.clearTimeout(resultsTimer);
  desk.look();
  show("week");
  weekPage.show(desk, chosen[0], at, ranks.there);
}

/** On to one of them. All three are on the court of the week, and a court is a page of its own: this one is left for that, unless the phone keeps nothing. */
function playWeek(at: number): void {
  const court = courtOfWeek(desk.look().week);
  desk.save();
  if (SIZE !== 5 || (court !== LOOK.venue && lasts(SEASON_KEY))) window.location.assign(address({ week: String(at + 1), court, seed: null, size: null }));
  else beginWeek(at);
}

function beginWeek(at: number): void {
  const goals = desk.begin();
  const m = matchesOf(desk.season.week, chosen[0])[at];
  if (!m) return;
  uncover();
  busy();
  against({ week: desk.season.week, cup: at }, weekClubs(at));
  inWeek = at;
  counting = new Tally(goals, me);
  aim(m.level);
  show("play");
  film(Take.Opening);
  hud.call({ side: Side.Both, points: 0, word: weekLevel(at), note: LABELS.weeklyCup, long: true, big: false });
}

/** What the match on the court has done for the season, for the page at its end. */
function forSeason(won: boolean, s: MatchState): SeasonNews | undefined {
  const score = [s.score[me] ?? 0, s.score[1 - me] ?? 0] as const;
  const rows = counting?.rows;
  const changes = (net ? net.session.sure.record : match.record).count(me);
  const what = playing ? kindOf(playing) : { level: -1, size: SIZE, court: LOOK.venue, cup: -1 };
  const done = desk.finish({ ...what, won, score }, [rows?.[0].have ?? 0, rows?.[1].have ?? 0], changes);
  if (!done) return undefined;
  const { was, after, news: told, boosted } = done;
  // Two pages at most after one match, with the one for a new move.
  awards = told.slice(0, opening ? 1 : 2);
  const { season } = after;
  return { division: season.division, points: after.gains.reduce((sum, g) => sum + g.points, 0), bar: barOf(season.number, was.number === season.number ? was.points : 0, season.points), note: gainLine(after, boosted) };
}

/** A match of the Weekly Cup is over. */
function finishWeek(won: boolean, s: MatchState): void {
  const after = counted(progress);
  const stars = gather(after.progress, won);
  opening = after.move;
  const season = forSeason(won, s);
  const cup = { picture: WEEKLY_FILE, name: `${LABELS.weeklyCup}, ${weekLevel(inWeek)}`, note: weekCupLine(desk.season) };
  result(won, s.score, { ...(stars ? { stars } : {}), ...(season ? { season } : {}), cup });
  const inputs = encodeRecord(match.record);
  if (season) toTables("cup", inputs);
  void platform.submitMatch({ mode: `week-${desk.season.week}-${inWeek + 1}`, seed: s.seed, ticks: s.tick, inputs, score: [...s.score] });
}

/** To the page where the teams of a match against the computer are chosen. The match behind it waits. */
function toTeams(): void {
  uncover();
  if (net || !demo) put(new Match(pickSeed(), DEMO), true);
  window.clearTimeout(resultsTimer);
  clock.acc = 0;
  choosing.clubs = chosen;
  choosing.turn(0);
  stage.bring(chosen);
  show("teams");
  teams.show(choosing);
}

/** To the page where the ball is picked. It hangs over the middle of the court, and the match behind it waits. */
function toBall(): void {
  uncover();
  if (net || !demo) put(new Match(pickSeed(), DEMO), true);
  window.clearTimeout(resultsTimer);
  clock.acc = 0;
  looking = worn;
  shelf.bring(chosen, calm);
  show("ball");
  balls.show({ look: looking, worn, stars: progress.stars, seen, owned: owned(desk.look()) });
  // What is new is marked for as long as the page is up, and not the next time.
  saveText(SEEN_KEY, String(progress.stars));
}

/** This is the ball from now on, in every kind of match and the next time as well. */
function wear(look: Look): void {
  worn = look;
  saveLook(look);
  view?.wear(look);
}

/** One of the balls has been pressed. One that is open is put on, and goes off round to show its trail. Any other can be looked at. */
function picked(look: Look): void {
  if (look !== looking) shelf.turn();
  looking = look;
  if (look.stars <= progress.stars) {
    wear(look);
    shelf.send();
    heard.opened();
    haptics.make();
  } else {
    view?.wear(look);
    sound.play("tick", 0.5, 0.8);
  }
  balls.show({ look, worn, stars: progress.stars, seen, owned: owned(desk.season) });
}

/** Runs the ball that is looked at on by one frame. */
function playShelf(v: MatchView, frameMs: number): void {
  const { events, state } = shelf;
  for (let i = advanceClock(clock, frameMs); i > 0; i--) shelf.step();
  for (let k = 0; k < events.count; k++) {
    const e = events.items[k];
    if (e) v.showOff(e, state);
  }
  events.count = 0;
}

/** The match server is told whose shirt this person plays in and what they have put on: whoever they meet online sees it. */
function tellSide(): void {
  link?.wear(chosen[0], desk.wear);
}

/** What has been picked counts from now on. It is there the next time as well. */
function keep(): void {
  chosen = clubs = choosing.clubs;
  saveClubs(chosen);
  tellSide();
  haptics.release();
}

/** A team has been picked, or both have. Whoever plays for it comes on and is made much of. */
function chose(): void {
  const was = clubs;
  keep();
  teams.show(choosing);
  const fresh = ([0, 1] as const).filter((side) => chosen[side] !== was[side]);
  heard.hailed(fresh[0] === 0);
  void sides().then((on) => {
    if (!on || screen !== "teams") return;
    stage.bring(clubs);
    for (const side of fresh) {
      stage.greet(side);
      const captain = stage.state.players[stage.captains[side]];
      if (captain) view?.hail(side, captain.x, captain.z);
    }
  });
}

/** Runs the two captains on by one frame. */
function playStage(v: MatchView, frameMs: number): void {
  const { events, state } = stage;
  stage.stand(v.director.apart);
  for (let i = advanceClock(clock, frameMs); i > 0; i--) stage.step();
  for (let k = 0; k < events.count; k++) {
    const e = events.items[k];
    if (!e) continue;
    v.onEvent(e, state);
    heard.waiting(e);
  }
  events.count = 0;
}

/** Runs the handing over of the cup on by one frame. */
function playPodium(v: MatchView, frameMs: number): void {
  const { events, state } = podium;
  for (let i = advanceClock(clock, frameMs); i > 0; i--) podium.step();
  for (let k = 0; k < events.count; k++) {
    const e = events.items[k];
    if (e) v.onEvent(e, state);
    haptics.make();
  }
  events.count = 0;
  v.hold(podium.hero, podium.up(clock.alpha));
}

function toMenu(): void {
  uncover();
  if (screen === "ball") seen = progress.stars;
  put(new Match(pickSeed(), DEMO), true);
  showLevels();
  show("menu");
  tellMonday(MONDAY_MS);
  greet();
}

/** The server of the tables hears that the game is open, if it is time for that. Not in the middle of a match. */
function greet(): void {
  if (entered && !document.hidden && screen !== "play") void ranks.greet();
}

/** There is no stopping an online match: the same screen asks whether to leave it. */
function pause(): void {
  if (tour) {
    if (screen !== "play" || curtain.busy) return;
    listed(tour, Page.List);
    return;
  }
  if (screen !== "play" || (net ? outcome !== "" || net.session.over : match.state.phase === MatchPhase.Over)) return;
  if (replay.on) {
    dropReplay();
    view?.reset();
    film(Take.Play);
  }
  controls.reset();
  hud.pausing(net !== null);
  show("paused");
}

// ---------------------------------------------------------------- the Demo

/** The band goes over the picture with `word` on it, and `change` is done where nobody can see it. */
function cover(word: string, change: () => void): void {
  if (curtain.busy) return;
  under = change;
  hud.sign(word);
  curtain.close(word === "" ? 0 : SIGN_S);
  if (!calm) sound.play("whoosh", word === "" ? 0.3 : 0.5);
}

/** The band is gone at once, and whatever was to happen under it does not. A replay uses it too, with no word on it. */
function uncover(): void {
  under = null;
  curtain.drop();
  hud.wipe(0);
  hud.sign("");
}

/** One frame of the band. */
function drawCover(dt: number): void {
  if (curtain.update(dt)) {
    const change = under;
    under = null;
    change?.();
  }
  hud.wipe(curtain.value);
}

/** The list of lessons, over the one that is on the court. */
function listed(t: Tour, page: Page): void {
  controls.reset();
  guide.list(t, page);
  show("lessons");
}

/** From that list back to the court. */
function carryOn(): void {
  const sign = tour?.carryOn() ?? "";
  if (sign === "" || curtain.busy) show("play");
  else cover(sign, () => show("play"));
}

/**
 * To a lesson by its name, or to the first of them. They are given on the big court: from the others that is a page
 * away. Whoever comes for one of the new moves has come for that one, and goes back to the game after it.
 */
function toLesson(id: string): void {
  const index = Math.max(0, STEPS.findIndex((step) => step.id === id));
  if (SIZE === 5) lessonFrom(index, STEPS[index]?.part === Part.Moves);
  else window.location.assign(address({ tour: id === "" ? "1" : id, seed: null, size: null }));
}

/** To a lesson, from anywhere: from the home screen, from the list, or from the end. Straight there: it has its name on it. */
function lessonFrom(index: number, alone = false): void {
  cover("", () => {
    busy();
    lessons ??= new Tour(calm);
    lessons.go(index, alone);
    put(lessons.match, false);
    // Nothing in here is worth seeing twice.
    replay.follow(null, 0);
    tour = lessons;
    guide.show(true);
    newScene();
    show("play");
    film(Take.Play);
  });
}

/** The floor has been set afresh, and nobody slides over from where they were. */
function newScene(): void {
  if (!tour) return;
  clock.acc = 0;
  heard.reset();
  controls.reset();
  hud.hush();
  view?.reset();
}

/** Past the last lesson: how it went, and what to do next. */
function endTour(): void {
  const done = tour;
  put(new Match(pickSeed(), DEMO), true);
  if (done) guide.list(done, restPage(done));
  show("ready");
}

/** Runs the Demo on by one frame. */
function playTour(t: Tour, frameMs: number, dt: number): void {
  // Not over the list of lessons: somebody there may be about to pick another one.
  if (t.leaving && !curtain.busy && screen === "play") {
    cover(t.sign, () => {
      t.change();
      if (t.over) endTour();
      else {
        newScene();
        // They know enough to play, and there is more: it is for them to say.
        if (t.rests) listed(t, restPage(t));
      }
    });
  }
  const still = screen !== "play" || curtain.covers;
  const { scene: was } = t;
  if (!still) t.flow(dt, pad.down, pad.stickX !== 0 || pad.stickZ !== 0);
  if (t.rewinding && !rewound) {
    hud.hush();
    sound.play("whoosh", 0.24, 1.25);
  }
  rewound = t.rewinding;
  if (t.scene !== was) {
    // Everybody is back in their places, and off it goes from there.
    clock.acc = 0;
    if (calm) newScene();
  }
  const steps = still ? 0 : advanceClock(clock, frameMs * t.pace);
  const { events, state } = match;
  for (let i = 0; i < steps; i++) {
    const { reached } = t;
    t.run((lastCommand = pad.command(state.tick)));
    // A light that has been run to answers at once: that was right, and there is the next one.
    if (t.reached > reached) {
      sound.play("tick", 0.55, 1.5);
      haptics.release();
    }
    for (let k = 0; k < events.count; k++) {
      const e = events.items[k];
      if (!e) continue;
      onSound(e, state);
      // What the rules are about is called as in a match. The rest is only heard.
      if (t.step?.board) onCall(e, state);
      else heard.called(e, state);
    }
    events.count = 0;
  }
}

/** Puts the hands where they belong, once it is known where everything is on the screen. */
function pointTour(t: Tour, dt: number): void {
  pointAt(t, pointing);
  const own = t.turn === Turn.Yours && !t.rewinding;
  if (t.turn === Turn.Watch || t.rewinding) {
    hud.pressed(pointing.down);
    if (pointing.tap) hud.tapped();
  }
  const way = attackSign(match.state.offence) * STICK_MAX;
  steering.right = own ? -pad.stickX / way : 0;
  steering.up = own ? pad.stickZ / way : 0;
  guide.hands(pointing, placeOf, dt, steering);
  guide.names(t, nameOver);
}

/** How far over somebody's head their name is, or under it to be below their feet, and over the floor that of the ring. */
const OVER_HEAD = 0.62;
const UNDER_FEET = 2.3;
const OVER_BOARD = 4.15;

/** Where a name on the court belongs: over the person's own player, under the one across from them, and over the board. */
function nameOver(point: Point, out: Spot): boolean {
  if (!view) return false;
  const s = match.state;
  if (point === Point.Ring) return view.place(0, OVER_BOARD, attackSign(s.offence) * HOOP_Z, out);
  return view.spot(s.control[point === Point.Me ? 0 : 1] ?? 0, point === Point.Me ? -OVER_HEAD : UNDER_FEET, out);
}

/** Beside a player and not on top of them, in CSS pixels, and just under the ring. */
const BESIDE = 19;
const UNDER_RING = 9;
/** Under a number on the board, so that the hand is not over the one beside it. */
const UNDER_BOARD = 9;

function placeOf(point: Point, out: Spot): boolean {
  if (!view) return false;
  const s = match.state;
  switch (point) {
    case Point.Me:
    case Point.Rival:
      if (!view.spot(s.control[point === Point.Me ? 0 : 1] ?? 0, 0.62, out)) return false;
      out.x += BESIDE;
      return true;
    case Point.Ring:
      if (!view.place(0, RIM_HEIGHT, attackSign(s.offence) * HOOP_Z, out)) return false;
      out.x += UNDER_RING;
      out.y += UNDER_RING;
      return true;
    case Point.Light:
      return view.place(lightAt.x, 0, lightAt.z, out);
    case Point.Second:
      return hud.at("second", 0.5, 0.88, out);
    case Point.Ours:
      return underBoard("plateMe", out);
    case Point.Theirs:
      return underBoard("plateThem", out);
    case Point.Clock:
      return underBoard("clock", out);
    case Point.ShotClock:
      return underBoard("shot", out);
    case Point.Fouls:
      return underBoard("foulsMe", out);
    default:
      return hud.at("main", 0.5, 0.8, out);
  }
}

function underBoard(id: Parameters<typeof hud.at>[0], out: Spot): boolean {
  if (!hud.at(id, 0.5, 1, out)) return false;
  out.y += UNDER_BOARD;
  return true;
}

const debug = debugOn ? new DebugOverlay(host, latencyMs, () => view?.simulateContextLoss()) : null;
const sample = { calls: 0, triangles: 0, pixelRatio: 0, width: 0, height: 0, tick: 0, gpu: "" };
let byHand = false;
if (debugOn) {
  // Read-only windows into the match for test scripts, in debug mode only. Against another person the game as it is given out
  // shows nothing of who is where: that would be half the work done for somebody who wants a script to play for them.
  const shut = (): boolean => net !== null && !import.meta.env.DEV;
  Object.defineProperty(window, "blockcourt", { get: () => (shut() ? null : current()) });
  // The picture itself, for a test script that wants to look closer than the match camera does.
  Object.defineProperty(window, "blockcourtView", { get: () => (shut() ? null : view) });
  Object.defineProperty(window, "blockcourtReplay", { get: () => (shut() ? null : replay) });
  Object.defineProperty(window, "blockcourtTour", { get: () => tour });
  Object.defineProperty(window, "blockcourtNews", { get: () => news });
  Object.defineProperty(window, "blockcourtCup", { get: () => pages });
  Object.defineProperty(window, "blockcourtStory", { get: () => story });
  Object.defineProperty(window, "blockcourtOnline", {
    get: () =>
      net && link
        ? {
            me,
            names: net.names,
            tick: net.session.state.tick,
            sure: net.session.sure.state.tick,
            present: net.present,
            alpha: net.alpha,
            picture: shut() ? null : net.picture,
            rtt: link.rtt,
            away: net.session.sure.state.away,
            broken: net.session.broken,
            outcome,
          }
        : null,
  });
  // A hidden tab draws about once a second. This lets a test script run frames by hand:
  // from the first call the game only moves when told to, and a negative count hands it back.
  Object.defineProperty(window, "blockcourtAdvance", {
    value: (frames: number, ms = 1000 / 60) => {
      byHand = frames >= 0;
      for (let i = 0; i < frames; i++) draw((lastTime < 0 ? performance.now() : lastTime) + ms);
      // Back on the real clock, so the next touch or key is timed against now.
      lastTime = performance.now();
      return current().tick;
    },
  });
}

/** The match is over and its result stands. */
function finish(): void {
  const s = net ? net.session.sure.state : match.state;
  const won = s.winner === me;
  if (net) {
    const season = forSeason(won, s);
    result(won, s.score, { why: whyWon(won, s.score, me, otherName, s.away), ...(season ? { season } : {}) });
    return;
  }
  if (inCup) {
    finishCup(won, s);
    return;
  }
  if (inWeek >= 0) {
    finishWeek(won, s);
    return;
  }
  const level = LEVELS[levelIndex];
  const after = finished(progress, LEVELS, levelIndex, won);
  const stars = gather(after.progress, won);
  opening = after.move;
  const climb: ClimbNews | undefined = level && {
    level: levelIndex,
    name: level.name,
    up: climbOf(progress, level.id).up,
    fresh: after.climbed,
    note: climbLine(after, LEVELS, levelIndex, won),
  };
  const season = forSeason(won, s);
  result(won, s.score, { ...(climb ? { climb } : {}), ...(stars ? { stars } : {}), ...(season ? { season } : {}) });
  const inputs = encodeRecord(match.record);
  if (season) toTables("week", inputs);
  void platform.submitMatch({ mode: level?.id ?? "", seed: s.seed, ticks: s.tick, inputs, score: [...s.score] });
}

/** Keeps how this person stands after a match against the computer, with the stars it brought: one for winning and one for each goal. */
function gather(next: Progress, won: boolean): StarNews | null {
  const before = next.stars;
  earned = (won ? 1 : 0) + (tally?.won ?? 0);
  progress = starred(next, earned);
  saveText(PROGRESS_KEY, writeProgress(progress));
  return tally && { goals: tally.rows, before, after: progress.stars };
}

/** A match of the championship is over, and with it everything else that was played that day. */
function finishCup(won: boolean, s: MatchState): void {
  const { cup } = cups;
  const f = cup && nextMatch(cup);
  if (!cup || !f) return;
  cupWas = cup;
  keepCups(took(cups, [s.score[0] ?? 0, s.score[1] ?? 0]));
  const after = counted(progress);
  const stars = gather(after.progress, won);
  opening = after.move;
  const season = forSeason(won, s);
  const news = { picture: cupFile(cup.rank), name: `${CUP_LABELS[cup.rank]}, ${matchName(f)}`, note: cups.cup ? afterLine(cups.cup) : "" };
  result(won, s.score, { ...(stars ? { stars } : {}), ...(season ? { season } : {}), cup: news });
  const inputs = encodeRecord(match.record);
  if (season) toTables("week", inputs);
  void platform.submitMatch({ mode: `cup-${CUPS[cup.rank]}`, seed: s.seed, ticks: s.tick, inputs, score: [...s.score] });
}

/** Fills in the results and, after a beat to see the last ball land, shows them. */
function result(won: boolean, score: readonly number[], said: { verdict?: string; why?: string; climb?: ClimbNews; cup?: CupNews; stars?: StarNews; season?: SeasonNews } = {}): void {
  const s = net ? net.session.sure.state : match.state;
  hud.results({ won, score, stats: s.stats, me, teams: s.size > 1, them: net ? otherName : COMPUTER, online: net !== null, ...said });
  const ended = net ?? match;
  window.clearTimeout(resultsTimer);
  resultsTimer = window.setTimeout(() => {
    // The basket that won it is shown again first.
    if ((net ?? match) === ended && !again()) show("results");
  }, RESULTS_DELAY_MS);
}

// ---------------------------------------------------------------- replays

/** Shows the last thing worth seeing twice, if there is one. Not for somebody who has asked for less motion. */
function again(): boolean {
  if (!view || view.director.calm || net || demo || screen !== "play" || !replay.roll()) return false;
  heard.wipe();
  return true;
}

/** Whatever there is of a replay is gone at once, for when something else takes the screen. */
function dropReplay(): void {
  replay.end();
  hud.replaying(false);
  hud.wipe(0);
}

function onReplay(e: SimEvent, s: MatchState): void {
  view?.onReplay(e, s);
  heard.replayed(e, s);
}

/** One frame of a replay: the wipe over it, and what is under the wipe when it covers everything. */
function playAgain(v: MatchView, dt: number): void {
  const clear = replay.cover === 0;
  replay.update(dt, onReplay);
  // The second wipe is on its way.
  if (clear && replay.showing && replay.cover > 0) heard.wipe();
  hud.wipe(replay.cover);
  if (!replay.cut) return;
  hud.replaying(replay.showing);
  if (replay.showing) {
    v.roll(replay.play, match.state.players[replay.play.by]?.team ?? 0);
    replay.scout((s) => v.director.scout(s));
    return;
  }
  v.reset();
  if (match.state.phase === MatchPhase.Over) show("results");
  else film(Take.Play);
}

/** Against the computer every step is final at once, so a thing is heard and called together. */
function onEvent(e: SimEvent): void {
  const s = match.state;
  if (demo) {
    view?.onEvent(e, s);
    if (e.type === EventType.Score && screen === "menu") hud.basket();
    // Nobody is playing. When it ends, another begins.
    if (e.type === EventType.Over) {
      window.clearTimeout(resultsTimer);
      resultsTimer = window.setTimeout(() => {
        if (demo && !net) put(new Match(pickSeed(), DEMO), true);
      }, 2500);
    }
    return;
  }
  // Before the match is called over: a basket on the buzzer counts.
  if (tally) further(tally, tally.onEvent(e, s) | tally.look(s));
  counting?.onEvent(e, s);
  counting?.look(s);
  onSound(e, s);
  onCall(e, s);
}

/**
 * What is heard and felt the moment it is seen. Online this is the match as the phone shows
 * it, which may yet be taken back by a step or two: a bounce heard twice is no harm.
 */
function onSound(e: SimEvent, s: MatchState): void {
  view?.onEvent(e, s);
  heard.shown(e, s, me);
  if (e.type === EventType.Score) {
    if (s.last.team === me) haptics.make();
    return;
  }
  if (e.type !== EventType.Release) return;
  const by = s.players[e.by];
  if (!by || by.team !== me) return;
  gradeSlot = e.by;
  hud.released(e.strength as Grade);
  view?.released(e.strength, s.last.error);
  if (e.strength === Grade.Perfect) {
    sound.play("perfect", 0.5);
    haptics.perfect();
  } else haptics.release();
  debug?.release(s.last.error, commandLag(lastCommand));
}

/** What is announced: the score, the whistle and what it was for. Online only what is final is announced. */
function onCall(e: SimEvent, s: MatchState): void {
  const call = caller.call(e, s);
  if (call) hud.call(call);
  // One whistle for a foul on a shot, though it is called again once the shot has come down.
  if (!caller.again) heard.called(e, s);
  if (e.type === EventType.Foul && e.strength >= 0 && s.last.team !== me) haptics.release();
  // An online match is finished where its last step is known to be final, not here.
  if (e.type === EventType.Over && !net) finish();
}

/** The last seconds of a half and of a shot clock are counted out loud. */
function tickClocks(): void {
  const s = current();
  if (demo || tour || s.phase !== MatchPhase.Live) return;
  const second = Math.ceil(s.clock / SIM_HZ);
  if (second !== lastSecond) {
    lastSecond = second;
    if (s.half <= 2 && second > 0 && second <= 5) sound.play("tick", 0.5);
  }
  const shot = Math.ceil(s.shotClock / SIM_HZ);
  if (shot !== lastShotSecond) {
    lastShotSecond = shot;
    if (shot > 0 && shot <= 3 && s.ballMode === BallMode.Held) sound.play("tick", 0.3, 1.25);
  }
}

// ---------------------------------------------------------------- playing another person

const netHooks = {
  shown: onSound,
  sure: onCall,
  stepped: (s: MatchState): void => {
    lesson = coach.watch(s, me);
  },
};

/** What the thumbs are doing at a step, for the online match to send. */
const thumbs = (tick: number): number => (lastCommand = pad.command(tick));

const inviteLink = (code: string): string => invitationLink(window.location.origin, window.location.pathname, code);

/** The names of who is online are asked for only while the screen is open that shows them. */
function watch(on: boolean): void {
  if (on === watching) return;
  watching = on;
  if (!on) unwatch();
  else {
    unwatch = platform.watchOnline((players) => {
      online = players;
      refreshLobby();
    });
  }
}

/** The match server is asked the time often while a match is on or waited for. Against the computer, nothing here needs it. */
function pace(): void {
  link?.pace(screen === "lobby" || net !== null || (lobby !== null && lobby.waiting !== ""));
}

/** Writes the online screen again. Called when something on it has changed. */
function refreshLobby(): void {
  if (!lobby) return;
  pace();
  // This page was opened from an invitation's link. Take it up as soon as the server knows this phone.
  if (linkCode !== "" && lobby.connected) {
    const code = linkCode;
    linkCode = "";
    lobby.join(code);
    return;
  }
  if (lobby.waiting !== "quick" && lobby.waiting !== "ask") {
    window.clearTimeout(lateTimer);
    lateTimer = 0;
    late = false;
  } else if (lateTimer === 0) {
    lateTimer = window.setTimeout(() => {
      late = true;
      refreshLobby();
    }, LATE_MS);
  }
  const gone = !lobby.here && !lobby.crowded && link?.gone === true;
  hud.onlineButton(true, onlineLine(lobby.here, lobby.others, lobby.crowded, gone));
  hud.lobby({
    connected: lobby.here,
    name: lobby.me?.name ?? "",
    club: chosen[0],
    waiting: lobby.waiting,
    asked: askedName,
    held: lobby.heldBy,
    link: lobby.code === "" ? "" : inviteLink(lobby.code),
    late,
    full: lobby.crowded && !lobby.here,
    gone,
    canShare: typeof navigator.share === "function",
    note: lobby.refused !== "" ? lobby.refused : lobbyNote,
    players: online,
  });
}

/** To the online screen, with the computer playing itself behind it. */
function toLobby(note: string): void {
  if (!lobby) {
    toMenu();
    return;
  }
  if (net || !demo) put(new Match(pickSeed(), DEMO), true);
  lobbyNote = note;
  refreshLobby();
  show("lobby");
}

/** Hands the invitation's link to another app where the device can, and copies it where it cannot. */
function shareLink(): void {
  const code = lobby?.code ?? "";
  if (code === "") return;
  const url = inviteLink(code);
  const say = (text: string): void => {
    lobbyNote = text;
    refreshLobby();
  };
  if (typeof navigator.share === "function") {
    // Closing the share sheet without sending is not a fault.
    navigator.share({ title: "BlockCourt", text: "Play me at five a side", url }).catch(() => {});
    return;
  }
  void copyText(url).then((done) => say(done ? "Link copied" : "Press and hold the link to copy it"));
}

/** A match with another person begins, or goes on for a phone that has come back to it. */
function startOnline(m: Start): void {
  if (!link) return;
  let next: NetMatch;
  try {
    next = new NetMatch(m, link, netHooks);
  } catch (err) {
    // A kind of match this build does not know. The computer plays this person's part.
    console.error(err);
    link.say({ t: "leave" });
    return;
  }
  uncover();
  clear();
  tour = null;
  guide.show(false);
  net = next;
  outcome = "";
  netDown = false;
  demo = false;
  me = next.me;
  clubs = m.clubs;
  rival = dressFor(clubs[me === 0 ? 1 : 0], m.wears[me === 0 ? 1 : 0]);
  otherName = next.names[1 - me] ?? "";
  them = otherName;
  otherAway = false;
  countdown = -1;
  asks(null);
  void sides();
  view?.reset();
  // An online match cannot wait for a replay.
  dropReplay();
  replay.follow(null, me);
  show("play");
  // Somebody who comes back to a match half way through goes straight to it.
  film(m.resume ? Take.Play : Take.Opening);
}

function onServer(m: ServerMessage): void {
  if (!lobby) return;
  const known = m.t === "welcome" && m.id === lobby.me?.id;
  if (lobby.take(m)) {
    if (m.t === "welcome" && !m.match && net && outcome === "") toLobby(matchLost(known, Date.now() - downAt));
    return;
  }
  if (m.t === "start") {
    startOnline(m);
    return;
  }
  const word = outcome === "" ? net?.word(m) : null;
  if (!net || !word) return;
  if (word.t === "void") {
    outcome = "void";
    result(false, net.session.sure.state.score, { verdict: CALLS.none, why: word.why });
  } else {
    // The server has the result before this phone reached the end: it was away for the last of it.
    outcome = "over";
    const won = word.winner === me;
    result(won, word.score, { why: whyWon(won, word.score, me, otherName) });
  }
}

function onInvitation(asked: Invitation): void {
  // In the middle of a match is no time to be asked into another.
  if (screen === "play" || screen === "paused" || screen === "lessons") {
    asked.decline();
    return;
  }
  invitation?.decline();
  asks(asked);
}

/** Somebody asks this person to a match, or nobody does any more. The guide to the season waits while they make up their mind. */
function asks(who: Invitation | null): void {
  invitation = who;
  hud.asking(who?.from ?? null);
  story.hold(who !== null);
}

/** One line over the court about the connection, or null for none. Until the match starts it counts down to it. */
function netStatus(at: number): string | null {
  if (!net || !link || outcome !== "") return null;
  const trouble = lineTrouble(netDown, link.rtt >= 0, net.session.catching, net.present - net.session.state.tick);
  if (trouble !== null) return trouble;
  const n = Math.max(0, Math.ceil(-net.tickAt(at) / SIM_HZ));
  if (n !== countdown) {
    countdown = n;
    hud.meet(n > 0 ? n : null);
    if (n > 0) sound.play("tick", 0.8);
  }
  return null;
}

/** Runs the online match on to the present, which is when this picture is due and not when the browser got round to it, and sees to what has changed around it. */
function playOnline(n: NetMatch, at: number): void {
  n.advance(at, thumbs);
  netAcc = n.alpha * STEP_MS;
  const session = n.session;
  // The other person: there, or away with the computer in their place and named as such.
  const away = session.sure.state.away[1 - me] === true;
  if (away !== otherAway && !session.catching) {
    otherAway = away;
    them = away ? COMPUTER : otherName;
    void sides();
    if (outcome === "" && !session.over) {
      hud.call({ side: Side.Theirs, points: 0, word: otherName, note: away ? "Away. The computer plays on" : "Back in the match", long: true, big: false });
    }
  }
  if (session.over && outcome === "") {
    outcome = "over";
    finish();
  }
  hud.notice(netStatus(at));
}

/** Arrows at the edges of the picture: for the person's own player, and for the team-mates while there is a pass to make. */
function pointOut(s: MatchState, dt: number): void {
  if (!view) return;
  const mine = s.control[me] ?? -1;
  let n = 0;
  if (mine >= 0) edgeSlots[n++] = mine;
  if (s.phase === MatchPhase.Live && s.ballMode === BallMode.Held && s.holder === mine) {
    for (let i = me * s.size; i < (me + 1) * s.size; i++) if (i !== mine) edgeSlots[n++] = i;
  }
  edges.update(view, edgeSlots, n, mine, numberOf, view.aim, dt);
}

/** What there is to hear: an online match goes on behind the question of whether to leave it. */
function scene(): Scene {
  if (demo) return "menu";
  if (replay.showing) return "replay";
  if (screen === "results" || screen === "crown") return "after";
  return (screen === "paused" && !net) || screen === "lessons" ? "paused" : "play";
}

/** Somebody has flicked for a move they have not got yet: they are told when it opens. */
function closed(c: number): void {
  const flick = commandSwipe(c);
  if (flick !== 1 && flick !== -1) return;
  const s = match.state;
  const p = s.players[mine()];
  if (!p || s.phase !== MatchPhase.Live || s.holder !== mine()) return;
  const move = commandMove(c);
  const bit = move === Move.Back ? Open.StepBack : move === Move.Spin ? Open.Spin : 0;
  if (bit === 0 || ((s.open[me] ?? 0) & bit) !== 0) return;
  const line = closedLine(progress, bit);
  if (line !== "") hud.tell(line);
}

function frame(now: number): void {
  rafId = requestAnimationFrame(frame);
  if (!byHand) draw(now);
}

function draw(now: number): void {
  if (!view) return;
  const frameMs = lastTime < 0 ? 0 : Math.max(0, now - lastTime);
  lastTime = now;
  const dt = Math.min(frameMs, 100) / 1000;

  controls.poll(now);
  // The guide covers the whole picture, so none is drawn under it: the phone has its hands free.
  if (story.open) return;
  let alpha: number;
  if (tour) {
    playTour(tour, frameMs, dt);
    alpha = clock.alpha;
  } else if (net) {
    // A page that was loaded again in the middle of a match leaves it to the computer until its person can see it.
    if (entered) playOnline(net, now);
    alpha = netAcc / STEP_MS;
  } else if (screen === "teams") {
    playStage(view, frameMs);
    alpha = clock.alpha;
  } else if (screen === "crown") {
    playPodium(view, frameMs);
    alpha = clock.alpha;
  } else if (screen === "ball") {
    playShelf(view, frameMs);
    alpha = clock.alpha;
  } else {
    if (replay.on) playAgain(view, dt);
    // It waits while it is paused, while the picture is still on its way to it, and for a replay.
    const steps = screen === "paused" || view.director.holding || replay.showing ? 0 : advanceClock(clock, frameMs);
    const { events } = match;
    for (let i = 0; i < steps; i++) {
      if (!demo) {
        match.setCommand(me, (lastCommand = pad.command(match.state.tick)));
        closed(lastCommand);
      }
      match.step();
      if (!demo) lesson = coach.watch(match.state, me);
      replay.watch();
      for (let k = 0; k < events.count; k++) {
        const e = events.items[k];
        if (e) onEvent(e);
      }
      events.count = 0;
    }
    alpha = clock.alpha;
    if (match.state.phase !== MatchPhase.Over) again();
    view.director.expecting = replay.coming;
  }
  if (curtain.busy) drawCover(dt);
  const s = net ? net.picture : screen === "teams" ? stage.state : screen === "crown" ? podium.state : screen === "ball" ? shelf.state : match.state;
  if (!demo) {
    if (coach.takeFresh()) saveText(LESSONS_KEY, coach.learnt.join(","));
    hud.teach(screen === "play" ? lesson : null);
    tickClocks();
  }
  // Whoever steers: the person, the hand that shows them how, or nobody.
  let aimX = demo ? 0 : pad.stickX;
  let aimZ = demo ? 0 : pad.stickZ;
  if (tour && (tour.turn === Turn.Watch || tour.rewinding)) {
    const way = attackSign(s.offence) * STICK_MAX;
    aimX = -way * tour.steer.right;
    aimZ = way * tour.steer.up;
  } else if (tour && !tour.uses(Point.Stick)) aimX = aimZ = 0;
  hud.update(s, aimX, aimZ);
  // Whoever scores a big one is shown close by while everybody walks back. Only against the computer, and
  // a replay comes first.
  view.director.me = me;
  view.director.closeUps = screen === "play" && !net && !demo && !tour && !replay.coming && !replay.showing;
  hud.opening(screen === "play" && view.director.on && !view.director.starring);
  hud.starring(view.director.starring, caller.credit);
  if (replay.showing) view.replay(replay.state, s, replay.alpha, dt, replay.rate);
  else if (tour) {
    guide.update(tour);
    view.lesson(tour.turn !== Turn.Done && tour.light(lightAt) ? lightAt.x : Number.NaN, lightAt.z, tour.uses(Point.Second), tour.step?.watched !== true);
    if (screen === "play" && tour.rewinding) view.render(s, 1, dt * BACK_LOOK, 0, 0, dt);
    else view.render(s, alpha, dt, aimX, aimZ, screen === "play" ? dt * tour.pace : 0);
    pointTour(tour, dt);
  } else {
    view.lesson(Number.NaN, 0, true, false);
    view.render(s, alpha, dt, aimX, aimZ);
  }
  heard.update(dt, s, me, view.mood, view.ear, scene());
  if (screen === "play" && !demo && !tour && s.size > 1 && !view.director.on) pointOut(s, dt);
  else edges.hide();
  if (hud.gradeShowing && view.wordSpot(gradeSlot, hud.gradeWide, spot)) hud.placeGrade(spot.x, spot.y, spot.side);

  if (updateQuality(quality, frameMs)) view.setPixelRatio(quality.pixelRatio);

  if (debug) {
    sample.calls = view.stats.calls;
    sample.triangles = view.stats.triangles;
    sample.pixelRatio = quality.pixelRatio;
    sample.width = view.stats.width;
    sample.height = view.stats.height;
    sample.tick = s.tick;
    sample.gpu = view.gpu;
    debug.frame(frameMs, sample);
  }
}

function start(): void {
  if (running || !shown || !view || document.hidden) return;
  running = true;
  lastTime = -1;
  rafId = requestAnimationFrame(frame);
}

function stop(): void {
  running = false;
  cancelAnimationFrame(rafId);
}

/** Begins to draw the game, as soon as all of it can be drawn without a wait. */
async function present(): Promise<void> {
  // If the graphics are lost meanwhile another picture is built, and that one is waited for as well.
  for (let made: MatchView | null = null; made !== view; ) {
    made = view;
    await made?.ready();
  }
  shown = true;
  // The first picture takes longer than any other. A page that nobody is looking at would leave it until somebody does.
  draw(performance.now());
  start();
}

/** What the loading screen has left to do once nothing more is coming. */
async function open(): Promise<void> {
  // The sound's engine holds up everything else while it is made. Whether it may be heard without a touch it knows in a
  // moment, and the bar is not to ask for a touch that nobody needs.
  sound.prepare();
  const known = new Promise<void>((done) => {
    sound.whenFree(done);
    window.setTimeout(done, KNOWN_MS);
  });
  await Promise.all([present(), known]);
}

/**
 * Leaving in the middle of a match against the computer stops the clock and waits for a tap,
 * so nobody loses time to a phone call. An online match cannot wait: the computer plays for
 * this person until they are back.
 */
function leave(): void {
  stop();
  story.hold(true);
  sound.setHidden(true);
  link?.rest();
  if (!net) pause();
}

function comeBack(): void {
  sound.setHidden(false);
  if (entered) link?.wake();
  greet();
  story.hold(invitation !== null);
  start();
}

function buildView(): boolean {
  try {
    view = new MatchView(
      host as HTMLElement,
      LOOK,
      quality.pixelRatio,
      {
        onContextLost: () => {
          rebuilds++;
          stop();
          hud.notice("Restoring graphics");
          // Rebuild when the browser restores the context, or try anyway after a wait.
          window.clearTimeout(rebuildTimer);
          rebuildTimer = window.setTimeout(rebuild, 3000);
        },
        onContextRestored: () => {
          window.clearTimeout(rebuildTimer);
          void rebuild();
        },
      },
      clubs,
      me,
      SIZE,
      court,
      athletes,
      dressed(),
      rival,
    );
    view.wear(screen === "ball" ? looking : worn);
    // A match that was under way when the graphics went is not opened all over again, and a replay is let go.
    const ended = replay.showing && match.state.phase === MatchPhase.Over;
    dropReplay();
    film(take === Take.Opening ? Take.Play : take);
    standBy();
    if (ended) show("results");
    return true;
  } catch (err) {
    console.error(err);
    view = null;
    return false;
  }
}

async function rebuild(): Promise<void> {
  const turn = ++rebuilds;
  stop();
  shown = false;
  view?.dispose();
  view = null;
  // The pictures were on the graphics chip alone, and it has lost them.
  await unpackAgain().catch((err: unknown) => console.warn("Some pictures did not come back", err));
  if (turn !== rebuilds) return;
  if (!buildView()) {
    hud.notice("Graphics stopped. Retrying");
    rebuildTimer = window.setTimeout(rebuild, 2000);
    return;
  }
  await present();
  if (turn === rebuilds) hud.notice(null);
}

const controls = new MatchControls(
  host,
  pad,
  {
    onPress: () => {
      view?.director.skip();
      replay.skip();
      if (screen === "play") tour?.touch();
    },
    playing: () => screen === "play" && !demo && (net === null || outcome === ""),
    tickAt: (at) => {
      const tick = current().tick;
      if (lastTime < 0) return tick;
      // The same sum for both kinds of match: the step on the screen, and how far past it the picture was.
      const acc = net ? netAcc : clock.acc;
      // After a hitch the game is only so far behind, so a touch is never put off for longer.
      const most = tick + ((acc + clock.maxFrameMs) * SIM_HZ) / 1000;
      return Math.min(eventTick(tick, acc, lastTime, at, performance.now(), tour?.pace ?? 1), most);
    },
    canSwipe: () => {
      const s = current();
      const own = mine();
      return s.phase === MatchPhase.Live && s.ballMode === BallMode.Held && s.holder === own && s.players[own]?.act === Act.Free;
    },
    finishing: () => {
      const s = current();
      const p = s.players[mine()];
      return s.phase === MatchPhase.Live && s.ballMode === BallMode.Held && s.holder === mine() && p?.act === Act.Shoot && finishes(p.kind) && s.sentT < 0;
    },
    // The first time anybody flicks they do it slowly.
    unhurried: () => tour?.unhurried === true,
    // Only a release of the person's own shot is matched against what they saw.
    early: () => {
      const s = current();
      const own = mine();
      return s.ballMode === BallMode.Held && s.holder === own && s.players[own]?.act === Act.Shoot ? latencyTicks * (tour?.pace ?? 1) : 0;
    },
    heading: () => view?.heading ?? 0,
    onButton: (down) => hud.pressed(down),
    onPause: () => {
      if (story.open) story.close();
      else if (posed(screen) || screen === "cup" || screen === "season" || screen === "week") toMenu();
      else if (screen === "lessons" && tour) carryOn();
      else if (screen === "paused") show("play");
      else pause();
    },
  },
);

document.addEventListener("visibilitychange", () => (document.hidden ? leave() : comeBack()));
window.addEventListener("pagehide", leave);
window.addEventListener("pageshow", comeBack);
// The phone says that its network is back: no need to sit out the wait before the next try.
window.addEventListener("online", () => {
  if (entered && !document.hidden) link?.wake();
});

const onResize = () => {
  view?.resize();
  frameUp();
};
window.addEventListener("resize", onResize);
window.visualViewport?.addEventListener("resize", onResize);

/** Nothing could be heard as the touch that is going on now began. */
let silent = false;
if (document.hidden) sound.setHidden(true);

void sides();
switches();
showLevels();
hud.fresh(readText(BEEN_KEY) === "" && progress.played === 0);
show("menu");

// Sent here to play somebody else, from the page of another kind of match. It is asked for once.
const onlineAsked = params.has("online");
if (onlineAsked) {
  params.delete("online");
  window.history.replaceState(null, "", address({}));
}

if (SERVERS.length > 0 && SIZE !== 5) hud.onlineButton(true, "Five a side");
else if (SERVERS.length > 0) {
  const asked = params.get("join") ?? "";
  const code = CODE.test(asked) ? asked : "";
  // The one connection this game makes to anywhere but where it came from.
  const line = new Link(new Halls(SERVERS, code), () => readTab(GUEST_KEY), {
    up: () => lobby?.up(),
    down: () => {
      if (net && outcome === "") {
        netDown = true;
        downAt = Date.now();
      }
      lobby?.down();
    },
    gone: refreshLobby,
    moving: () => lobby?.moving(),
    full: () => lobby?.full(),
    replaced: () => saveTab(GUEST_KEY, ""),
    message: onServer,
    frame: (bytes) => net?.session.receive(bytes),
  });
  const guests = new GuestLobby((m) => line.say(m), refreshLobby, (token) => saveTab(GUEST_KEY, token));
  link = line;
  tellSide();
  lobby = guests;
  // Who is online and who is asking comes through the platform, as it will from the Atoshi app.
  platform = new GuestPlatform(guests);
  platform.onInvitation(onInvitation);
  if (code !== "") {
    linkCode = code;
    // The code is used once. A reload must not try it again.
    params.delete("join");
    window.history.replaceState(null, "", address({}));
    toLobby("");
  } else if (onlineAsked) toLobby("");
  else refreshLobby();
  // A friend who has opened an invitation's link sees the match begin: it waits until their loading screen is gone.
  line.rest();
  line.open();
}

// Sent here for the Demo, from the page of another court or by a link: `?tour=1`, or the name of a lesson.
const lessonAsked = params.get("tour");
if (lessonAsked !== null) {
  params.delete("tour");
  window.history.replaceState(null, "", address({}));
  if (SIZE === 5) toLesson(lessonAsked);
}

// Sent here for a match of the championship. It is asked for once: a reload begins at the home screen.
if (params.has("cup")) {
  params.delete("cup");
  window.history.replaceState(null, "", address({}));
}

// The same goes for a match of the Weekly Cup.
if (params.has("week")) {
  params.delete("week");
  window.history.replaceState(null, "", address({}));
}

if (cupAsked) splash.whenCovered(beginCup);
else if (weekAsked > 0) splash.whenCovered(() => beginWeek(weekAsked - 1));
splash.whenCovered(() => {
  entered = true;
  tellMonday(FIRST_MONDAY_MS);
  if (!document.hidden) link?.wake();
  greet();
});
// The game opens with its sound. Where the browser keeps a page quiet until it is touched, the loading screen asks for that touch.
if (soundOn) sound.whenFree(() => splash.enter());
else splash.enter();
onAnyTouch(
  () => void (silent = sound.asleep),
  () => {
    sound.unlock();
    splash.enter();
  },
);
// The first time the home screen comes, the name of the game comes together out of its own explosion. That is made ready
// behind the loading screen too, and asks the graphics chip for what it needs before a whole court does.
let burst: NameBurst | null = null;
const bursting = calm ? null : NameBurst.ready(hud.name, () => splash.past);
if (!buildView()) {
  hud.notice("This device could not start 3D graphics. Try updating your browser.");
  splash.leave();
}

// Now the page waits for the line, and has the time to play the match behind the menu up to where it is worth a look.
for (let i = 0; demo && i < UNDER_WAY; i++) {
  match.step();
  match.events.count = 0;
}

// The venue downloads beside the match, which never waits for it. Until it is here, and if it
// never comes, the match is played in a plainer one.
let awaited = PARTS;
/** Last of all come the pictures of the season's pages, and of its guide for whoever has not seen it. */
const bringSeason = (): void => {
  SEASON_FILES.forEach(bring);
  if (desk.guideDue) story.bring();
};
const arrived = (): void => {
  splash.arrived();
  // The other sounds come after everything there is to see: until then, plainer ones made here stand in.
  if (--awaited === 0) void sound.load("court", LOOK.venue).then(bringSeason);
};
// So is everything that stands over the play: while the browser learns to paint a sign, no picture of a match is drawn.
void hud.ready().then(async () => {
  await hud.painted();
  burst = await bursting;
}).then(arrived);
splash.whenCovered(() => burst?.begin((name, level, rate) => sound.play(name, level, rate)));
placeComing.then(
  (model) => {
    court = model;
    view?.useCourt(model);
  },
  (err: unknown) => console.warn(`The ${LOOK.venue} did not load`, err),
).then(arrived);
// The players too.
if (wanted) {
  menComing.then(
    async (model) => {
      if (!model) return;
      // Somebody may have been quicker to choose other teams than their men were to come.
      await model.meet(headsOf(clubs, SIZE));
      athletes = model;
      view?.useAthletes(model);
    },
    (err: unknown) => console.warn("The athlete did not load", err),
  ).then(arrived);
}
