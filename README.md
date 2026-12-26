<p align="center">
  <a href="https://blockcourt.vercel.app"><img src="docs/page/hero.jpg" width="100%" alt="The BlockCourt poster: two players dive for the ball in a full arena, above the name of the game"></a>
</p>

<h1 align="center">BlockCourt</h1>

<p align="center">
  <b>Five a side basketball for two thumbs, in the browser.</b><br>
  A whole match on a phone held upright: two teams of five, three courts, real ball physics,<br>
  and a friend on the other side if you send them a link.
</p>

<p align="center">
  <a href="https://blockcourt.vercel.app"><img src="docs/page/play.webp" height="68" alt="Play Now"></a>
  <a href="https://github.com/amiradnanptcl-hue/blockcourt-game/releases/download/v0.9.1/blockcourt-film.mp4"><img src="docs/page/watch.webp" height="68" alt="Watch the Film"></a>
</p>

<p align="center">
  Live at <a href="https://blockcourt.vercel.app"><b>blockcourt.vercel.app</b></a>
</p>

<p align="center">
  <a href="https://github.com/amiradnanptcl-hue/blockcourt-game/actions/workflows/checks.yml"><img src="https://github.com/amiradnanptcl-hue/blockcourt-game/actions/workflows/checks.yml/badge.svg" alt="Whether the checks pass"></a>
  <a href="LICENSE"><img src="docs/page/badges/licence.svg" alt="Code under the AGPL-3.0"></a>
  <img src="docs/page/badges/three.svg" alt="three.js 0.188">
  <img src="docs/page/badges/typescript.svg" alt="TypeScript, strict">
  <img src="docs/page/badges/node.svg" alt="Node 22.12 or later">
  <img src="docs/page/badges/packages.svg" alt="One package at run time">
</p>

<a href="https://github.com/amiradnanptcl-hue/blockcourt-game/releases/download/v0.9.1/blockcourt-film.mp4">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/page/film.jpg">
    <source type="image/avif" srcset="docs/page/film.avif">
    <img src="docs/page/film.jpg" width="100%" alt="The film of the game: dunks, blocks and moves on all three courts, the pages of the game, and the last shot of a match">
  </picture>
</a>

<p align="center">
  <sub>52 seconds, taken in the game's own engine. Here the film is silent: <a href="https://github.com/amiradnanptcl-hue/blockcourt-game/releases/download/v0.9.1/blockcourt-film.mp4">get it with sound, in full HD</a>.<br>
  Every play in it is a real moment of a match that the computer played against itself. Names and numbers on its tables are examples.</sub>
</p>

