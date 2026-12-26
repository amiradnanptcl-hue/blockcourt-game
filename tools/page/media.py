"""Makes the files of the front page on GitHub (docs/page) of what the other scripts in this folder have taken.

  python tools/page/media.py <folder with film/, final/, plates/ and film.wav> [<part> ...]
  python tools/page/media.py <folder> release <folder for the films>
  python tools/page/media.py <folder> kit <folder for the press kit>

The parts are hero, buttons, courts, teams, built, badges, screens, moves, phones and film, and without one all of them are made.
Moving pictures are AVIF: GitHub's page shows no film, and a GIF of the same would be ten times as large and have 256 colours.
Whoever's browser does not know AVIF, or who has asked for less movement, gets the still picture beside each.
"release" makes the two films with sound that hang on a release: one to watch and to send on, under 29 MB, and the master.
"kit" packs what somebody needs who writes about the game: key art, stills without lettering, pages, crests, the name and the facts.
"""
import io
import subprocess
import sys
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "docs" / "page"
sys.path.insert(0, str(ROOT / "tools" / "art"))

# Each move's take, how many pictures of it make the loop, and the one that says the most when it stands still.
MOVES = {"cross": (79, 18), "back": (73, 41), "lob": (78, 60), "fire": (84, 30), "spin": (84, 19), "round": (78, 50), "euro": (72, 30), "fade": (71, 31)}
SCREENS = ["home", "teams", "demo", "online", "cup", "crown", "track", "leaders", "results", "news", "ball", "tables", "season", "league", "week", "how"]
# What is said of the project at a glance, in the shape of the badge that GitHub itself puts beside them.
BADGES = {"licence": ("licence", "AGPL-3.0"), "three": ("three.js", "0.188"), "typescript": ("TypeScript", "strict"), "node": ("Node", "22.12 or later"), "packages": ("packages at run time", "1")}

TO_709 = "in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709"
AS_709 = ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv"]


def run(*args: object) -> None:
    done = subprocess.run([str(a) for a in args], capture_output=True, text=True, errors="ignore")
    if done.returncode:
        raise SystemExit(done.stderr[-1500:])


def said(path: Path) -> None:
    print(f"{path.relative_to(ROOT) if path.is_relative_to(ROOT) else path}: {path.stat().st_size / 1024:.0f} KB", flush=True)


def moving(pictures: Path, count: int, width: int, height: int, crf: int, preset: int, to: Path) -> None:
    """An animated picture that goes round without end, at thirty pictures a second."""
    to.parent.mkdir(parents=True, exist_ok=True)
    run("ffmpeg", "-y", "-v", "error", "-framerate", 30, "-i", pictures / "%04d.jpg", "-frames:v", count, "-vf", f"scale={width}:{height}:flags=lanczos:{TO_709},format=yuv420p",
        "-c:v", "libsvtav1", "-preset", preset, "-crf", crf, "-svtav1-params", "tune=0:keyint=-1", *AS_709, "-loop", 0, "-f", "avif", to)
    said(to)


def still(picture: Image.Image, to: Path, width: int | None = None, quality: int = 86) -> None:
    to.parent.mkdir(parents=True, exist_ok=True)
    if width:
        picture = picture.resize((width, round(picture.height * width / picture.width)), Image.LANCZOS)
    if to.suffix == ".jpg":
        picture.convert("RGB").save(to, quality=quality, optimize=True, progressive=True)
    else:
        picture.save(to, quality=quality, method=6, exact=False)
    said(to)


def hero(_: Path) -> None:
    """The game's poster, as a shared link shows it, but larger."""
    from share import tagged

    still(tagged(Image.open(ROOT / "docs" / "brand" / "share-painting.jpg").convert("RGB")), OUT / "hero.jpg", quality=90)


def buttons(src: Path) -> None:
    for name in ("play", "watch"):
        still(Image.open(src / "plates" / f"{name}.png"), OUT / f"{name}.webp", quality=92)


def courts(src: Path) -> None:
    still(Image.open(src / "plates" / "courts.png"), OUT / "courts.webp", quality=88)


def teams(src: Path) -> None:
    """The eight of them as the film shows them, at the moment the last one has come to rest."""
    still(Image.open(src / "final" / "0798.jpg").crop((0, 40, 1920, 1040)), OUT / "teams.webp", 1600, 88)


