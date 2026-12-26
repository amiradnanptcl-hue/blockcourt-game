// The small pictures on the buttons, drawn here. Each is 24 by 24 and takes the colour of the words
// beside it. They say nothing the words do not, so a screen reader passes them over.
const icon = (inside: string, cls = ""): string => `<svg class="icon${cls === "" ? "" : ` ${cls}`}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${inside}</svg>`;
/** `wide` is for a line that has to be heavier than the rest. */
const line = (d: string, wide = 0): string => `<path class="line"${wide > 0 ? ` style="stroke-width:${wide}"` : ""} d="${d}"/>`;
const solid = (d: string): string => `<path class="solid" d="${d}"/>`;
const dot = (x: number, y: number, r: number): string => `<circle class="solid" cx="${x}" cy="${y}" r="${r}"/>`;

/** An open hand, fingers up. */
const HAND = line("M8.3 12.4V7.1M11.3 11.6V4.7M14.3 11.8V5.5M17.2 12.8V8.3", 2.7) + solid("M6.95 12.2h11.6v2.9c0 3.7-2.5 6.3-6 6.3-2.4 0-4.2-1.1-5.4-3.1l-2.9-4.7c-.5-.8-.2-1.7.5-2.1.7-.4 1.5-.2 2 .5l1.3 1.9z");

export const ICONS = {
  /** A hand with one finger up. */
  tour: icon(line("M8.2 13.2V4.6M11.3 11.9v-1.1M14.2 12.3v-1M17 13v-.8", 2.7) + solid("M6.9 12.6h11.5v2.7c0 3.6-2.4 6.1-5.9 6.1-2.4 0-4.2-1.1-5.4-3.1l-2.8-4.5c-.5-.8-.2-1.7.5-2.1.7-.4 1.5-.2 2 .5l.1.4z")),
  /** An open eye. */
  eye: icon(line("M2.4 12.4C4.7 8.2 8.1 6.1 12 6.1s7.3 2.1 9.6 6.3c-2.3 4.1-5.7 6.2-9.6 6.2s-7.3-2.1-9.6-6.2z", 2.5) + dot(12, 12.3, 3.3)),
  /** Done. */
  tick: icon(line("M4.4 12.8l4.9 4.9L19.8 7", 3.4)),
  /** Not open yet. */
  lock: icon(line("M7.6 10.6V7.8a4.4 4.4 0 0 1 8.8 0v2.8", 2.7) + solid("M5.5 10h13c.7 0 1.2.5 1.2 1.2v8.1c0 .7-.5 1.2-1.2 1.2h-13c-.7 0-1.2-.5-1.2-1.2v-8.1c0-.7.5-1.2 1.2-1.2z")),
  /** A basket: the board, the ring and the net. */
  drill: icon(line("M7 12.6H4.4a1.5 1.5 0 0 1-1.5-1.5V4.3a1.5 1.5 0 0 1 1.5-1.5h15.2a1.5 1.5 0 0 1 1.5 1.5v6.8a1.5 1.5 0 0 1-1.5 1.5H17M9.2 10V6.9h5.6V10M6.6 13.4h10.8M8 13.8l1.5 7.4M16 13.8l-1.5 7.4M8.8 17.3l5.7 3.9M15.2 17.3l-5.7 3.9")),
  /** A loudspeaker, and what comes out of it or does not. */
  sound: icon(solid("M3 9.4v5.2c0 .5.4.9.9.9h2.9l4.3 3.6c.6.5 1.5.1 1.5-.7V5.6c0-.8-.9-1.2-1.5-.7L6.8 8.5H3.9c-.5 0-.9.4-.9.9z") + `<g class="on">${line("M15.8 9.1a4.1 4.1 0 0 1 0 5.8M18.6 6.3a8 8 0 0 1 0 11.4")}</g><g class="off">${line("M16.4 9.6l4.8 4.8M21.2 9.6l-4.8 4.8")}</g>`),
  /** Two notes on one beam. */
  music: icon(line("M9 17.2V6.3l10.4-2.2v11") + solid("M8.1 5.7l12.2-2.6v3.7L8.1 9.4z") + dot(6.5, 17.6, 2.9) + dot(16.9, 15.4, 2.9) + `<g class="off">${line("M3.4 3.4l17.2 17.2")}</g>`),
  /** A ball on its way to somebody. */
  pass: icon(dot(6, 12, 4.6) + line("M12.8 12h8.4M16.4 7.2l4.8 4.8-4.8 4.8", 2.8)),
  /** Up to the ring, for somebody to throw down. */
  lob: icon(dot(6.6, 5.6, 3.9) + line("M12.4 15.4h9.2M14 15.8l1.3 5.4M20 15.8l-1.3 5.4", 2.7) + line("M12.6 4.6c3 .5 4.6 2.4 4.6 5.8M14.4 8.4l2.8 2.8 2.7-2.9", 2.5)),
  /** One for the other. */
  switch: icon(line("M3.6 8.2h15.6M15 3.9l4.3 4.3-4.3 4.3M20.4 15.8H4.8M9 11.5l-4.3 4.3L9 20.1")),
  /** A hand at the ball. */
  steal: icon(`<g transform="rotate(-38 13 12)">${HAND}</g>` + dot(4.6, 18.6, 3.5)),
  /** A hand in the way. */
  block: icon(`<g transform="translate(0 2.4) scale(1 .92)">${HAND}</g>` + line("M4.2 6.2C6 3.2 8.8 1.6 12 1.6s6 1.6 7.8 4.6")),
  /** Up, and up again. */
  jump: icon(line("M5 12.2l7-7 7 7M5 19.4l7-7 7 7")),
  /** Back, and round again. */
  replay: icon(line("M5.2 8.2A8.6 8.6 0 1 1 3.4 13.4") + solid("M2.6 3.9 9 5.2 4.3 10.4z") + solid("M10.3 9.3v6.6l5.4-3.3z")),
  /** Who made it. */
  credits: icon(line("M12 2.9a9.1 9.1 0 1 0 0 18.2 9.1 9.1 0 0 0 0-18.2zM12 11.2v5.2") + dot(12, 7.6, 1.5)),
  /** One person, and a place for another. */
  invite: icon(dot(9, 7.6, 3.7) + solid("M2.2 19.6c0-4.1 3-6.9 6.8-6.9s6.8 2.8 6.8 6.9c0 .5-.4.9-.9.9H3.1c-.5 0-.9-.4-.9-.9z") + line("M19 6.4v6.4M15.8 9.6h6.4")),
  /** Two people. */
} as const;

/** One bar for easy, two for medium, three for hard: `lit` of three. */
export const bars = (lit: number): string =>
  `<svg class="bars" viewBox="0 0 23 16" aria-hidden="true" focusable="false">${["M1.1 15.2 2 11h4.2L5.3 15.2z", "M8.1 15.2 9.7 7h4.2l-1.6 8.2z", "M15.1 15.2 17.6 2h4.2l-2.5 13.2z"].map((d, i) => `<path${i < lit ? ' class="is-lit"' : ""} d="${d}"/>`).join("")}</svg>`;
