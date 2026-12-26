# The sound of the front page's film: the game's own tune cut to the picture, every bounce, block and net where the simulation says it was, and
# the crowds. Brought to the loudness that phones and players expect.
#   python tools/page/sound.py <heard.json> <out.wav> [<the tune's original>]
# heard.json is what `node tools/page/film.mjs <folder> heard` says. Without the original the tune is the one the game plays. "Make Funk" is by HoliznaCC0 (CC0), and bounces, nets, shoes
# and crowds are the recordings in public/audio (ASSETS.md). Blows, whooshes and bells are made here out of sines and noise.
import json, os, re, subprocess, sys
import numpy as np, soundfile as sf
from scipy.ndimage import maximum_filter1d, uniform_filter1d
from scipy.signal import butter, fftconvolve, istft, resample_poly, sosfilt, stft

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, "..", "..")
PLAN = json.load(open(os.path.join(HERE, "plan.json"), encoding="utf-8")); HEARD = json.load(open(sys.argv[1], encoding="utf-8")); OUT = sys.argv[2]
R, FPS, BPM = 48000, PLAN["fps"], PLAN["bpm"]; B = 60 / BPM; T = lambda beat: beat * B; LONG = T(PLAN["end"]); N = int(LONG * R)

db = lambda x: 10 ** (x / 20)
secs = lambda s: int(round(s * R))
line = lambda s: np.arange(secs(s)) / R
rand = lambda seed: np.random.default_rng(seed)
def stereo(x, pan=0.0):
    if x.ndim == 2: return x
    a = (np.asarray(pan) + 1) * np.pi / 4; return np.stack([x * np.cos(a), x * np.sin(a)], 1) * 1.414
def cut(x, kind, f, order=2): return sosfilt(butter(order, f, btype=kind, fs=R, output="sos"), x, axis=0)
def edge(x, a=0.003, b=0.012):
    x = x.copy(); i, j = min(len(x), max(1, secs(a))), min(len(x), max(1, secs(b))); u, v = 0.5 - 0.5 * np.cos(np.pi * np.arange(i) / i), 0.5 + 0.5 * np.cos(np.pi * np.arange(j) / j)
    if x.ndim == 2: u, v = u[:, None], v[:, None]
    x[:i] *= u; x[-j:] *= v; return x
def norm(x): return x / (np.abs(x).max() + 1e-9)
def noise(s, seed, two=False): return rand(seed).standard_normal((secs(s), 2) if two else secs(s))

class Bus:
    def __init__(self): self.x = np.zeros((N + 5 * R, 2))
    def put(self, t, x, gain=0.0, pan=0.0):
        x = stereo(x, pan) * db(gain); i = secs(t)
        if i < 0: x, i = x[-i:], 0
        n = min(len(x), len(self.x) - i)
        if n > 0: self.x[i:i + n] += x[:n]

# ---- rooms and made sounds ---------------------------------------------------------------------------------------------------------------
def room(s, dark, seed, early=0.004):
    t = line(s * 1.3); x = noise(s * 1.3, seed, True) * (np.exp(-6.9 * t / s) * np.clip(t / early, 0, 1))[:, None]; x = cut(cut(x, "low", dark), "high", 190); return x / np.sqrt((x ** 2).sum(0))
HALL, SMALL, HUGE = room(1.9, 5200, 1, 0.02), room(0.42, 7000, 2), room(3.2, 3600, 3, 0.03)
def wet(x, ir, k, dry=1.0): x = stereo(x); y = np.stack([fftconvolve(x[:, c], ir[:, c]) for c in (0, 1)], 1) * k; y[: len(x)] += x * dry; return y
def sweep(s, path, width=0.6, seed=0):
    f, t, Z = stft(noise(s, 100 + seed, True).T, R, nperseg=1024, noverlap=768); c = np.log2(path(np.clip(t / s, 0, 1)))
    _, y = istft(Z * np.exp(-0.5 * ((np.log2(np.maximum(f, 20))[:, None] - c[None]) / width) ** 2)[None], R, nperseg=1024, noverlap=768); y = y[:, : secs(s)].T
    return y if len(y) == secs(s) else np.pad(y, ((0, secs(s) - len(y)), (0, 0)))