def built(src: Path) -> None:
    still(Image.open(src / "plates" / "built.png"), OUT / "built.webp", quality=92)


def badges(_: Path) -> None:
    (OUT / "badges").mkdir(parents=True, exist_ok=True)
    for name, (what, how) in BADGES.items():
        left, right = (round(len(t) * 6.1 + 14) for t in (what, how))
        text = "".join(f'<text x="{x}" y="14" textLength="{len(t) * 6.1:.0f}">{t}</text>' for x, t in ((left / 2, what), (left + right / 2, how)))
        (OUT / "badges" / f"{name}.svg").write_text(
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{left + right}" height="20" role="img" aria-label="{what}: {how}"><title>{what}: {how}</title>'
            f'<clipPath id="r"><rect width="{left + right}" height="20" rx="3"/></clipPath><g clip-path="url(#r)"><rect width="{left}" height="20" fill="#24292f"/><rect x="{left}" width="{right}" height="20" fill="#5a21ff"/></g>'
            f'<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">{text}</g></svg>\n', encoding="utf-8", newline="\n")
        said(OUT / "badges" / f"{name}.svg")


def screens(src: Path) -> None:
    for name in SCREENS:
        still(Image.open(src / "plates" / f"phone-{name}.png"), OUT / "screens" / f"{name}.webp", quality=84)


def moves(src: Path) -> None:
    for name, (_, best) in MOVES.items():
        still(Image.open(src / "film" / name / f"{best:04d}.jpg"), OUT / "moves" / f"{name}.jpg", 640, 84)
    with ThreadPoolExecutor(2) as two:
        list(two.map(lambda m: moving(src / "film" / m[0], m[1][0], 640, 360, 38, 4, OUT / "moves" / f"{m[0]}.avif"), MOVES.items()))


def phones(src: Path) -> None:
    pictures = src / "plates" / "trio"
    still(Image.open(pictures / "0100.jpg"), OUT / "phones.jpg", quality=86)
    moving(pictures, len(list(pictures.glob("*.jpg"))), 1120, 630, 40, 5, OUT / "phones.avif")


def film(src: Path) -> None:
    still(Image.open(src / "plates" / "still.png"), OUT / "film.jpg", quality=86)
    moving(src / "final", len(list((src / "final").glob("*.jpg"))), 960, 540, 45, 5, OUT / "film.avif")


def release(src: Path, to: Path) -> None:
    to.mkdir(parents=True, exist_ok=True)
    pictures = ["-framerate", 30, "-i", src / "final" / "%04d.jpg"]
    video = ["-vf", f"scale={TO_709}:flags=lanczos+accurate_rnd,format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-profile:v", "high", "-level", "4.2", "-g", 120, *AS_709]
    sound = ["-c:a", "aac", "-ar", 48000, "-movflags", "+faststart", "-shortest"]
    light = ["-b:v", "4250k", "-maxrate", "9000k", "-bufsize", "14000k", "-passlogfile", to / "pass"]
    run("ffmpeg", "-y", "-v", "error", *pictures, *video, *light, "-pass", 1, "-an", "-f", "null", "-")
    run("ffmpeg", "-y", "-v", "error", *pictures, "-i", src / "film.wav", "-map", "0:v", "-map", "1:a", *video, *light, "-pass", 2, "-b:a", "192k", *sound, to / "blockcourt-film.mp4")
    run("ffmpeg", "-y", "-v", "error", *pictures, "-i", src / "film.wav", "-map", "0:v", "-map", "1:a", *video, "-crf", 17, "-b:a", "256k", *sound, to / "blockcourt-film-master.mp4")
    for log in to.glob("pass*"):
        log.unlink()
    for name in ("blockcourt-film.mp4", "blockcourt-film-master.mp4"):
        said(to / name)


# The stills of the press kit: take, picture of it, and what it is called there.
STILLS = [("arenaDunk", 47, "arena-dunk"), ("block", 28, "arena-block"), ("lob", 60, "arena-alley-oop"), ("fire", 30, "arena-on-fire"), ("rim", 22, "arena-last-seconds"),
          ("streetOpen", 98, "street"), ("cross", 79, "street-wall"), ("euro", 30, "street-euro-step"), ("beachOpen", 99, "beach"), ("back", 41, "beach-step-back"),
          ("round", 50, "beach-360-dunk"), ("hotDunk", 44, "beach-dunk")]
