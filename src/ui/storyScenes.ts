// What is drawn for each scene of the guide (season/story.ts), and how it moves. A picture is 100 wide and
// 112 high, whatever the phone, and everything in it is placed in that measure. It is made of what is in
// the game anyway: the ball, the looks, the badges, the crests, the cups.
import { FIVE_DAYS, GOAL, LOST, WIN } from "../season/points";
import { DIVISIONS } from "../season/league";
import { VERIFYING } from "../season/rewards";
import type { SceneId } from "../season/story";
import { goalsOf, wordsOf } from "../season/today";
import { trackOf } from "../season/track";
import { courtOfWeek, matchesOf } from "../season/weekly";
import { amountOf, KIND_LABELS, weekLevel } from "../season/words";
import { TEAMS } from "../levels/teams";
import { BALL_FILE, courtFile, crestFile, WEEKLY_FILE } from "./brand";
import { type Cues, FALL, POP } from "./cues";
import { bars, ICONS } from "./icons";
import { COURT_LABELS, DAYS, LABELS } from "./labels";
import { badge, BOLT, COIN, lookArt } from "./seasonArt";
import { ACROSS, at, by, type Draw, GROW, type Heard, img, SHAKE, SHOWN, STAMP, type StoryView, UP } from "./storyParts";
import { play } from "./storyPlay";

type Point = readonly [x: number, y: number];

const BALL = 11;
const ball = (name = "ball"): string => `<i class="st-ball" data-p="${name}" style="${at(0, 0, BALL)}">${img(BALL_FILE)}</i>`;

/** The ball bounces from point to point: it is at each of them at that second, and so high over the way in between. A point is where it touches. */
function hop(cues: Cues, name: string, points: readonly Point[], times: readonly number[], high: readonly number[]): void {
  const [first = 0] = times;
  const all = (times.at(-1) ?? 0) - first;
  const frames: Keyframe[] = [];
  const steps = 8;
  for (let k = 0; k + 1 < points.length; k++) {
    const [a, b] = [points[k] as Point, points[k + 1] as Point];
    const [from = 0, to = 0] = [times[k], times[k + 1]];
    for (let i = k === 0 ? 0 : 1; i <= steps; i++) {
      const t = i / steps;
      const x = a[0] + (b[0] - a[0]) * t - BALL / 2;
      const y = a[1] + (b[1] - a[1]) * t - 4 * (high[k] ?? 10) * t * (1 - t) - BALL;
      // It gives a little as it lands.
      const flat = i === steps ? 0.84 : 1;
      frames.push({ transform: `${by(x, y, BALL)} scale(${2 - flat}, ${flat}) rotate(${Math.round(200 * (k + t))}deg)`, offset: Math.min(1, (from - first + (to - from) * t) / all) });
    }
  }
  // It comes into sight as it sets off: on a wide page there is room beside the picture.
  cues.move(name, SHOWN, first, 0.12, "linear");
  cues.move(name, frames, first, all, "linear");
}

/** Words that change as it goes: each is there from its second until the next one's. */
function count(cues: Cues, el: HTMLElement, steps: readonly (readonly [at: number, text: string])[]): void {
  steps.forEach(([from, text], k) => {
    const b = document.createElement("b");
    b.textContent = text;
    el.append(b);
    if (from > 0) cues.move(b, [{ opacity: 0, transform: "scale(1.5)" }, { opacity: 1, transform: "none" }], from, 0.24, POP);
    const gone = steps[k + 1]?.[0];
    if (gone !== undefined) cues.move(b, [{ opacity: 1 }, { opacity: 0 }], gone, 0.01, "linear");
  });
}

/** What is stamped on every amount: that it goes to a test balance, or that nothing is paid yet. */
const stamp = ({ test }: StoryView): string => (test ? LABELS.testBalance : LABELS.notPaid);

/** What a scene is worth, at its foot: with its coin while the app may be spoken of, and in points if not. */
const worth = (view: StoryView, atos: number, points: number): string =>
  view.told
    ? `<div class="st-worth" style="${at(5, 79, 90, 31)}"><i class="st-plate" data-p="plate"></i><i class="coin" data-p="coin"></i><p data-p="sum"><b>${amountOf(atos)}</b><span>${LABELS.verifying}</span></p><em data-p="yet">${stamp(view)}</em></div>`
    : `<div class="st-worth is-points" style="${at(5, 79, 90, 31)}"><i class="st-plate" data-p="plate"></i><p data-p="sum"><b>+${points}</b><span>${LABELS.yourPoints}</span></p></div>`;