def whoosh(s=0.5, low=260, high=3800, peak=0.62, seed=0, way=0.0, sharp=3.2):
    """Something flies past: loudest and brightest at `peak`. `way` is where it goes: 1 from left to right."""
    q = np.linspace(0, 1, secs(s)); y = sweep(s, lambda u: low * (high / low) ** np.exp(-((u - peak) / 0.27) ** 2), 0.62, seed)
    a = np.where(q < peak, (q / peak) ** sharp, np.exp(-(q - peak) * 7.5)) * np.clip((1 - q) * 12, 0, 1); y = y * a[:, None]; pan = way * np.clip((q - peak) * 2.4, -1, 1)
    return norm(np.stack([y[:, 0] * np.cos((pan + 1) * np.pi / 4), y[:, 1] * np.sin((pan + 1) * np.pi / 4)], 1))
def boom(s=1.2, top=190, low=43, decay=0.32, hard=2.4, bite=0.5, seed=5):
    t = line(s); x = np.tanh(hard * np.sin(2 * np.pi * np.cumsum(low + (top - low) * np.exp(-t / 0.032)) / R) * np.exp(-t / decay)) / np.tanh(hard)
    return norm(edge(x + bite * (0.9 * cut(noise(s, seed), "band", [160, 620]) * np.exp(-t / 0.055) + 0.5 * cut(noise(s, seed + 1), "band", [900, 5200]) * np.exp(-t / 0.009)), 0.0006, 0.05))
def blow(size=1.0, seed=5):
    t = line(1.0); crack = cut(noise(1.0, seed + 9, True), "band", [1500, 9000]) * (np.exp(-t / 0.05) + 0.25 * np.exp(-t / 0.22))[:, None]
    x = stereo(boom(1.3, 210, 42, 0.36 * size, 2.6, 0.7, seed)); x[: len(crack)] += 0.16 * crack; return norm(wet(x, HALL, 0.3))
def slam(seed=5): return norm(wet(boom(0.4, 260, 75, 0.07, 2.2, 1.0, seed), SMALL, 0.35))
def heart():
    a = boom(0.36, 105, 46, 0.085, 1.7, 0.42, 21); x = np.zeros(secs(0.62)); x[: len(a)] += a; i = secs(0.2); x[i:i + len(a)] += 0.62 * a; return x
def bell(f, s=1.0, parts=((1, 1, 1), (2.0, 0.42, 0.6), (3.01, 0.22, 0.42), (4.17, 0.13, 0.3), (5.43, 0.08, 0.2))):
    t = line(s); return edge(sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / (s * 0.34 * d)) for r, a, d in parts), 0.0012, 0.02)
def shimmer(notes=(880, 1318.5, 1760, 2637), s=1.7, seed=0):
    x = np.zeros((secs(s + 0.3), 2)); g = rand(seed)
    for i, f in enumerate(notes): y = stereo(bell(f, s) * (0.8 ** i), g.uniform(-0.8, 0.8)); k = secs(0.018 * i); x[k:k + len(y)] += y
    return norm(wet(x, HALL, 0.55))
def riser(s, low=260, high=7600, curve=2.4, note=110, seed=1):
    q = np.linspace(0, 1, secs(s)); y = norm(sweep(s, lambda u: low * (high / low) ** u, 0.75, seed)); f = note * 2 ** (2 * q ** 1.4); p = np.cumsum(f) / R; saw = sum(((p * d + o) % 1) * 2 - 1 for d, o in ((1, 0), (1.006, 0.3), (0.994, 0.6), (2.003, 0.1))) / 4
    return norm(edge((0.7 * y + 0.34 * stereo(cut(saw, "low", 5200))) * (q ** curve)[:, None], 0.01, 0.006))
def suck(s=0.4, seed=8):
    x = np.zeros((secs(0.02), 2)); x[:] = noise(0.02, seed, True); y = wet(x, HUGE, 1.0, 0.0)[: secs(s)][::-1]; return norm(edge(cut(y, "high", 160), 0.02, 0.004))