FACTS = """BLOCKCOURT

Five a side basketball for two thumbs, in the browser.
Play it: https://blockcourt.vercel.app

IN SHORT
BlockCourt is a 3D basketball game for a phone held upright. Two teams of five play two halves
of 90 seconds in a full arena, on a street court or at the beach. One thumb runs, the other
shoots, passes, steals and blocks. A shot is decided by the moment you let go and by physics,
and never by luck. You play online against another person, or against the computer.

FACTS
Kind of game    Basketball, five against five or one against one
Players         1, or 2 online
Plays on        Phones, tablets and computers, in the browser
Price           Free
Teams           Dragons, Riptide, Cobras, Voltage, Rhinos, Frost, Flamingos, Ninjas
Courts          The Arena, The Street, The Beach
Ways to play    Match, online match with a link for a friend, championship, Season One, Demo
Code            Open source, github.com/amiradnanptcl-hue/blockcourt-game
Presented by    ATOSHI

WHAT IS IN HERE
key-art.jpg     The poster
name.png        The name of the game, on nothing
teams.jpg       The eight teams
courts.jpg      The three courts
stills/         Twelve moments of real matches, 1920 x 1080, drawn by the game itself
pages/          Sixteen pages of the game as a phone shows them, 1170 x 2532
crests/         The teams' crests, on nothing

PLEASE NOTE
Teams, players and places are invented. Names, places and numbers on the tables are examples.
The poster, the crests, the players' faces, the crowd and the fronts of the street began as pictures
from AI tools, made for this game. Nobody in them is real.
ATOS and force in the game are a test balance today: a number on the phone, on no account.
The ATOSHI name and logo belong to ATOSHI. The pictures, the names and the crests are not part of
the open source: copyright 2026, the makers of BlockCourt.
Please show the pictures as they are, and only in connection with the game.
"""


def kit(src: Path, to: Path) -> None:
    import numpy as np
    from crests import CRESTS, cut, small, squared

    to.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(to / "blockcourt-press-kit.zip", "w", zipfile.ZIP_STORED) as box:
        def put(name: str, picture: Image.Image) -> None:
            data = io.BytesIO()
            if name.endswith(".jpg"):
                picture.convert("RGB").save(data, "JPEG", quality=94, subsampling=0, optimize=True)
            else:
                picture.save(data, "PNG", optimize=True)
            box.writestr(f"blockcourt-press-kit/{name}", data.getvalue())

        box.writestr("blockcourt-press-kit/facts.txt", FACTS.replace("\n", "\r\n"))
        box.write(OUT / "hero.jpg", "blockcourt-press-kit/key-art.jpg")
        # The ball is the O. Where it sits is said in src/ui/match.css (.wordmark b), in parts of the picture.
        name, ball = (Image.open(ROOT / "public" / "brand" / f"{n}.webp").convert("RGBA") for n in ("title", "title_ball"))
        wide = round(name.width * 0.2934)
        name.alpha_composite(ball.resize((wide, wide), Image.LANCZOS), (round(name.width * 0.3533), round(name.height * 0.0429)))
        put("name.png", name)
        put("teams.jpg", Image.open(src / "final" / "0798.jpg"))
        put("courts.jpg", Image.open(src / "plates" / "courts.png"))
        for take, k, name in STILLS:
            box.write(src / "film" / take / f"{k:04d}.jpg", f"blockcourt-press-kit/stills/{name}.jpg")
        for page in SCREENS:
            put(f"pages/{page}.jpg", Image.open(src / "screens" / f"{page}.png"))
        for team in CRESTS:
            colour, solid = squared(*cut(team), 800, 16)
            put(f"crests/{team}.png", Image.fromarray(np.dstack([np.clip(small(colour, 800), 0, 255), np.clip(small(solid, 800), 0, 1) * 255]).round().astype(np.uint8)))
    said(to / "blockcourt-press-kit.zip")


PARTS = {f.__name__: f for f in (hero, buttons, courts, teams, built, badges, screens, moves, phones, film)}

if __name__ == "__main__":
    source, wanted = Path(sys.argv[1]), sys.argv[2:]
    if wanted[:1] == ["release"]:
        release(source, Path(wanted[1]))
    elif wanted[:1] == ["kit"]:
        kit(source, Path(wanted[1]))
    else:
        for part in wanted or PARTS:
            PARTS[part](source)
