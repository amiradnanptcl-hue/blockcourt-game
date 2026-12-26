# The Front Page's Pictures and Films

Everything in `docs/page/`, and the films and the press kit on the releases, is made here out of the running game. Only the poster (`hero`) is a painting from AI tools with our own name and logo on it, and that painting is not in the public repository. After a change to a court, a kit or a page of the game, make again what shows it.

You need Windows with Edge (`tools/ad/window.mjs` drives a window nobody sees), Python with Pillow, NumPy, SciPy and SoundFile, and ffmpeg with x264, AV1 and AAC. Start `npm run dev` first, and `npm run server` too for the pages about other people. `out` is a folder outside the repository.

```
node   tools/page/film.mjs    out/film <shot> …      wide shots of real matches, picture by picture (shots.js)
node   tools/page/phone.mjs   out/phone <take> …     a match as a phone shows it, with two thumbs (thumbs.js)
node   tools/page/screens.mjs out/screens            the game's own pages
node   tools/page/cut.mjs     out out/final          the film put together (plan.json says what comes when)
node   tools/page/film.mjs    out heard > heard.json what can be heard in it, and when
python tools/page/sound.py    heard.json out/film.wav
node   tools/page/plates.mjs  out out/plates         buttons, courts, diagram and the phones for the page
python tools/page/media.py    out                    makes docs/page/ of it all
python tools/page/media.py    out release <folder>   makes the films for the release
python tools/page/media.py    out kit <folder>       packs the press kit for it
```

Every script says at its top what else it can do. `QUICK=1` gives a small, coarse take to judge a camera by.

Three things to keep: the plays are real moments of matches that the computer plays against itself, names and numbers on tables are examples and the page says so, and no file is bigger than it has to be, because the whole front page is loaded at once.
