import type { LevelConfig } from "./types";

export const level1: LevelConfig = {
  id: 1,
  name: "Street court",
  venue: "street",
  rules: {
    seconds: 60,
    target: 30,
    // Three mid-range spots, then two from beyond the arc.
    spots: [
      { x: 0, z: 4.35 },
      { x: -3.4, z: 3.4 },
      { x: 4.5, z: 2.7 },
      { x: -4.95, z: 4.95 },
      { x: 0, z: 7.05 },
    ],
  },
  court: {
    apron: "#4a4846",
    surface: "#2f4a50",
    key: "#dc5f1d",
    lines: "#efe9dc",
    rim: "#d9481a",
    pole: "#3b4a44",
  },
  light: {
    skyTop: "#4d79a6",
    skyHorizon: "#f1c89b",
    fog: "#e7c6a2",
    fogNear: 28,
    fogFar: 95,
    sun: "#ffd3a0",
    sunIntensity: 3.2,
    sunFrom: [-9, 6, 7],
    hemiSky: "#a9c6e8",
    hemiGround: "#5c4b3e",
    hemiIntensity: 1.1,
    exposure: 1.0,
  },
};