def debris(s, seed=2, back=False):
    g, x = rand(seed), np.zeros((secs(s + 0.25), 2))
    for _ in range(int(150 * s) + 20):
        u = g.random() ** 1.7; y = bell(g.uniform(1900, 7600), g.uniform(0.03, 0.14)); y = y + 0.6 * cut(rand(int(g.integers(1e6))).standard_normal(len(y)), "high", 3000) * np.exp(-np.arange(len(y)) / R / 0.006); k = secs(u * s); x[k:k + len(y)] += stereo(y * g.uniform(0.15, 1) * (1 - 0.7 * u), g.uniform(-1, 1))
    x = norm(x); return edge(x[::-1], 0.02, 0.004) if back else x
def pop(f=520, s=0.16): t = line(s); return edge(np.sin(2 * np.pi * np.cumsum(f * (0.55 + 0.75 * np.clip(t / 0.05, 0, 1))) / R) * np.exp(-t / 0.035), 0.001, 0.02)

# ---- the game's own recordings -----------------------------------------------------------------------------------------------------------
TAKES, PACKS, place = {}, {}, None
for row in open(os.path.join(ROOT, "src/audio/takes.ts"), encoding="utf-8"):
    if m := re.match(r"  (\w+): \{$", row): place = m[1]
    elif place and (m := re.match(r"    (\w+): \[(.+)\],$", row)): TAKES[place, m[1]] = [tuple(map(float, p)) for p in re.findall(r"\[([\d.]+), ([\d.]+)\]", m[2])]
