/** The courts there are, in the order they are offered. What they look like is no business of a match's. */
export const COURT_NAMES = ["street", "beach", "arena"] as const;
export type CourtName = (typeof COURT_NAMES)[number];