function pay(cues: Cues, heard: Heard, told: boolean, from: number): void {
  cues.move("plate", UP, from - 0.3, 0.4);
  if (told) {
    cues.move("coin", [{ opacity: 0, transform: "translateY(-210%) rotate(-300deg)" }, { opacity: 1, offset: 0.2 }, { opacity: 1, transform: "none" }], from, 0.5, FALL);
    cues.move("coin", [{ transform: "none" }, { transform: "translateY(-16%) rotate(9deg)", offset: 0.4, easing: "ease-in" }, { transform: "none" }], from + 0.5, 0.34, "ease-out");
    cues.move("yet", STAMP, from + 0.95, 0.2, FALL);
    cues.say(from + 0.5, () => heard("coin"));
    cues.say(from + 1.15, () => heard("stamp"));
  } else cues.say(from + 0.1, () => heard("open", 3));
  cues.move("sum", GROW, from + (told ? 0.5 : 0), 0.36, POP);
}

// ---- every match counts

function points(cues: Cues, { season }: StoryView, heard: Heard): void {
  const looks = trackOf(season.number).slice(0, 4);
  // Harder brings more, and a lost match brings something too.
  const matches = [
    { level: 1, score: "16:9", points: WIN[1] ?? 0, won: true },
    { level: 0, score: "8:12", points: LOST, won: false },
    { level: 2, score: "21:18", points: WIN[2] ?? 0, won: true },
  ];
  const cards = matches.map(
    (m, k) => `<div class="st-card ${m.won ? "is-won" : "is-lost"}" data-p="card" style="${at(1 + 34 * k, 1, 30, 25)}"><span>${bars(m.level + 1)}${weekLevel(m.level)}</span><b>${m.score}</b><em data-p="gain">+${m.points}</em></div>`,
  );
  // To and fro, as on the track.
  const places: readonly Point[] = [[1, 46], [51, 46], [51, 80], [1, 80]];
  const tiles = looks.map((stop, k) => {
    const [x, y] = places[k] as Point;
    const words = `<p><b>${stop.name}</b><span>${KIND_LABELS[stop.kind]}</span></p>`;
    return `<div class="st-tile" data-p="tile" style="${at(x, y, 48, 31)}"><i class="st-plate"></i>${words}<i class="st-on" data-p="lit"><i class="st-lit"></i>${words}</i><i class="st-art is-${stop.kind}" data-p="art">${lookArt(stop)}</i><em>${stop.at}</em></div>`;
  });
  cues.stage.innerHTML = `${cards.join("")}<div class="st-sum" style="${at(20, 32, 60, 12)}"><span data-p="total"></span><small>${LABELS.yourPoints}</small></div>${tiles.join("")}${ball()}`;
  const from = [0.25, 0.85, 1.45];
  cues.parts("card").forEach((el, k) => cues.move(el, UP, from[k] ?? 0, 0.36, POP));
  cues.parts("gain").forEach((el, k) => cues.move(el, GROW, (from[k] ?? 0) + 0.3, 0.26, POP));
  let sum = 0;
  const total: [number, string][] = [[0, "0"]];
  matches.forEach((m, k) => {
    sum += m.points;
    total.push([(from[k] ?? 0) + 0.42, String(sum)]);
    cues.say((from[k] ?? 0) + 0.34, () => heard(m.won ? "land" : "tick"));
  });
  // Two looks for what these three have brought, and two more as it goes on.
  const lands = [2.9, 3.5, 4.4, 5.3];
  looks.slice(2).forEach((stop, k) => total.push([(lands[k + 2] ?? 0) - 0.3, String(stop.at)]));
  count(cues, cues.part("total"), total);
  cues.parts("tile").forEach((el, k) => cues.move(el, UP, 1.7 + 0.07 * k, 0.36));
  hop(cues, "ball", [[-14, 40], ...places.map(([x, y]): Point => [x + 40, y + 9])], [2.35, ...lands], [14, 13, 9, 13]);
  cues.parts("lit").forEach((el, k) => cues.move(el, SHOWN, lands[k] ?? 0, 0.12, "linear"));
  cues.parts("art").forEach((el, k) => {
    cues.move(el, [{ opacity: 0.4, transform: "scale(0.86)" }, { opacity: 1, transform: "scale(1.12)", offset: 0.45 }, { opacity: 1, transform: "none" }], lands[k] ?? 0, 0.42, "ease-out");
    cues.say(lands[k] ?? 0, () => heard("open", k));
  });
}