def pack(where):
    if where not in PACKS:
        x, r = sf.read(os.path.join(ROOT, f"public/audio/{where}.mp3"), always_2d=True); zero = np.argmax(np.abs(x[: int(0.1 * r)]).max(1)); x = x[zero:]; PACKS[where] = resample_poly(x, 160, 147, axis=0) if r == 44100 else resample_poly(x, R // 8000, r // 8000, axis=0)
    return PACKS[where]
def take(where, what, i=0, start=0.0, long=None):
    """One recorded take. Everything in a file is counted from the click it opens with."""
    all_ = TAKES[where, what]; a, s = all_[i % len(all_)]; s = min(long or 99, s - start); y = pack(where)[secs(a + start): secs(a + start + s)]; return edge(np.repeat(y, 2, 1) if y.shape[1] == 1 else y, 0.002, 0.02 if long is None else min(0.35, s / 3))

# ---- the tune ----------------------------------------------------------------------------------------------------------------------------
def tune():
    """What bar of the tune is heard when. It opens with the hall, holds its breath for the last shot, and comes back with the crowd."""
    if len(sys.argv) > 3:
        x, r = sf.read(sys.argv[3], always_2d=True); x = x[: int(59.9 * r)]; assert r == R
        # The beat, from the low drum, as tools/sound/build.py finds it. The groove comes in at 1.67 s, and the game's loop starts a bar later.
        low = cut(cut(x.mean(1), "low", 130), "high", 35); n = int(0.01 * R); e = np.sqrt(np.convolve(low ** 2, np.ones(n) / n)[: len(low)]); jump = np.maximum(0, e[n:] - e[:-n]); beat = B * R; phases = np.arange(0, beat, 40)
        first = phases[int(np.argmax([sum(jump[int(p + k * beat): int(p + k * beat) + 400].max() for k in range(8, 90)) for p in phases]))]; start = int(first + round((1.67 * R - first) / beat) * beat + 4 * beat)
    else: x, start = pack("music"), secs(TAKES["music", "funk"][0][0])
    x = np.repeat(x, 2, 1) if x.shape[1] == 1 else x; print(f"the tune starts at {start / R:.3f} s"); x = x / np.sqrt(np.mean(x[start: start + secs(T(64))] ** 2)) * db(-15); lap = 0.006; bus = Bus()
    #  from beat, which bar, how many beats
    for at, bar, n in ((0, 0, 64), (64, 0, 4), (72, 8, 4), (76, 15, 4), (80, 8, 4)):
        a = start + secs(T(4 * bar) - lap); y = x[max(0, a): a + secs(T(n) + 2 * lap)]; bus.put(T(at) - lap, edge(y, 2 * lap, 2 * lap))
    a = start + secs(T(32)); bus.put(T(84), wet(edge(x[a: a + secs(0.3)], 0.002, 0.16), HUGE, 0.55))
    y, t = bus.x, np.arange(len(bus.x)) / R / B
    # How open it is, and how loud: from outside the hall to its middle, and again before the end.
    keys = [(0, 260), (2.6, 900), (3.75, 3000), (4, 20000), (67.4, 20000), (68, 500), (72, 20000), (76, 20000), (76.3, 700), (79, 1500), (79.95, 5000), (80, 20000), (99, 20000)]
    f, tt, Z = stft(y.T, R, nperseg=2048, noverlap=1536); c = np.exp(np.interp(tt / B, [k[0] for k in keys], np.log([k[1] for k in keys]))); m = 1 / np.sqrt(1 + (f[:, None] / c[None]) ** 6); m[:, c > 19000] = 1
    _, z = istft(Z * m[None], R, nperseg=2048, noverlap=1536); z = z.T[: len(y)]; y = np.pad(z, ((0, len(y) - len(z)), (0, 0)))
    gain = [(0, -5), (3.7, -2), (3.72, -30), (3.97, -30), (4, 0), (67.6, 0), (68.1, -40), (71.99, -40), (72, 0), (76, 0), (76.2, -5), (79.5, -3), (79.9, -30), (79.98, -30), (80, 0.5), (99, 0.5)]
    for c in PLAN["clips"]:
        for h in c["lands"]:
            if h not in (71, 80): gain += [(h - 0.03, 0), (h + 0.02, -4.5), (h + 0.22, -3.5), (h + 0.6, 0)]
    gain.sort(); return y * db(np.interp(t, [k[0] for k in gain], [k[1] for k in gain]))[:, None]

# ---- what the picture does ---------------------------------------------------------------------------------------------------------------
E = dict(zip("Floor Rim Board Score Miss Takeoff Release Fake BallReady Over Dribble Cross Steal Block Pickup Whistle Buzzer Leap Reach Pass Catch Foul Grab Trick Shake".split(), range(1, 26))); SAID = {v: k for k, v in E.items()}
COURT = lambda name: "beach" if name in ("beachOpen", "back", "round", "steal", "hotDunk") else "street" if name in ("streetOpen", "cross", "spin", "euro") else "arena"
ROOMS = dict(arena=(HALL, 0.32), street=(SMALL, 0.3), beach=(SMALL, 0.18))
def crowd(court, size, i=0): return take(court, {"arena": "big", "street": "few", "beach": "big"}[court] if size > 1 else "cheer" if court != "street" else "few", i, 0.03)

def film(c, pic):
    """Where a picture of a take is once some of its pictures run faster, counted from the same place."""
    a, b, f = c.get("quick", (1e9, 1e9, 1)); return pic if pic <= a else a + (pic - a) / f if pic < b else pic - (b - a) * (1 - 1 / f)
def effects():
    near, far = Bus(), Bus(); clips = PLAN["clips"]; n_ = 0
    for c, after in zip(clips, [*clips[1:], dict(at=PLAN["end"])]):
        a, b = T(c["at"]), T(after["at"])
        if "take" not in c: continue
        name, court = c["take"], COURT(c["take"]); when = lambda pic: T(c["hit"][1]) + (film(c, pic) - c["hit"][0]) / FPS; ball = ("court", "floor") if court == "arena" else (court, "stone"); ir, k = ROOMS[court]; quick = HEARD[name]["speed"]
        # The place itself.
        bed = {"arena": ("arena", "murmur"), "street": ("street", "city"), "beach": ("beach", "surf")}[court]; long = b - a + 0.16; far.put(a - 0.08, edge(take(*bed, 0, 0.7 * (n_ % 5), long), 0.07, 0.07), {"arena": -5, "street": -13, "beach": -14}[court])
        if name in ("fire", "arenaDunk"): far.put(a, edge(take("arena", "roar", 0, 1.0 + n_ % 3, long), 0.1, 0.1), -15)
        grabs = [p for p, t, *_ in HEARD[name]["list"] if t == E["Grab"]]
        for p, t, who, x, y, z, *_ in HEARD[name]["list"]:
            at = when(p); n_ += 1
            if not a - 0.03 <= at < b - 0.02: continue
            what, pan, slow = SAID[t], float(np.clip(x / 9, -0.6, 0.6)), quick[min(p, len(quick) - 1)] < 0.75; r = lambda y, g, w=1.0: near.put(at, wet(y, ir, k * w * (1.7 if slow else 1)), g, pan)
            if what == "Dribble": r(take(*ball, n_), -7)
            elif what == "Floor": r(take(*ball, n_), -9)
            elif what == "Catch": r(take("court", "catch", n_), -9)
            elif what == "Pass": r(take("court", "catch", n_ + 2), -11); near.put(at, whoosh(0.3, 300, 2300, 0.3, n_ % 9), -21)
            elif what in ("Cross", "Trick"): r(take("court", "squeak" if court == "arena" else "step", n_), -10); near.put(at - 0.1, whoosh(0.36, 260, 2600, 0.5, n_ % 9, 0.6), -14)
            elif what == "Shake": r(take("court", "squeak", n_ + 1), -12)
            elif what == "Takeoff": r(take("court", "step", n_), -8); near.put(at - 0.02, whoosh(0.62, 190, 1900, 0.7, n_ % 9), -14)
            elif what == "Leap": r(take("court", "step", n_), -17)
            elif what == "Release" and not grabs: near.put(at - 0.03, whoosh(0.4, 340, 3000, 0.3, n_ % 9), -18)
            elif what == "Steal": r(take("court", "slap", n_), -3); near.put(at, slam(n_ % 50), -10)
            elif what == "Block": r(take("court", "slap", n_), 0); near.put(at, blow(0.8, 31), -5); far.put(at + 0.05, crowd(court, 2, 1), -8)
            elif what == "Rim": r(take("court", "rim", n_), -9)
            elif what == "Board": r(take("court", "board", n_), -6)
            elif what == "Grab": r(take("court", "ring", 0), -7)
            elif what == "Score" and grabs: r(take("court", "dunk", n_), 1); r(take("court", "net", n_), -5); near.put(at, blow(1.1, 40 + n_ % 7), -3); far.put(at + 0.04, crowd(court, 2, n_), {"arena": -5, "street": -4, "beach": -6}[court])
            elif what == "Score" and name != "rim": r(take("court", "net", n_), 0); near.put(at, slam(60), -9); far.put(at + 0.08, crowd(court, 2 if name == "fire" else 1, n_), -7)
        if c["at"] and not c.get("wipe"): near.put(a - 0.2, whoosh(0.34, 300, 4200, 0.6, n_ % 9, 0.5 * (-1) ** n_), -15)
    for i, c in enumerate(clips):
        if c.get("wipe"): near.put(T(c["at"]) - 0.42, whoosh(0.8, 210, 5600, 0.54, 20 + i, 0.9), -6); near.put(T(c["at"]) - 0.03, slam(80 + i), -11)
    # The names: each lands with a small blow.
    for i, w in enumerate(PLAN["words"]): near.put(T(w["from"]) + 0.1, slam(90 + i), -9, -0.3); near.put(T(w["from"]) + 0.27, take("court", "catch", i), -15, -0.3)
    # The hall before it all begins.
    near.put(T(0.45), blow(0.8, 7), -12); near.put(T(3.72) - 0.02, suck(0.2, 4), -13); far.put(0, edge(take("arena", "roar", 0, 0.5, 2.6), 0.4, 0.2), -14)
    # Three phones.
    for (at, what, court, gain), i in zip(((35, "net", "arena", 0), (37, "dunk", "street", 1), (39, "dunk", "beach", 1)), range(3)):
        near.put(T(at), wet(take("court", what, i), *ROOMS[court]), gain, (-0.35, 0, 0.35)[i]); near.put(T(at), blow(0.8, 50 + i), -7); far.put(T(at) + 0.04, crowd(court, 2, i), -7); near.put(T(32) + 0.1 + 0.13 * i, slam(70 + i), -12, (-0.4, 0, 0.4)[i])
        for f in (659.3, 880): near.put(T(at) + 0.1 + (0.09 if f > 700 else 0), bell(f, 0.7), -20, 0.2)
    far.put(T(32), take("arena", "murmur", 0, 2, T(8)), -20)
    # Eight teams, up the scale of the tune.
    for i, f in enumerate((220, 261.6, 293.7, 329.6, 392, 440, 523.3, 587.3)): at = T(40 + i / 2); near.put(at, slam(110 + i), -5, -0.6 + 0.4 * (i % 4)); near.put(at, stereo(bell(2 * f, 0.6), -0.6 + 0.4 * (i % 4)), -17); near.put(at - 0.12, whoosh(0.22, 400, 3600, 0.6, i), -17)
    far.put(T(43.5), crowd("arena", 1, 0)[: secs(1.6)], -15)
    # Four ways to play.
    for i in range(4): at = T(44 + 2 * i); near.put(at - 0.2, whoosh(0.5, 240, 4600, 0.5, 40 + i, -0.8), -8); near.put(at + 0.18, slam(120 + i), -9, -0.3); near.put(at + 0.24, shimmer((659.3, 880, 1318.5), 0.7, i), -20)
    # The last shot: nobody breathes.
    near.put(T(68), boom(1.6, 120, 38, 0.6, 1.6, 0.3, 9), -11)
    for i in range(3): near.put(T(68.55 + 0.82 * i), heart(), -9 + i)
    far.put(T(68), cut(take("arena", "murmur", 0, 5, 2.0), "low", 900), -14); near.put(T(71) - 0.5, suck(0.5, 5), -13)
    near.put(T(71), wet(take("court", "net", 1), HALL, 0.5), 5); near.put(T(71), slam(61), -6); near.put(T(71) + 0.03, shimmer((880, 1318.5, 1760), 1.2, 3), -15)
    near.put(T(72), blow(1.4, 25), -2); near.put(T(72), wet(take("court", "horn", 0, 0, 1.5), HALL, 0.4), -11); far.put(T(71) + 0.12, crowd("arena", 2, 0), -1); far.put(T(72.3), crowd("arena", 2, 1), -3); far.put(T(73.4), take("arena", "roar", 0, 0.8, 2.6), -6)
    # The name.
    whole = T(PLAN["burst"]["whole"]); near.put(whole - 1.9, riser(1.9, 200, 8200, 2.3, 110, 1), -9); near.put(whole - 1.5, debris(1.5, 6, True), -14); near.put(whole - 0.45, suck(0.45, 12), -8)
    near.put(whole, blow(1.6, 5), 0); near.put(whole, shimmer((440, 659.3, 880, 1318.5, 1760), 1.9, 7), -9); near.put(whole + 0.02, debris(0.6, 9), -18); far.put(whole + 0.05, crowd("arena", 2, 0), -7)
    for d, g in ((0.03, -3), (0.43, -9), (0.67, -15)): near.put(whole + d, wet(take("court", "floor", 2), HALL, 0.4), g)
    near.put(T(PLAN["play"]), slam(140), -5); near.put(T(PLAN["play"]) + 0.05, pop(440, 0.2), -11); near.put(T(PLAN["play"]) + 0.12, shimmer((880, 1318.5, 2637), 1.0, 5), -18); near.put(T(84), blow(1.6, 15), -3)
    return near.x, far.x

# ---- the mix -----------------------------------------------------------------------------------------------------------------------------
def limit(x, top):
    m = np.abs(resample_poly(x, 4, 1, axis=0)).max(1); m = m[: 4 * len(x)].reshape(len(x), 4).max(1); w = secs(0.004); g = np.minimum(1, top / np.maximum(maximum_filter1d(m, 2 * w + 1), 1e-9)); return x * uniform_filter1d(g, w)[:, None]
def heard(path):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr.split("Summary:")[-1]; return [float(re.search(p + r":\s+(-?[\d.]+)", r)[1]) for p in ("I", "LRA", "Peak")]

if __name__ == "__main__":
    (near, far), song = effects(), tune(); mix = song * db(1.0) + far * db(-1.0) + near * db(-1.5)
    if os.environ.get("LOOK"): np.savez_compressed(os.environ["LOOK"], song=song[::48].astype("f4"), near=near[::48].astype("f4"), far=far[::48].astype("f4"))
    x = cut(edge(mix[:N], 0.001, 0.35), "high", 28); x = np.tanh(0.62 * x) / 0.62; gain = 1.0
    for _ in range(5):
        y = limit(x * gain, db(-1.25)); sf.write(OUT, y, R, subtype="PCM_24"); I, L, P = heard(OUT); print("%.1f LUFS, range %.1f, peak %.1f" % (I, L, P))
        if abs(I + 14) < 0.15: break
        gain *= db(-14 - I)
