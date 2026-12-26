// The eight teams anybody can play as, by name alone. The rules are the same for all of them: a team
// changes how a match looks, and nothing about how it is played. What they wear and who plays for them
// is in src/levels/teams.ts. The list is here because the match server passes on what each phone chose,
// and turns away any name that is not on it.

export const TEAM_IDS = ["dragons", "riptide", "cobras", "voltage", "rhinos", "frost", "flamingos", "ninjas"] as const;
export type TeamId = (typeof TEAM_IDS)[number];

export function isTeam(x: unknown): x is TeamId {
  return typeof x === "string" && (TEAM_IDS as readonly string[]).includes(x);
}
