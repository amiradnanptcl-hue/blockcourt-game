// What every button in the game says, and the names of the pages they lead to. The rule: the first
// word, the last word and every main word between them begin with a capital, and the small words that
// only join them do not. Five a Side, One on One, Back to the Menu. test/ui/labels.test.ts keeps to it.
// A sentence is not a label: hints, lessons and notes are written as sentences are.
import type { CourtName } from "../levels/courts";
import { Grade } from "../sim/shot";
import { Does, type Words } from "../tour/script";

export const LABELS = {
  // The menu.
  five: "Five a Side",
  three: "Three a Side",
  one: "One on One",
  play: "Play Computer",
  online: "Play Online",
  tour: "Demo",
  startHere: "Start Here",
  practice: "Practice",
  drill: "Shooting Drill",
  ball: "My Ball",
  credits: "Credits",
  back: "Back",
  sound: "Sound",
  music: "Music",
  soundOn: "Sound On",
  soundOff: "Sound Off",
  musicOn: "Music On",
  musicOff: "Music Off",
  // The two teams.
  team: "Your Team",
  yourTeam: "Choose Your Team",
  theirTeam: "Choose Your Rival",
  you: "You",
  computer: "Computer",
  versus: "VS",
  change: "Change",
  tipOff: "Tip Off",
  surprise: "Surprise Me",
  changeTeams: "Change Teams",
  // A championship. What its cups, its days and its places are called is in cup/words.ts.
  championship: "Championship",
  draw: "Draw the Groups",
  tables: "Tables",
  fixtures: "Fixtures",
  knockOut: "Knock-Out",
  leaveCup: "Leave the Cup",
  leaveSure: "Tap Again to Leave",
  newCup: "New Championship",
  won: "Won",
  // The season. What its divisions and its looks are called is in src/season.
  season: "Season",
  howItWorks: "How It Works",
  today: "Today",
  tomorrow: "Tomorrow",
  monday: "Monday",
  track: "Track",
  league: "League",
  rewards: "Rewards",
  daysGoals: "Today's Goals",
  matchDays: "Match Days",
  weeklyCup: "Weekly Cup",
  yourPoints: "Points",
  bestTen: "Your Ten Best",
  inApp: "In the Atoshi App",
  notPaid: "Not Paid Yet",
  testOnly: "Test Only",
  testBalance: "Test Balance",
  verifying: "Verifying ATOS",
  force: "Force",
  putOn: "Put It On",
  playNow: "Play Now",
  toSeason: "To the Season",
  close: "Close",
  // The tables of the world and of every country.
  leaderboard: "Leaderboard",
  thisWeek: "This Week",
  world: "World",
  free: "Free",
  yourData: "Your Data",
  yourName: "Your Name on the Tables",
  anotherName: "Another Name",
  deleteAll: "Delete Everything",
  deleteSure: "Tap Again to Delete",
  joinAgain: "Join Again",
  tryAgain: "Try Again",
  loadIt: "Load It",
  // Playing another person.
  quick: "Quick Match",
  invite: "Invite a Friend",
  inviteHow: "Send a Link",
  now: "Online Now",
  ask: "Invite",
  busy: "In a Match",
  share: "Share Link",
  copy: "Copy Link",
  cancel: "Cancel",
  toMenu: "Back to the Menu",
  accept: "Play",
  decline: "Not Now",
  // A match, stopped or over.
  paused: "Paused",
  carryOn: "Carry On",
  leave: "Leave Match",
  again: "Play Again",
  onlineAgain: "Play Online Again",
  menu: "Menu",
  start: "Start",
  replay: "Replay",
  skip: "Tap to Skip",
  newMove: "New Move",
  goals: "Your Goals",
  // The balls that stars open.
  inPlay: "In Play",
  isNew: "New",
  use: "Use It",
  // The Demo.
  next: "Next",
  tryIt: "Try It",
  watch: "Watch",
  yourTurn: "Your Turn",
  done: "Done",
  skipStep: "Skip",
  showMe: "Watch Again",
  lessons: "Lessons",
  leaveTour: "Leave the Demo",
  ready: "You Are Ready",
  enough: "You Can Play Now",
  more: "More Moves",
  tryNew: "Try the New Moves",
  yours: "It Is Yours",
  // In play.
  pass: "Pass",
  lob: "Alley-Oop",
  switch: "Switch",
  shoot: "Shoot",
  steal: "Steal",
  block: "Block",
  jump: "Jump",
  layup: "Lay-up",
  dunk: "Dunk",
  long: "Long Shot",
  far: "Too Far",
} as const;

