// The guide to the season: seven pictures that move, one after the other, with one thing said to each.
// It is watched like a story on a phone, and it is over in less than a minute. What is drawn for each is
// in ui/storyScenes.ts.
import { type Rewards, VERIFYING } from "./rewards";

export type SceneId = "play" | "points" | "goals" | "days" | "week" | "league" | "app";

export interface StoryScene {
  readonly id: SceneId;
  readonly title: string;
  readonly line: string;
  /** In seconds. */
  readonly lasts: number;
  /** So many verifying ATOS it is to be worth, or none. */
  readonly worth: number;
  /** The second that tells the most, for somebody who has asked for less motion. The last one, if none is given. */
  readonly still?: number;
}

export const SCENES: readonly StoryScene[] = [
  { id: "play", title: "Play a Match", line: "Left thumb runs. Hold the ball to shoot, and let go in the gold", lasts: 7, worth: 0 },
  { id: "points", title: "Every Match Counts", line: "Win or lose, it brings points. They open shoes, balls, kits and celebrations", lasts: 7, worth: 0 },
  { id: "goals", title: "Three Goals a Day", line: "All three take about 15 minutes, and tomorrow brings new ones", lasts: 6.5, worth: VERIFYING.goals, still: 4.9 },
  { id: "days", title: "Five Days a Week", line: "Play one match on any five days. Miss two and nothing is lost", lasts: 6.5, worth: VERIFYING.days },
  { id: "week", title: "The Weekly Cup", line: "The same three matches for everybody. Try as often as you like, your best counts", lasts: 7, worth: 0 },
  { id: "league", title: "The League", line: "Your ten best matches of the week take you up on Monday, from Bronze to Legend", lasts: 7, worth: 0 },
  { id: "app", title: "What It Brings", line: "Force for your mining, and ATOS to verify, in the Atoshi app. Nothing is paid yet", lasts: 7.5, worth: 0 },
];

/** What the last of them says in the test. */
const IN_TEST = "Force for your mining, and ATOS to verify. For now they go to a test balance";

/** Without a word of what the app is to give, while that is not to be spoken of. */
export function scenesFor(rewards: Rewards): readonly StoryScene[] {
  if (rewards === "hidden") return SCENES.filter((s) => s.id !== "app").map((s) => ({ ...s, worth: 0 }));
  return rewards === "test" ? SCENES.map((s) => (s.id === "app" ? { ...s, line: IN_TEST } : s)) : SCENES;
}
