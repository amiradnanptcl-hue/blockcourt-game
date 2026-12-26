// The still pictures of the front page, and its three phones that play. `plates.show(name)` puts one on the page and says how
// large it is, and tools/page/plates.mjs takes it.
import { SHOOT_FILE } from "/src/ui/brand.ts";

const given = new URLSearchParams(location.search), root = document.querySelector("#film"), four = (n) => String(n).padStart(4, "0");
const from = (desk, name) => `http://127.0.0.1:${given.get(desk)}/plates/${name}`;
const load = async (url) => createImageBitmap(await (await fetch(url)).blob());
const SIGN = `<svg viewBox="0 0 44 50" aria-hidden="true"><path d="M5 5.5v39a3.4 3.4 0 0 0 5.2 2.9l31-19.500a3.400 3.400 0 0 0 0-5.800l-31-19.500A3.400 3.400 0 0 0 5 5.500z" fill="FILL"/></svg>`;
const sign = (fill) => SIGN.replace("FILL", fill);

/** A picture that fills a frame, with what is to be seen of it in the middle: `x` is where that is, from 0 to 1. */
async function fill(canvas, url, x, zoom = 1, y = 0.5) {
  const p = await load(url), c = canvas.getContext("2d"), s = Math.max(canvas.width / p.width, canvas.height / p.height) * zoom, w = p.width * s, h = p.height * s; c.imageSmoothingQuality = "high";
  c.drawImage(p, Math.min(0, Math.max(canvas.width - w, canvas.width / 2 - x * w)), Math.min(0, Math.max(canvas.height - h, canvas.height / 2 - y * h)), w, h);
}

const COURTS = [["The Arena", "arenaOpen/0100", 0.56, 40], ["The Street", "streetOpen/0098", 0.375, 588], ["The Beach", "beachOpen/0099", 0.6, 1148]];
const PARTS = [
  // left, top, name, whether the match itself runs there, and a line about it
  [30, 126, "Your Phone", true, "Your own inputs count at once"],
  [474, 126, "Match Server", false, "Passes inputs on, keeps the record and compares both phones"],
  [918, 126, "Their Phone", true, "Rewinds, and replays with yours in place"],
  [30, 546, "Your Phone", true, "Sends what was pressed, never a score"],
  [474, 546, "Season Server", true, "Plays the match again and counts for itself"],
  [918, 546, "The Tables", false, "This week, the season and the Weekly Cup"],
];