/** The courts there are to play on, as the menu names them. */
export const COURT_LABELS: Readonly<Record<CourtName, string>> = { street: "Street", beach: "Beach", arena: "Arena" };

/** The days of a week, over the season's match days. */
export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** The parts of the game the Demo goes through, in order. */
export const PARTS = ["First Steps", "Attack", "Defence", "The Rules", "New Moves"] as const;

/** Over the columns of a championship's table: matches won, matches lost, points scored less points against, and points. */
export const TABLE = ["Won", "Lost", "+/-", "Points"] as const;

/** The one word beside a control: what a thumb does with it, or a finger with its key. */
export const DOES: Readonly<Record<Does, Words>> = {
  [Does.Drag]: ["Drag", "Hold"],
  [Does.Hold]: "Hold",
  [Does.LetGo]: "Let Go",
  [Does.Tap]: "Tap",
  [Does.Flick]: ["Flick", "Tap"],
  [Does.Slide]: ["Slide", "Tap"],
  [Does.Wait]: "Wait",
};

/** What is said of a release, beside the player who let go. */
export const RELEASES: Record<Grade, string> = {
  [Grade.None]: "",
  [Grade.Perfect]: "Perfect",
  [Grade.Good]: "Good",
  [Grade.Early]: "Early",
  [Grade.Late]: "Late",
  [Grade.Far]: LABELS.far,
};

/** What a match and the drill call out in big letters, by the same rule. What is under them is a sentence. */
export const CALLS = {
  three: "Three",
  dunk: "Dunk",
  layup: "Lay-up",
  steal: "Steal",
  block: "Block",
  foul: "Foul",
  freeThrow: "Free Throw",
  shotClock: "Shot Clock",
  out: "Out",
  half: "Half Time",
  level: "Level",
  // The moves that open as somebody plays.
  lob: "Alley-Oop",
  round: "360 Dunk",
  euro: "Euro Step",
  fade: "Fadeaway",
  back: "Step-Back",
  fire: "On Fire",
  counts: "It Counts",
  ankles: "Ankle Breaker",
  // The end of it.
  won: "You Win",
  lost: "The Computer Wins",
  none: "No Result",
  // The drill.
  offRim: "Off the Rim",
  short: "Too Short",
  cleared: "Level Cleared",
} as const;

/** What is counted on the page at the end of a match and of the drill, by the same rule. */
export const COUNTS = {
  points: "Points",
  made: "Shots Made",
  perfects: "Perfect Releases",
  freeThrows: "Free Throws",
  steals: "Steals",
  blocks: "Blocks",
  rebounds: "Rebounds",
  fouls: "Fouls",
  passes: "Passes",
  // The drill.
  longest: "Longest Streak",
  best: "Best Score",
  newBest: "New Best Score",
} as const;

/** Every letter a match can say something with. The page has them made ready before there is one (matchHud.ts). */
export const EVERY_LETTER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 +-:.,?'";

/** Which part of a match it is, over the play and on the board that hangs over the court. */
export const CLOCK = {
  first: "1st Half",
  second: "2nd Half",
  half: "Half Time",
  extra: "Next One Wins",
  over: "Final",
} as const;

/** How many have gone in one after another. */
export function streak(n: number): string {
  return `${n} in a Row`;
}