// ---- three goals a day

/** A goal that takes more letters is set smaller. */
const LONG_GOAL = 25;

const strip = (words: string, of: string, name: string, y: number): string => {
  const said = `<b${words.length > LONG_GOAL ? ' class="is-long"' : ""}>${words}</b>`;
  return `<div class="st-strip" data-p="${name}" style="${at(3, y, 94, 16)}"><i class="st-plate"></i>${said}<span data-p="${name}-of">${of}</span><i class="st-on" data-p="${name}-fill"><i class="st-lit"></i>${said}</i><i class="st-tick" data-p="${name}-tick">${ICONS.tick}</i></div>`;
};

function goals(cues: Cues, view: StoryView, heard: Heard): void {
  const { season, told } = view;
  const [today, tomorrow] = [goalsOf(season.day), goalsOf(season.day + 1)];
  const all = (which: readonly (typeof today)[number][], name: string): string => which.map((goal, k) => strip(wordsOf(goal), `0 of ${goal.need}`, name, 14 + 20 * k)).join("");
  cues.stage.innerHTML = `<b class="st-chip" data-p="today" style="${at(33, 0, 34, 10)}">${LABELS.today}</b><b class="st-chip is-next" data-p="tomorrow" style="${at(33, 0, 34, 10)}">${LABELS.tomorrow}</b>${all(today, "old")}${all(tomorrow, "new")}${worth(view, VERIFYING.goals, 3 * GOAL)}`;
  cues.move("today", GROW, 0.05, 0.3, POP);
  const olds = cues.parts("old");
  olds.forEach((el, k) => cues.move(el, ACROSS, 0.1 + 0.09 * k, 0.4));
  const begins = [0.75, 1.6, 2.45];
  today.forEach((goal, k) => {
    const from = begins[k] ?? 0;
    cues.move(cues.parts("old-fill")[k] as HTMLElement, [{ clipPath: "inset(-8% 104% -20% -4%)" }, { clipPath: "inset(-8% -4% -20% -4%)" }], from, 0.62, goal.need > 1 ? `steps(${Math.min(goal.need, 8)}, end)` : "ease-in");
    cues.move(cues.parts("old-of")[k] as HTMLElement, [{ opacity: 1 }, { opacity: 0 }], from + 0.62, 0.05, "linear");
    cues.move(cues.parts("old-tick")[k] as HTMLElement, GROW, from + 0.62, 0.3, POP);
    cues.move(olds[k] as HTMLElement, [{ transform: "none" }, { transform: "scale(1.035)", offset: 0.4 }, { transform: "none" }], from + 0.6, 0.3, "ease-out");
    cues.say(from + 0.62, () => heard("open", k));
  });
  for (const el of [...cues.parts("new-fill"), ...cues.parts("new-tick")]) el.style.opacity = "0";
  pay(cues, heard, told, 3.35);
  // And the next morning there are three new ones.
  const morning = 5.1;
  cues.move("today", [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(-70%)" }], morning, 0.3, "ease-in");
  cues.move("tomorrow", [{ opacity: 0, transform: "translateX(70%)" }, { opacity: 1, transform: "none" }], morning + 0.2, 0.34);
  olds.forEach((el, k) => cues.move(el, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(-90%)" }], morning + 0.06 * k, 0.3, "ease-in"));
  cues.parts("new").forEach((el, k) => cues.move(el, [{ opacity: 0, transform: "translateX(80%)" }, { opacity: 1, transform: "none" }], morning + 0.26 + 0.08 * k, 0.4));
  cues.say(morning, () => heard("whoosh"));
}

// ---- five days a week

/** The days of the example that are played. Two are not, and nothing is lost by it. */
const PLAYED = [0, 1, 3, 4, 6];

function days(cues: Cues, view: StoryView, heard: Heard): void {
  const { told } = view;
  const wide = 13;
  const place = (k: number): number => 0.6 + 14.3 * k;
  const y = 44;
  const tiles = DAYS.map((day, k) => `<div class="st-day" data-p="day" style="${at(place(k), y, wide, 28)}"><i class="st-plate"></i>${PLAYED.includes(k) ? `<i class="st-lit" data-p="lit"></i><i class="st-had" data-p="had">${img(BALL_FILE)}</i>` : ""}<b>${day}</b></div>`);
  cues.stage.innerHTML = `<div class="st-sum is-large" style="${at(15, 1, 70, 17)}"><span data-p="total"></span><small>${LABELS.matchDays}</small></div>${tiles.join("")}${ball()}${worth(view, VERIFYING.days, FIVE_DAYS)}`;
  cues.parts("day").forEach((el, k) => cues.move(el, UP, 0.08 + 0.05 * k, 0.36, POP));
  // A day that is left out is only a longer way through the air.
  const lands = [1, 1.5, 2.25, 2.75, 3.5];
  hop(cues, "ball", [[-12, 34], ...PLAYED.map((k): Point => [place(k) + wide / 2, y + 1]), [112, 60]], [0.45, ...lands, 4.1], [12, 10, 15, 10, 15, 22]);
  cues.move("ball", [{ opacity: 1 }, { opacity: 0 }], 3.9, 0.18, "linear");
  count(cues, cues.part("total"), [[0, "0 of 5"], ...lands.map((t, k): [number, string] => [t, `${k + 1} of 5`])]);
  cues.parts("lit").forEach((el, k) => cues.move(el, SHOWN, lands[k] ?? 0, 0.12, "linear"));
  cues.parts("had").forEach((el, k) => {
    cues.move(el, GROW, (lands[k] ?? 0) + 0.02, 0.32, POP);
    cues.say(lands[k] ?? 0, () => heard("open", k));
  });
  pay(cues, heard, told, 4.1);
}

// ---- the Weekly Cup

function week(cues: Cues, { season, own }: StoryView, heard: Heard): void {
  // The rivals of this very week. The results are an example: the last one is lost, and then won.
  const results = [["17:9"], ["15:12"], ["11:14", "19:16"]] as const;
  const rows = matchesOf(season.week, own).map(({ level, rival }, k) => {
    const [first, again] = results[k] ?? results[0];
    return `<div class="st-tie" data-p="tie" style="${at(3, 62 + 17 * k, 94, 14.5)}"><i class="st-plate"></i><i class="st-lit" data-p="lit"></i><span>${bars(level + 1)}<b>${weekLevel(level)}</b></span>${img(crestFile(rival))}<strong>${TEAMS[rival].name}</strong><em data-p="${again ? "lost" : "won"}" class="${again ? "is-lost" : ""}">${first}</em>${again ? `<em data-p="again">${again}</em>` : ""}<i class="st-tick" data-p="tick">${ICONS.tick}</i></div>`;
  });
  const court = courtOfWeek(season.week);
  cues.stage.innerHTML = `<div class="st-court" data-p="court" style="${at(7, 5, 86, 49)}">${img(courtFile(court))}<b>${COURT_LABELS[court]}</b></div><i class="st-rays" data-p="rays" style="${at(-20, -40, 140, 140)}"></i><div class="st-cup" data-p="cup" style="${at(28, -1, 44, 61.2)}">${img(WEEKLY_FILE)}<s></s><s></s><s></s></div>${rows.join("")}`;
  cues.move("court", GROW, 0.05, 0.4);
  cues.parts("tie").forEach((el, k) => cues.move(el, ACROSS, 0.1 + 0.12 * k, 0.42));
  const [easy, medium] = cues.parts("won");
  const stamped = (el: HTMLElement | undefined, row: number, when: number): void => {
    if (!el) return;
    cues.move(el, STAMP, when - 0.18, 0.18, FALL);
    cues.move(cues.parts("tie")[row] as HTMLElement, SHAKE, when, 0.26, "linear");
    cues.say(when, () => heard("stamp"));
  };
  const won = (row: number, when: number): void => {
    cues.move(cues.parts("lit")[row] as HTMLElement, SHOWN, when, 0.12, "linear");
    cues.move(cues.parts("tick")[row] as HTMLElement, GROW, when + 0.08, 0.28, POP);
    cues.say(when + 0.1, () => heard("open", row));
  };
  stamped(easy, 0, 1);
  won(0, 1);
  stamped(medium, 1, 1.75);
  won(1, 1.75);
  stamped(cues.part("lost"), 2, 2.5);
  // Again, as often as somebody likes.
  cues.move("lost", [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-70%)" }], 3.35, 0.22, "ease-in");
  stamped(cues.part("again"), 2, 3.75);
  won(2, 3.75);
  const rise = 4.15;
  cues.move("court", [{ opacity: 1, transform: "none" }, { opacity: 0.42, transform: "scale(0.94)" }], rise, 0.4);
  cues.move("rays", [{ opacity: 0, transform: "scale(0.4)" }, { opacity: 1, transform: "none" }], rise, 0.8);
  cues.move("cup", [{ opacity: 0, transform: "translateY(64%) scale(0.72)" }, { opacity: 1, offset: 0.3 }, { opacity: 1, transform: "none" }], rise, 0.62, "cubic-bezier(0.2, 1.3, 0.3, 1)");
  cues.sway("cup", [{ transform: "translateY(0)" }, { transform: "translateY(-3%)" }], 1.1, rise + 0.7);
  cues.stage.querySelectorAll(".st-cup s").forEach((s, k) => cues.move(s, [{ opacity: 0, transform: "scale(0.2)" }, { opacity: 1, transform: "scale(1) rotate(30deg)", offset: 0.4 }, { opacity: 0, transform: "scale(0.2) rotate(80deg)" }], rise + 0.6 + 0.45 * k, 0.7, "linear"));
  cues.say(rise + 0.3, () => heard("swish"));
}

// ---- the league

/** Ten matches of one week of the example. */
const TEN = [30, 30, 20, 20, 20, 20, 10, 10, 10, 5];

function league(cues: Cues, _: StoryView, heard: Heard): void {
  const wide = 18.6;
  const place = (k: number): Point => [1 + 19.85 * k, 80 - 13.4 * k];
  const steps = DIVISIONS.map((name, k) => {
    const [x, y] = place(k);
    return `<div class="st-step" data-p="step" style="${at(x, y, wide, 96 - y)}"><i class="st-plate"></i><i class="st-lit" data-p="lit"></i><b>${name}</b></div><i class="st-badge" data-p="badge" style="${at(x - 1.7, y - 20, 22)}">${badge(k)}</i>`;
  });
  const slots = TEN.map((n, k) => `<div class="st-slot" style="${at(1 + 9.9 * k, 101, 9, 9.6)}"><i data-p="slot">${n}</i></div>`);
  cues.stage.innerHTML = `<div class="st-leaf" data-p="leaf" style="${at(3, 4, 33, 27)}"><b>${LABELS.monday}</b><span data-p="week"></span></div>${steps.join("")}${slots.join("")}${ball()}`;
  cues.parts("step").forEach((el, k) => cues.move(el, UP, 0.06 * k, 0.38));
  cues.parts("badge").forEach((el, k) => cues.move(el, [{ opacity: 0, transform: "translateY(-60%)" }, { opacity: 0.55, transform: "scale(0.86)" }], 0.12 + 0.06 * k, 0.4));
  cues.move("leaf", GROW, 0.2, 0.36, POP);
  // Each week: ten matches, a Monday, and one step up.
  const lands = [0.95, 2.3, 3.45, 4.5, 5.5];
  const weeks: [number, string][] = lands.map((t, k) => [k === 0 ? 0 : t - 0.34, `Week ${k + 1}`]);
  count(cues, cues.part("week"), weeks);
  const slotsFilled = cues.parts("slot");
  const all = 5.9;
  slotsFilled.forEach((el, k) => {
    const frames: Keyframe[] = [{ opacity: 0, transform: "scale(0.3)", offset: 0 }];
    lands.slice(1).forEach((land, w) => {
      const from = (lands[w] ?? 0) + 0.12;
      const each = (land - 0.42 - from) / TEN.length;
      const full = from + each * k;
      const clear = land - 0.12;
      frames.push({ opacity: 0, transform: "scale(0.3)", offset: full / all }, { opacity: 1, transform: "none", offset: Math.min(clear - 0.01, full + 0.12) / all }, { opacity: 1, transform: "none", offset: clear / all });
      // The last week's stay.
      if (w < lands.length - 2) frames.push({ opacity: 0, transform: "scale(0.3)", offset: (clear + 0.08) / all });
    });
    cues.move(el, frames, 0, all, "linear");
  });
  for (const land of lands.slice(1)) {
    cues.move("leaf", [{ transform: "none" }, { transform: "scale(1.12) rotate(-4deg)", offset: 0.4 }, { transform: "none" }], land - 0.36, 0.3, "ease-out");
    cues.say(land - 0.36, () => heard("tick"));
  }
  // It rests at the edge of a step for a week, ready for the next. From the last there is no further: it goes into the badge.
  const last = lands.length - 1;
  hop(cues, "ball", [[-14, 70], ...lands.map((_t, k): Point => [place(k)[0] + (k === last ? wide / 2 : wide - 2), place(k)[1] + 0.5])], [0.45, ...lands], [10, 0, 0, 0, 0]);
  cues.move("ball", [{ opacity: 1 }, { opacity: 0 }], (lands[last] ?? 0) - 0.04, 0.12, "linear");
  cues.parts("lit").forEach((el, k) => cues.move(el, SHOWN, lands[k] ?? 0, 0.12, "linear"));
  cues.parts("badge").forEach((el, k) => {
    cues.move(el, [{ opacity: 0.55, transform: "scale(0.86)" }, { opacity: 1, transform: "scale(1.24)", offset: 0.4 }, { opacity: 1, transform: "none" }], lands[k] ?? 0, 0.44, "ease-out");
    cues.say(lands[k] ?? 0, () => heard("open", k));
  });
}

// ---- what it brings

function app(cues: Cues, view: StoryView, heard: Heard): void {
  const { rows } = view;
  // What everybody can reach: the day, the week and the league.
  const lines = rows.slice(0, 4).map(({ kind, what, amount }, k) => `<div class="st-pay is-${kind}" data-p="line" style="${at(3, 41 + 14.6 * k, 94, 12.6)}"><i class="st-plate"></i>${kind === "atos" ? COIN : BOLT}<b>${what}</b><strong>${amount}</strong></div>`);
  cues.stage.innerHTML = `<i class="st-rays" data-p="rays" style="${at(-20, -52, 140, 140)}"></i><div class="st-prize" data-p="coin" style="${at(14, 0, 33)}">${COIN}<b>${LABELS.verifying}</b></div><div class="st-prize is-force" data-p="bolt" style="${at(55, 0, 33)}">${BOLT}<b>${LABELS.force}</b></div>${lines.join("")}<em class="st-yet" data-p="yet" style="${at(22, 101, 56, 11)}">${stamp(view)}</em>`;
  cues.move("rays", [{ opacity: 0, transform: "scale(0.5)" }, { opacity: 1, transform: "none" }], 0.1, 0.9);
  for (const [name, from, turn] of [["coin", 0.15, 180], ["bolt", 0.45, 0]] as const) {
    const [art, words] = cues.part(name).children;
    cues.move(art as Element, [{ opacity: 0, transform: `translateY(-80%) rotate(-${turn}deg) scale(0.5)` }, { opacity: 1, transform: "none" }], from, 0.55, POP);
    cues.move(words as Element, GROW, from + 0.35, 0.3, POP);
  }
  cues.say(0.5, () => heard("coin"));
  cues.say(0.8, () => heard("whoosh"));
  cues.sway(cues.part("coin").firstElementChild as HTMLElement, [{ transform: "translateY(3%) rotate(-3deg)" }, { transform: "translateY(-5%) rotate(4deg)" }], 1.3, 0.9);
  cues.sway(cues.part("bolt").firstElementChild as HTMLElement, [{ transform: "translateY(-4%)" }, { transform: "translateY(4%)" }], 1.1, 0.95);
  cues.parts("line").forEach((el, k) => {
    cues.move(el, ACROSS, 1.2 + 0.42 * k, 0.4);
    cues.say(1.3 + 0.42 * k, () => heard("tick", k));
  });
  cues.move("yet", STAMP, 3.35, 0.2, FALL);
  cues.say(3.55, () => heard("stamp"));
}

export const DRAWN: Readonly<Record<SceneId, Draw>> = { play, points, goals, days, week, league, app };