const PLATES = {
  play: { size: [486, 142], html: `<div class="press has-ball"><i></i><span>Play Now</span><img src="${SHOOT_FILE}" alt=""></div>` },
  watch: { size: [596, 142], html: `<div class="press is-cool"><i></i>${sign("#ffd23c")}<span>Watch the Film</span></div>` },
  courts: {
    size: [1680, 700],
    html: COURTS.map(([name, , , left]) => `<div class="court"><canvas width="1680" height="700"></canvas><b class="lit" style="left:${left}px" data-text="${name}"><em>${name}</em></b></div>`).join("") + [560, 1120].map((x) => ["#ff2a86", "#fc6812", "#ffe04a"].map((c, i) => `<i class="band" style="left:${x - 13 + 9 * i}px;background:${c}"></i>`).join("")).join(""),
    async then() {
      const lean = 700 * Math.tan(Math.PI / 18) * 0.5;
      await Promise.all([...root.querySelectorAll(".court")].map(async (court, i) => {
        const [, take, x] = COURTS[i], l = i * 560, r = l + 560, box = document.createElement("canvas"); box.width = 720; box.height = 700;
        court.style.clipPath = `polygon(${i ? l + lean : 0}px 0, ${i < 2 ? r + lean : 1680}px 0, ${i < 2 ? r - lean : 1680}px 100%, ${i ? l - lean : 0}px 100%)`;
        await fill(box, from("film", `${take}.jpg`), x, 1.12, 0.56); court.querySelector("canvas").getContext("2d").drawImage(box, l - 80 + (i === 0 ? 40 : i === 2 ? -40 : 0), 0);
      }));
    },
  },
  still: {
    size: [1280, 720], html: `<canvas class="full" width="1280" height="720"></canvas><div class="sign"><i></i>${sign("#1a0638")}</div>`,
    then: () => fill(root.querySelector("canvas"), from("film", "arenaDunk/0047.jpg"), 0, 1.3, 0.47),
  },
  built: {
    size: [1280, 926],
    html: `<div class="full ground built"><h2 style="top:42px">Online, Two Phones Play the Same Match</h2><h2 style="top:462px">Against the Computer, a Server Plays It Again</h2>
      <svg viewBox="0 0 1280 926" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"><defs><marker id="to" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="4.6" markerHeight="4.6" orient="auto-start-reverse"><path d="M1 1.500 10.500 6 1 10.500z" fill="#fff" stroke="none"/></marker></defs>
        ${["M373 210h90", "M463 290h-90", "M817 210h90", "M907 290h-90", "M463 640h-90", "M373 712h90", "M817 676h90"].map((d) => `<path d="${d}" marker-end="url(#to)"/>`).join("")}</svg>
      ${[[353, 234, "Inputs"], [797, 234, "Inputs"], [353, 594, "Seed"], [353, 726, "Inputs"], [797, 630, "Points"]].map(([x, y, t]) => `<span class="goes" style="left:${x}px;top:${y}px">${t}</span>`).join("")}
      ${PARTS.map(([x, y, name, runs, says]) => `<div class="part${runs ? "" : " is-plain"}" style="left:${x}px;top:${y}px"><i></i><b>${name}</b>${runs ? "<code>src/sim</code>" : ""}<p>${says}</p></div>`).join("")}
      <p class="key"><code>src/sim</code> is the same code in every place: 120 steps a second, no dice and no clock</p></div>`,
  },
  trio: {
    size: [1600, 900],
    html: `<div class="full ground">${[[-9, 9.5, "#ff2a86"], [0.5, 3.4, "#fc6812"], [3.9, 1.5, "#ffe04a"], [94.6, 1.5, "#ffe04a"], [96.1, 3.4, "#fc6812"], [99.5, 9.5, "#ff2a86"]].map(([x, w, c]) => `<i class="beam" style="left:${x}%;width:${w}%;background:${c}"></i>`).join("")}
      ${[164, 604, 1044].map((x) => `<div class="phone" style="left:${x}px;top:18px;width:392px;height:864px;border-radius:56px"><canvas width="740" height="1684" style="width:370px;height:842px;border-radius:46px"></canvas></div>`).join("")}</div>`,
    async draw(k) {
      await Promise.all(["arena", "street", "beach"].map(async (place, i) => {
        const p = await load(from("phone", `${place}/${four(k)}.jpg`)), c = root.querySelectorAll("canvas")[i].getContext("2d", { alpha: false }), s = Math.max(740 / p.width, 1684 / p.height);
        c.imageSmoothingQuality = "high"; c.drawImage(p, (740 - p.width * s) / 2, (1684 - p.height * s) / 2, p.width * s, p.height * s); p.close();
      }));
    },
  },
};
// Each page has its name on a slab under it, as part of the picture: GitHub's tables would make every phone as wide as its caption.
const PAGES = { home: "Home", teams: "Choose Your Team", demo: "Demo", online: "Play Online", cup: "Championship", crown: "Champions", track: "Season One", leaders: "Leaderboard", results: "Results", news: "New Move", ball: "My Ball", tables: "Group Tables", season: "Today", league: "League", week: "Weekly Cup", how: "How It Works" };
for (const page of (given.get("pages") ?? "").split(",").filter((n) => PAGES[n])) PLATES[`phone-${page}`] = { size: [440, 1020], html: `<div class="phone is-alone"><img src="${from("page", `${page}.png`)}" alt=""></div><div class="name"><i></i><span>${PAGES[page]}</span></div>` };

async function show(name) {
  const plate = PLATES[name]; root.className = "is-plate"; root.style.width = `${plate.size[0]}px`; root.style.height = `${plate.size[1]}px`; root.innerHTML = plate.html;
  await document.fonts.ready; await Promise.all([...root.querySelectorAll("img")].map((i) => i.decode())); await plate.then?.();
  return plate.size;
}

await Promise.all([document.fonts.load('900 20px "Big Shoulders"'), document.fonts.load('800 20px "Big Shoulders"'), document.fonts.load('600 20px "Barlow Condensed"')]);
window.plates = { names: Object.keys(PLATES), show, draw: (name, k) => PLATES[name].draw(k) };