**On this page:** [The Game](#the-game), [Moves](#moves), [Courts and Teams](#courts-and-teams), [Every Page](#every-page), [Controls](#controls), [How It Is Built](#how-it-is-built), [Run It](#run-it), [Open Source](#open-source), [Where It Stands](#where-it-stands), [Documents](#documents)

## The Game

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/page/phones.jpg">
  <source type="image/avif" srcset="docs/page/phones.avif">
  <img src="docs/page/phones.jpg" width="100%" alt="Three phones side by side, with a match in the arena, on the street and at the beach">
</picture>

One thumb runs, the other does the rest. The big button is the ball itself, and it says what a press would do: Shoot, Lay-up, Dunk, Steal, Block or Jump. The camera stands behind the team that has the ball.

<table>
  <tr>
    <td valign="top" width="50%">
      <b>Three minutes a match</b><br>
      Two halves of 90 seconds, a 16-second shot clock, fouls and free throws. A tie goes to the next basket.
    </td>
    <td valign="top" width="50%">
      <b>Skill, never luck</b><br>
      Let go at the top of the jump: within about 35 ms is Perfect, within about 90 is Good. It is less from far out or with a hand in your face, and more on the first steps of Easy. Then the ball flies by physics and the ring decides. There are no hidden odds.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <b>A friend, or the computer</b><br>
      Find somebody who is online, or send a link in any chat. If nobody is there, the computer plays. It is always called the computer.
    </td>
    <td valign="top">
      <b>A rival at your level</b><br>
      Easy, Medium and Hard have five steps each, and a win takes you one up. The computer keeps it close by how well it plays, never by touching the ring, the ball or anybody's timing.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <b>A championship</b><br>
      Eight teams, two groups, semi-finals and a final. Bronze, Silver and Gold, a cup of each for every team: 24 to win.
    </td>
    <td valign="top">
      <b>Season One</b><br>
      Three goals a day, five match days a week, a Weekly Cup, a league from Bronze to Legend, and a track of sixteen looks. Every look says what it takes. None is drawn by lot, and none changes play.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <b>A Leaderboard that checks</b><br>
      The world and your country, this week and all season. A server plays every match again before it counts, so nobody can send in a score.
    </td>
    <td valign="top">
      <b>A Demo that shows, then lets you</b><br>
      Twenty-five lessons of a few seconds. Two hands play the move once, everybody walks back, and the same scene is yours.
    </td>
  </tr>
</table>

## Moves

A few are there from the start. Seven open as you play, won or lost, so every match brings something new. Online everybody has all of them.

<table>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="docs/page/moves/cross.jpg">
        <source type="image/avif" srcset="docs/page/moves/cross.avif">
        <img src="docs/page/moves/cross.jpg" width="100%" alt="A crossover on the street court">
      </picture><br>
      <b>Crossover</b><br>
      Swipe sideways. A defender who runs the wrong way loses their feet.<br>
      <sub>From the first match</sub>
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="docs/page/moves/back.jpg">
        <source type="image/avif" srcset="docs/page/moves/back.avif">
        <img src="docs/page/moves/back.jpg" width="100%" alt="A step-back at the beach">
      </picture><br>
      <b>Step-Back</b><br>
      Flick down to hop back, then shoot over whoever was coming.<br>
      <sub>Opens after 1 match</sub>
    </td>
  </tr>
  <tr>
    <td valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="docs/page/moves/lob.jpg">
        <source type="image/avif" srcset="docs/page/moves/lob.avif">
        <img src="docs/page/moves/lob.jpg" width="100%" alt="An alley-oop in the arena">
      </picture><br>
      <b>Alley-Oop</b><br>
      Pass turns gold: tap it, then tap again as the ball gets there.<br>
      <sub>Opens after 2 matches</sub>
    </td>
    <td valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="docs/page/moves/fire.jpg">
        <source type="image/avif" srcset="docs/page/moves/fire.avif">
        <img src="docs/page/moves/fire.jpg" width="100%" alt="A shot with the ball on fire">
      </picture><br>
      <b>On Fire</b><br>
      Three baskets in a row, and shots are easier until you miss.<br>
      <sub>Opens after 3 matches</sub>
    </td>
  </tr>
  <tr>
    <td valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="docs/page/moves/spin.jpg">
        <source type="image/avif" srcset="docs/page/moves/spin.avif">
        <img src="docs/page/moves/spin.jpg" width="100%" alt="A spin move on the street court">
      </picture><br>
      <b>Spin Move</b><br>
      Flick up on the run, and turn past them with the ball behind you.<br>
      <sub>Opens after 5 matches</sub>
    </td>
    <td valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="docs/page/moves/round.jpg">
        <source type="image/avif" srcset="docs/page/moves/round.avif">
        <img src="docs/page/moves/round.jpg" width="100%" alt="A dunk with a whole turn at the beach">
      </picture><br>
      <b>360 Dunk</b><br>
      Going up to dunk? Slide sideways to turn in the air.<br>
      <sub>Opens after 7 matches</sub>
    </td>
  </tr>
  <tr>
    <td valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="docs/page/moves/euro.jpg">
        <source type="image/avif" srcset="docs/page/moves/euro.avif">
        <img src="docs/page/moves/euro.jpg" width="100%" alt="A euro step on the street court">
      </picture><br>
      <b>Euro Step</b><br>
      Laying it up? Slide sideways to go round whoever waits.<br>
      <sub>Opens after 9 matches</sub>
    </td>
    <td valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="docs/page/moves/fade.jpg">
        <source type="image/avif" srcset="docs/page/moves/fade.avif">
        <img src="docs/page/moves/fade.jpg" width="100%" alt="A fadeaway in the arena">
      </picture><br>
      <b>Fadeaway</b><br>
      Pull the stick back as you shoot, out of their reach.<br>
      <sub>Opens after 12 matches</sub>
    </td>
  </tr>
</table>

## Courts and Teams

<img src="docs/page/courts.webp" width="100%" alt="The three courts side by side: the arena, the street and the beach">

The **arena** is full to the roof and has the semi-finals and the final. The **street** is a corner playground in an invented New York neighbourhood, with cabs, stoops and a train on iron legs. The **beach** has the sun going down behind one basket and the town behind the other. In all three people live their day round the match, and the crowd knows what it is looking at: a block sounds and looks different from a miss.

<img src="docs/page/teams.webp" width="100%" alt="The eight teams and their crests: Dragons, Riptide, Cobras, Voltage, Rhinos, Frost, Flamingos and Ninjas">

Teams, players and crests are all made up. Every team has two kits, its own colours and its own crowd, and all eight are equally strong: the match does not know who is playing.

## Every Page

<p align="center">
  <img src="docs/page/screens/home.webp" width="160" alt="The home screen">
  <img src="docs/page/screens/teams.webp" width="160" alt="Two captains face to face, and the eight crests">
  <img src="docs/page/screens/demo.webp" width="160" alt="A lesson of the Demo, with a hand on the ball button">
  <img src="docs/page/screens/online.webp" width="160" alt="The page for playing online"><br>
  <img src="docs/page/screens/cup.webp" width="160" alt="The knock-out rounds of a championship">
  <img src="docs/page/screens/crown.webp" width="160" alt="The captain lifts the cup">
  <img src="docs/page/screens/track.webp" width="160" alt="The sixteen looks of the season">
  <img src="docs/page/screens/leaders.webp" width="160" alt="The Leaderboard, with example names">
</p>

<details>
<summary><b>Eight more pages</b></summary>
<br>
<p align="center">
  <img src="docs/page/screens/results.webp" width="160" alt="The results of a match">
  <img src="docs/page/screens/news.webp" width="160" alt="A new move has opened">
  <img src="docs/page/screens/ball.webp" width="160" alt="The balls that stars open">
  <img src="docs/page/screens/tables.webp" width="160" alt="The group tables of a championship"><br>
  <img src="docs/page/screens/season.webp" width="160" alt="The three goals of the day">
  <img src="docs/page/screens/league.webp" width="160" alt="The league, from Bronze to Legend">
  <img src="docs/page/screens/week.webp" width="160" alt="The three matches of the Weekly Cup">
  <img src="docs/page/screens/how.webp" width="160" alt="One of the seven moving pictures of the guide">
</p>
</details>

<sub>Taken from the running game. Names, places and numbers on the tables are examples.</sub>

**In full size:** the key art, twelve stills, the crests, the name and all sixteen pages are in the [press kit](https://github.com/amiradnanptcl-hue/blockcourt-game/releases/download/v0.9.1/blockcourt-press-kit.zip).

## Controls

| | On a phone | On a keyboard |
| --- | --- | --- |
| **Run** | Drag on the left half | W A S D or the arrows |
| **Shoot, lay up, dunk** | Hold the ball button, let go at the top of the jump | Hold Space |
| **Pass** | Pass. It goes the way the stick points | Shift |
| **Crossover** | Swipe sideways on the right half | Q or E |
| **Step-Back** | Swipe down | C |
| **Spin Move** | Swipe up, on the run | V |
| **Turn in the air, or step round** | Still holding, slide sideways on the way up | Q or E |
| **Steal** | Tap the ball button as their ball comes off the floor | Space |
| **Block** | Hold the ball button and let go to jump | Hold Space |
| **Switch defender** | Switch | Shift |
| **Pause** | The button at the top | P |

## How It Is Built

The match is a small program of its own, and everything else stands round it. That one decision is why two phones can play the same match, why a server can check one, and why the tests can play hundreds of them.

<img src="docs/page/built.webp" width="100%" alt="Online, two phones run the same simulation and only inputs pass between them through the match server. Against the computer, the season server hands out a seed, gets the inputs back, plays the match again and puts the points on the tables.">

**The simulation knows nothing of the picture.** `src/sim` runs 120 steps a second, apart from the frame rate, on plain arithmetic and a seeded generator. It has no clock, no Three.js and no DOM. The same seed and the same inputs give the same match to the last bit, on any phone and on a server, and the tests hold it to that.

**Online, only inputs travel.** Your own count at once, so a shot never waits for the network. The other player's come a moment later. Until then your phone takes it that they carried on, and if they did not, it goes back up to 36 steps (300 ms) and plays forward again. That takes half a millisecond on a laptop. About once a second both phones send a hash of the whole match, and a match in which the two differ is void.

**A lost line never stops a match.** After three seconds the computer plays on for whoever is gone. They can come back until the final whistle, and their phone catches up from the record.

**A result is played again, not believed.** The season's server hands out the seed of a match, gets back what the thumbs did, and plays the match itself. The phone is not even asked for the score.

**The ball has physics of its own.** Ring, board and floor, with spin, in some three hundred lines and without a physics engine. The net never decides a shot. It only catches what has gone in.

**The art comes out of scripts.** Bodies, kits, courts, light, cups and lettering are made by Blender and Python in the background, started by `npm run art:street` and its neighbours. The players' faces, the crests, the crowd and the fronts of the street began as pictures that AI tools made for this game, of nobody real. No pack was bought, and every source has a line in [`ASSETS.md`](ASSETS.md) with its licence.

### What It May Cost, and What It Does

| | Limit | Measured |
| --- | --- | --- |
| First playable screen, compressed | 8 MB | 6.9 MB |
| The street or the beach on top | 6 MB | 2.5 MB |
| Triangles in view | 200,000 | 186,106 at the most |
| Draw calls | 100 | 68 at the most |
| Going back 36 steps with ten players | 1.5 ms on a laptop | 0.52 ms, 1.13 at worst |
| Pictures a second on a mid-range phone | 60, never below 30 | Still to be measured in play |

The build fails when a download grows past its limit, and the tests fail when anything in `src/sim` reaches for a clock, a random number or the page.

## Run It

You need [Node](https://nodejs.org) 22.12 or later, and nothing else.

```sh
git clone https://github.com/amiradnanptcl-hue/blockcourt-game.git
cd blockcourt-game
npm ci
npm run dev -- --host
```

Open the network address it prints on a phone in the same Wi-Fi, or the local one on this computer.

| Command | What it does |
| --- | --- |
| `npm run dev` | The game, with every change at once. `-- --host` opens it to the phones in the Wi-Fi |
| `npm run build` | Types, production build into `dist/`, and the size check |
| `npm run preview` | The production build, served from this computer |
| `npm test` | Everything the game promises. Many tests play whole matches, so give it some minutes |
| `npm run server` | The match server and the season's server in one, for playing online at home |
| `npm run home` | The finished game and both servers, for the phones in the house |

A few words after the address help while working on it: `?debug=1` shows the test panel (pictures a second, draw calls, triangles), `?seed=7` begins the same match every time, `?court=beach` picks the court, `?size=1` is one on one, and `?drill=1` is the shooting drill.

```
src/
  sim/        the match: rules, ball, computer players. No Three.js, no DOM, no clock
  render/     courts, players, crowd, camera, effects
  input/      touch and keyboard, turned into commands for the match
  ui/         scoreboard, menus, results, season and championship pages
  audio/      sound, music and vibration
  net/        the line to the match server, rewind and replay
  tour/       the Demo, lesson by lesson
  season/     Season One on the phone         cup/    the championship
  progress/   steps and moves that open       goals/  small goals, stars and balls
  levels/     courts, teams and levels: data, not code
  platform/   the one place that knows about the Atoshi app
server/       match server, season's server, and both on Cloudflare
tools/        art, sound, films and checks
test/         the tests, in the same folders as what they test
public/       models, pictures, sound
```

**On a host of your own:** the game is a folder of files, and the server runs with Node alone or on Cloudflare. The steps are in [`docs/hosting.md`](docs/hosting.md).

## Open Source

The code is free to read, use, change and build on, under the [GNU AGPL, version 3](LICENSE). Whoever passes on a changed version, or lets others play one over a network, shares its code too.

The art is not part of that. The models, pictures, sounds, teams and crests stay with their makers, and so do the names BlockCourt and ATOSHI: [`LICENSE-ART.md`](LICENSE-ART.md) says what you may do with them. A game of your own needs a name and a look of its own.

**Worth a look, if you build games yourself:**

- A whole match that is nothing but rules, a seed and inputs: [`src/sim/match/step.ts`](src/sim/match/step.ts), and [`test/simPurity.test.ts`](test/simPurity.test.ts), which holds it to that
- Going back and playing again online, without a package and in some three hundred lines: [`src/net/session.ts`](src/net/session.ts)
- A server that checks a match by playing it, in fifty lines: [`server/season/checker.ts`](server/season/checker.ts)
- A ball, a ring and a board without a physics engine: [`src/sim/ball.ts`](src/sim/ball.ts)
- Captured motion whose feet stay where they are put: [`src/render/footing.ts`](src/render/footing.ts)
- A leather ball drawn by the graphics chip, with no picture of leather: [`src/render/ballSkin.ts`](src/render/ballSkin.ts)
- Blender and Python that make a street without anybody opening Blender: [`tools/art/`](tools/art/)
- A film camera for a running browser game: [`tools/page/`](tools/page/)

Something wrong, or an idea? [Open an issue](https://github.com/amiradnanptcl-hue/blockcourt-game/issues/new/choose). [`CONTRIBUTING.md`](CONTRIBUTING.md) says how to work on it.

## Where It Stands

| Part | State |
| --- | --- |
| The shot, one on one, five a side, fouls and free throws | Live |
| Online play, with a friend's link and a way back after a lost line | Live |
| Arena, street and beach, with their crowds | Live |
| Demo, steps, moves that open, championship | Live |
| Season One and the checked Leaderboard | Live |
| ATOS and force for playing | Live as a test: a number on the phone, on no account and no token |
| Rooftop, college arena, the light show of the final | To come |
| Challenges and rematches online | To come |
| Inside the Atoshi app, with its players' own names | To come |
| Speed and feel on many phones, by testers from outside | To come |

Every version is one that went live, and 1.0 will be the launch inside the app. What changed when is in the [changelog](CHANGELOG.md).

## Documents

| Document | What is in it |
| --- | --- |
| [`docs/architecture.md`](docs/architecture.md) | How the code hangs together, for whoever is about to change it |
| [`docs/hosting.md`](docs/hosting.md) | How to run it yourself: at home, on a machine of your own, or on Cloudflare |
| [`docs/privacy.md`](docs/privacy.md) | What the live game keeps, and for how long |
| [`CHANGELOG.md`](CHANGELOG.md) | What changed in which version |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | How to work on it, and what has to hold before something goes in |
| [`SECURITY.md`](SECURITY.md) | What guards the game, and where to say that something does not |
| [`ASSETS.md`](ASSETS.md) | Every outside source, with its licence |
| [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) | How we treat each other here |

## Credits and Rights

Copyright 2026, the makers of BlockCourt. The code is under the [GNU AGPL, version 3](LICENSE). The art, the names and the logos are [reserved](LICENSE-ART.md).

The ATOSHI name and logo belong to ATOSHI. Teams, players and places are invented, and any likeness to real ones is by chance. The motion of the players comes from captured takes of CMU, SkillMimic, ACCAD and Mesh2Motion. Music and recorded sounds are free of rights or in the public domain. Everybody who is owed a credit has one in [`public/credits.txt`](public/credits.txt), which ships with the game.
