// The page that says how many come back.
import { expect, it } from "vitest";
import { reportPage } from "../../server/season/report";
import { dayOf, SEASON_ONE } from "../../src/sim/season/calendar";

const DAY = 86_400_000;
const FIRST = dayOf(SEASON_ONE);

it("says for each day how many came for the first time, and how many of a hundred were back after so many days", () => {
  const counts = [200, 80, 0, 44, 0, 0, 0, 20];
  const page = reportPage({ visits: [{ first: FIRST, counts }, { first: FIRST + 9, counts: [3] }], players: 57, used: { requests: 1200, rows: 340 } }, SEASON_ONE + 9 * DAY);
  const rows = [...page.matchAll(/<tr>(.*?)<\/tr>/g)].map(([, row]) => [...(row ?? "").matchAll(/<t[hd]>(.*?)<\/t[hd]>/g)].map(([, cell]) => cell));
  expect(rows[0]).toEqual(["First day", "Newcomers", "1 day", "3 days", "7 days", "14 days", "30 days"]);
  // The latest first. A day that has not come yet says nothing, and one that brought nobody back says 0.
  expect(rows[1]).toEqual(["30 Dec 2026", "3", "", "", "", "", ""]);
  expect(rows[2]).toEqual(["21 Dec 2026", "200", "40", "22", "10", "", ""]);
  // All days together, each measure over those who have had the time for it.
  expect(rows[3]).toEqual(["Together", "203", "40", "22", "10", "", ""]);
  expect(page).toContain("57 on the season's table");
  expect(page).not.toContain("<script");
});

it("does not know anything yet on the first day", () => {
  expect(reportPage({ visits: [], players: 0, used: { requests: 0, rows: 0 } }, SEASON_ONE)).toContain("Nobody has been counted yet");
});
