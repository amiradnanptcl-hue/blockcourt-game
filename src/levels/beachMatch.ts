// The beach court as a match sees it, a few minutes before the sun goes down over the sea behind one
// of the baskets. Whoever looks that way sees the players against the light, and whoever looks the
// other way sees them with it full on them. So there is more light from the land's side than there
// would be: enough to read a face by, and lilac like the sky it comes from, so that the sun still
// looks like the only lamp.
import { level1 } from "./level1";
import type { LevelConfig } from "./types";

export const beachMatch: LevelConfig = {
  ...level1,
  id: 3,
  name: "Beach court",
  venue: "beach",
  court: {
    apron: "#1f9ea6",
    surface: "#4b3f9e",
    key: "#ff5c8a",
    lines: "#fbeedd",
    rim: "#ff6a2b",
    pole: "#f4ece0",
  },
  light: {
    skyTop: "#4a5aa6",
    skyHorizon: "#ffb072",
    fog: "#d99aa8",
    fogNear: 60,
    fogFar: 420,
    sun: "#ffb274",
    sunIntensity: 3.1,
    // The same as LAMP in src/render/beachPlan.ts, which says why. A test holds the two together.
    sunFrom: [-4.41, 4.69, -7.65],
    fills: [{ colour: "#ffd9cf", intensity: 1.35, from: [4, 6, 10] }],
    hemiSky: "#b3aef0",
    hemiGround: "#e0a184",
    hemiIntensity: 1.55,
    bounce: "#ffcbb8",
    bounceIntensity: 0.6,
    exposure: 1.0,
  },
};
