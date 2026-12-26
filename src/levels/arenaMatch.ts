// The arena as a match sees it. The light is the arena's own: a bank of lamps over the court
// that throws short shadows, two softer banks over the ends, so that a player is lit from the
// front and edged with light from behind whichever way the camera faces, and what the bright
// floor throws back up. The stands get what is left, and are kept dark so the play stands out.
import { level1 } from "./level1";
import type { LevelConfig } from "./types";

export const arenaMatch: LevelConfig = {
  ...level1,
  id: 2,
  name: "ATOSHI Arena",
  venue: "arena",
  light: {
    skyTop: "#05070b",
    skyHorizon: "#05070b",
    fog: "#0a111c",
    fogNear: 26,
    fogFar: 120,
    sun: "#fff4e2",
    sunIntensity: 2.1,
    sunFrom: [-3.2, 10, 0.02],
    shadowHalf: [15.5, 11],
    fills: [
      { colour: "#eef3ff", intensity: 1.25, from: [1.5, 7, 10] },
      { colour: "#eef3ff", intensity: 1.25, from: [-1.5, 7, -10] },
    ],
    hemiSky: "#dfe7f5",
    hemiGround: "#a98f72",
    hemiIntensity: 1.15,
    exposure: 1.0,
  },
};
