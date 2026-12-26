// The page for whoever looks after the game: how many came for the first time on each day, and how many of them
// were back later. Counted without saying who (docs/privacy.md).
import { dayOf } from "../../src/sim/season/calendar";
import type { Report } from "./tables";

const AFTER = [1, 3, 7, 14, 30] as const;
/** So many days are shown one by one. */
const DAYS = 45;
const DAY = 86_400_000;

const dateOf = (day: number): string => new Date(day * DAY).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const row = (cells: readonly string[], cell = "td"): string => `<tr>${cells.map((c) => `<${cell}>${c}</${cell}>`).join("")}</tr>`;

export function reportPage({ visits, players, used }: Report, now: number): string {
  const today = dayOf(now);
  /** So many of a hundred were back after so many days, of those who have had the time for it. */
  const back = (days: typeof visits, after: number): string => {
    const had = days.filter(({ first }) => first + after <= today);
    const came = had.reduce((sum, { counts }) => sum + (counts[0] ?? 0), 0);
    return came === 0 ? "" : String(Math.round((100 * had.reduce((sum, { counts }) => sum + (counts[after] ?? 0), 0)) / came));
  };
  const latest = [...visits].sort((a, b) => b.first - a.first);
  const lines = latest.slice(0, DAYS).map((v) => row([dateOf(v.first), String(v.counts[0] ?? 0), ...AFTER.map((after) => back([v], after))]));
  const all = row(["Together", String(visits.reduce((sum, v) => sum + (v.counts[0] ?? 0), 0)), ...AFTER.map((after) => back(visits, after))]);
  const head = row(["First day", "Newcomers", ...AFTER.map((n) => `${n} ${n === 1 ? "day" : "days"}`)], "th");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>BlockCourt: who comes back</title>
<style>
body { margin: 0; padding: 24px 16px; background: #14092b; color: #efe9ff; font: 16px/1.5 system-ui, sans-serif; }
main { max-width: 720px; margin: 0 auto; }
h1 { font-size: 24px; margin: 0 0 4px; }
p { margin: 0 0 20px; color: #b9a9e6; }
div { overflow-x: auto; }
table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; }
th, td { padding: 8px 10px; text-align: right; white-space: nowrap; border-bottom: 1px solid #35215e; }
th:first-child, td:first-child { text-align: left; }
th { color: #ffc93d; font-weight: 600; }
tr:last-child td { font-weight: 700; border-bottom: 0; }
</style>
</head>
<body>
<main>
<h1>Who comes back</h1>
<p>Of 100 newcomers, so many had the game open again after 1, 3, 7, 14 and 30 days. Days go by the world's common time.</p>
${lines.length > 0 ? `<div><table>\n${head}\n${lines.join("\n")}\n${all}\n</table></div>` : "<p>Nobody has been counted yet.</p>"}
<p>${players} on the season's table. Today so far: ${used.requests} requests and ${used.rows} entries.</p>
</main>
</body>
</html>
`;
}
