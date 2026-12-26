"""Every recorded sound in the game, cut from the free recordings in assets-src/sound (SOURCES.md).

    npm run art:sound            (python -I tools/sound/build.py [--only court,arena,street,beach,music])

Writes public/audio/*.mp3, one file a place so that each is one download, and src/audio/takes.ts,
which says where in its file every take starts. A file opens with a click: browsers leave different
amounts of silence at the front of an MP3, and the game counts from the click (src/audio/bank.ts).
Two takes of one thing are never the same recording pitched up and down if there were two to be had.
The recordings came from strangers, so it runs with -I: nothing in this folder or theirs can be imported.
"""
import argparse
import os
import site
import subprocess
import sys

args = argparse.ArgumentParser()
args.add_argument("--only", default="")
args = args.parse_args()
sys.path.append(site.getusersitepackages())

import numpy as np  # noqa: E402
import soundfile as sf  # noqa: E402
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt, sosfiltfilt  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SOURCE = os.path.join(ROOT, "assets-src", "sound")
OUT = os.path.join(ROOT, "public", "audio")
WORK = os.path.join(SOURCE, "work")
RATE = 44100
CLICK_AT = 0.05
GAP = 0.09
rng = np.random.default_rng(23)
os.makedirs(OUT, exist_ok=True)
os.makedirs(WORK, exist_ok=True)

FILES = {f.split("_")[0]: os.path.join(SOURCE, f) for f in os.listdir(SOURCE) if "_" in f}
_read: dict = {}


def source(key):
    """A whole recording, at RATE, as (samples, 2)."""
    if key not in _read:
        path = FILES[key]
        if path.endswith(".mp3"):
            wav = os.path.join(WORK, key + ".wav")
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", path, "-c:a", "pcm_f32le", wav], check=True)
            path = wav
        x, r = sf.read(path, always_2d=True)
        if x.shape[1] == 1:
            x = np.repeat(x, 2, axis=1)
        if r != RATE:
            g = np.gcd(r, RATE)
            x = resample_poly(x, RATE // g, r // g, axis=0)
        _read[key] = x[:, :2]
    return _read[key]


def cut(key, a, b, rate=1.0, mono=True):
    """Seconds a to b of a recording, played at `rate`."""
    x = source(key)[int(a * RATE):int(b * RATE)]
    if mono:
        x = x.mean(axis=1, keepdims=True)
    return speed(x, rate)


def speed(x, rate):
    if rate == 1.0:
        return x.copy()
    n = int(len(x) / rate)
    at = np.arange(n) * rate
    i = np.minimum(at.astype(int), len(x) - 2)
    f = (at - i)[:, None]
    return x[i] * (1 - f) + x[i + 1] * f


def onset(x, share=0.12):
    """The sample a hit starts on."""
    a = np.abs(x).max(axis=1)
    return max(0, int(np.argmax(a > share * a.max())) - int(0.0015 * RATE))


def hit(key, near, seconds, rate=1.0, before=0.06, share=0.12):
    """One hit near a time, starting where it starts."""
    x = cut(key, near - before, near + seconds + 0.1, rate)
    s = onset(x[: int((before + 0.1) * RATE)], share)
    return x[s : s + int(seconds * RATE)]


def passes(x, lo=None, hi=None, order=2):
    if lo:
        x = sosfilt(butter(order, lo, "high", fs=RATE, output="sos"), x, axis=0)
    if hi:
        x = sosfilt(butter(order, hi, "low", fs=RATE, output="sos"), x, axis=0)
    return x


def lift(x, above, db):
    """Raises everything above a frequency."""
    return x + (10 ** (db / 20) - 1) * passes(x, lo=above, order=1)


def dies(x, hold, seconds):
    """Fades out from `hold` to the end, the way a room would."""
    t = np.arange(len(x)) / RATE
    env = np.where(t < hold, 1.0, np.exp(-(t - hold) / seconds))
    tail = np.clip((len(x) / RATE - t) / 0.02, 0, 1)
    return x * (env * tail)[:, None]


def rises(x, seconds):
    return x * np.clip(np.arange(len(x)) / RATE / seconds, 0, 1)[:, None] ** 1.5


def mix(*parts):
    """Each part is (sound, gain, seconds late)."""
    wide = max(p[0].shape[1] for p in parts)
    n = max(len(p[0]) + int(p[2] * RATE) for p in parts)
    out = np.zeros((n, wide))
    for x, gain, late in parts:
        s = int(late * RATE)
        out[s : s + len(x)] += gain * (x if x.shape[1] == wide else np.repeat(x, wide, axis=1))
    return out


def peak(x, db=-3.0):
    return x * 10 ** (db / 20) / np.abs(x).max()


def over(x, n, whole=False):
    """The mean of every `n` samples in a row, worked out by a running sum. With `whole`, as many as there
    are samples, each in the middle of its own."""
    total = np.concatenate([[0.0], np.cumsum(np.concatenate([np.zeros(n // 2), x, np.zeros((n - 1) // 2)]) if whole else x)])
    return np.maximum(0, total[n:] - total[:-n]) / n


def even(takes, seconds=0.05, db=-15.0, most=-1.5):
    """Takes of one thing, as loud as each other over their loudest moment."""
    out = []
    n = int(seconds * RATE)
    for x in takes:
        e = np.sqrt(over((x ** 2).mean(axis=1), n).max())
        y = x * 10 ** (db / 20) / e
        top = np.abs(y).max()
        limit = 10 ** (most / 20)
        out.append(y if top <= limit else soft(y, limit))
    return out


def soft(x, limit):
    """Rounds off what would go over the limit, in place of cutting it square."""
    knee = 0.6 * limit
    a = np.abs(x)
    past = np.maximum(0, a - knee)
    return np.sign(x) * np.where(a <= knee, a, knee + (limit - knee) * np.tanh(past / (limit - knee)))


def thump(hz, seconds, drop=0.0):
    t = np.arange(int(seconds * 5 * RATE)) / RATE
    phase = 2 * np.pi * (hz * t + drop * seconds * (1 - np.exp(-t / seconds)))
    return (np.sin(phase) * np.exp(-t / seconds) * np.clip(t / 0.002, 0, 1))[:, None]


def wide(x, seed, seconds=0.018):
    """One microphone's crowd spread to both sides: each ear hears it through its own short scatter."""
    r = np.random.default_rng(seed)
    n = int(seconds * RATE)
    ears = []
    for _ in range(2):
        h = r.standard_normal(n) * np.exp(-np.arange(n) / (0.3 * n))
        h[0] = 2.5
        ears.append(fftconvolve(x.mean(axis=1), h / np.sqrt((h ** 2).sum()))[: len(x)])
    return np.stack(ears, axis=1)


def steady(x, seconds=1.2):
    """Takes the slow rise and fall out of a bed, so that the game sets how loud it is."""
    n = int(seconds * RATE)
    e = np.sqrt(over(np.pad((x ** 2).mean(axis=1), n, "reflect"), n, whole=True)[n:-n])
    return x * (e.mean() / np.maximum(e, 0.2 * e.mean()))[:, None]


def loud(x, db):
    return x * 10 ** (db / 20) / np.sqrt((x ** 2).mean())


def loop(x, seconds, fade=1.6):
    """A bed with no seam: it runs on into its own start. Returned with some of the start again on
    the end, so the player can jump back from anywhere in it without needing the exact sample."""
    n, f = int(seconds * RATE), int(fade * RATE)
    assert len(x) >= n + f, (len(x) / RATE, seconds, fade)
    y = x[:n].copy()
    w = np.sqrt(np.linspace(0, 1, f))[:, None]
    y[:f] = x[:f] * w + x[n : n + f] * w[::-1]
    return np.concatenate([y, y[: int(0.3 * RATE)]])


HOP = 512
#: Seconds from one wave to the next (EVERY in src/render/beachSea.ts), and how big each is before they come round again.
EVERY, WAVES = 7.4, (1.0, 0.7, 0.86)
#: A whole number of steps, so that the sea closes on itself to the sample.
SURF = round(EVERY * len(WAVES) * RATE / HOP) * HOP


def surf(seed=5):
    """The sea, made from noise. How loud each pitch is at each moment is worked out for every wave: a
    rumble as it stands up, a crash as it goes over, a wash up the sand, and a hiss as it drains away.
    It is written round a circle, so there is no join."""
    r = np.random.default_rng(seed)
    size, steps = 2048, SURF // HOP
    f = np.maximum(np.fft.rfftfreq(size, 1 / RATE), 20.0)[None, :]
    t = (np.arange(steps) * HOP / RATE)[:, None]
    whole = SURF / RATE
    under = lambda hz, order: 1 / (1 + (f / hz) ** order)  # noqa: E731
    above = lambda hz, order: 1 - under(hz, order)  # noqa: E731

    def drift(across, slow, much):
        """Nothing in the sea is steady: a smooth wander, the same at the end of the circle as at its start."""
        lots = r.standard_normal((steps, across))
        spectrum = np.fft.rfft(lots, axis=0) * np.exp(-((np.arange(steps // 2 + 1) / whole / slow) ** 2))[:, None]
        wander = np.fft.irfft(spectrum, steps, axis=0)
        return np.exp(much * wander / wander.std())

    bands = 14
    spread = np.clip(np.log2(f[0] / 90) * 1.7, 0, bands - 1.001)
    low, part = spread.astype(int), (spread % 1)[None, :]
    wander = drift(bands, 1.6, 0.17)
    wander = wander[:, low] * (1 - part) + wander[:, low + 1] * part
    # waves further out, one over the other, never gone
    far = 0.34 * (f / 200) ** -0.62 * above(55, 4) * under(5200, 3) * drift(1, 0.25, 0.16)
    ears = [far.copy(), far.copy()]
    for k, big in enumerate(WAVES):
        for late, share in ((0.0, big), (3.55, 0.30 * big)):  # a small one follows each
            u = (t - k * EVERY - 1.6 - late + whole / 2) % whole - whole / 2
            rises = lambda at, w: 1 / (1 + np.exp(-(u - at) / w))  # noqa: E731
            stands = 0.85 * np.exp(-(((u + 0.55) / 0.95) ** 2)) * under(210, 3) * above(45, 4)
            hz = 1050 + 3900 * np.exp(-((u / 0.75) ** 2)) + 700 * np.exp(-(((u - 1.4) / 1.6) ** 2))
            falls = 1.0 * rises(-0.22, 0.09) * np.exp(-np.maximum(u + 0.1, 0) / 0.95) * (f / 420) ** -0.52 / (1 + (f / hz) ** 2.6) * above(90, 3)
            runs = 0.62 * rises(0.55, 0.28) * np.exp(-np.maximum(u - 0.9, 0) / 1.5) * (f / 1500) ** -0.62 * above(560, 2) * under(6200, 3)
            drains = 0.15 * rises(2.2, 0.35) * np.exp(-np.maximum(u - 2.7, 0) / 1.15) * above(1700, 2) * under(8800, 3)
            wave = share * (stands + falls + runs + drains)
            # It breaks from one end of the beach to the other.
            side = np.clip(-0.45 + 0.30 * (u + 0.5), -0.5, 0.5) * (1 if k % 2 else -1)
            ears[0] = ears[0] + wave * np.sqrt(0.5 - 0.62 * side) * 1.41
            ears[1] = ears[1] + wave * np.sqrt(0.5 + 0.62 * side) * 1.41
    window = np.hanning(size + 1)[:size]
    grains = lambda: r.standard_normal((steps, size // 2 + 1)) + 1j * r.standard_normal((steps, size // 2 + 1))  # noqa: E731
    both = grains()
    out = np.zeros((SURF, 2))
    for ear in range(2):
        made = np.fft.irfft(ears[ear] * wander * (0.62 * both + 0.78 * grains()), size, axis=1) * window
        # Each grain is four steps long and lies over the next three, round the end to the start.
        parts = made.reshape(steps, size // HOP, HOP)
        out[:, ear] = sum(np.roll(parts[:, k], k, axis=0) for k in range(size // HOP)).ravel()
    # Bubbles going, thousands of them, in the water's edge as each wave drains.
    fizz = np.zeros((SURF, 2))
    at = r.integers(0, SURF, 90000)
    age = (at / RATE - 1.6) % EVERY
    keep = r.uniform(size=len(at)) < np.clip((age - 1.2) / 1.0, 0, 1) * np.exp(-np.maximum(age - 2.4, 0) / 1.3)
    at = at[keep]
    pan = r.uniform(0.1, 0.9, len(at))
    # None so loud that it is heard by itself, or it crackles like an old record.
    loudness = r.uniform(0.3, 1.0, len(at)) * r.choice([-1, 1], len(at))
    np.add.at(fizz, (at, 0), loudness * np.sqrt(1 - pan))
    np.add.at(fizz, (at, 1), loudness * np.sqrt(pan))
    twice = np.concatenate([fizz, fizz])
    fizz = passes(twice, 2600, 6800)[SURF:]
    out = out / np.sqrt((out ** 2).mean()) + 0.13 * fizz / np.sqrt((fizz ** 2).mean())
    return np.concatenate([out, out[: int(0.3 * RATE)]])


def court():
    """The ball, the ring, the floor and the officials: close, dry and in one ear's worth of sound.
    The hall is added by the game."""
    deep = [0.09, 1.09, 1.81, 2.80]
    crisp = [0.30, 0.88, 1.43, 2.085, 2.695, 3.355, 4.02]
    a = [passes(hit("859910", t, 0.4), 45) for t in deep]
    b = [passes(hit("811910", t, 0.12), 60) for t in crisp]
    a = [x / np.abs(x).max() for x in a]
    b = [x / np.abs(x).max() for x in b]
    floor = [
        mix((a[i], 1, 0), (b[j], g, 0.0005))
        for i, j, g in [(0, 0, 0.5), (1, 2, 0.45), (2, 6, 0.5), (3, 1, 0.55)]
    ]
    floor += [mix((speed(a[0], 0.95), 1, 0), (b[3], 0.5, 0)), mix((speed(a[2], 1.05), 1, 0), (b[5], 0.5, 0))]
    floor = even([dies(lift(x, 900, 5), 0.06, 0.09) for x in floor])

    catches = [5.845, 7.385, 12.745, 13.855, 17.31, 19.615, 25.26, 29.175]
    catch = even([dies(lift(passes(hit("451641", t, 0.2), 70), 1200, 9), 0.05, 0.05) for t in catches])
    # A hand knocking the ball away: harder, with more skin in it.
    slap = even(
        [
            dies(mix((lift(passes(hit("451641", t, 0.22), 60), 900, 10), 1, 0), (peak(b[j], 0), 0.35, 0.001)), 0.05, 0.05)
            for t, j in [(22.895, 0), (19.615, 6), (29.175, 5)]
        ],
        db=-13,
    )

    clangs = [0.16, 1.72, 3.205, 4.565, 5.935]
    clang = [passes(hit("244348", t, 0.7, before=0.05, share=0.06), 140) for t in clangs]
    clang = [x / np.abs(x).max() for x in clang]
    rim = even([dies(x, 0.12, 0.17) for x in clang], db=-14)

    knock = passes(hit("324247", 0.025, 0.5, before=0.02, share=0.08), 60)
    knock /= np.abs(knock).max()
    boards = [(1.0, 128, 0.0), (0.92, 116, 0.0), (1.08, 139, 0.0)]
    board = even([dies(mix((speed(knock, r), 1, 0), (thump(hz, 0.05), 0.75, 0.0)), 0.1, 0.12) for r, hz, _ in boards], db=-14)

    snap = passes(cut("655323", 2.545, 2.86), 320)
    brush = passes(cut("381410", 0.225, 0.58), 750)
    snap, brush = snap / np.abs(snap).max(), brush / np.abs(brush).max()
    net = [
        mix((snap, 1, 0), (brush, 0.5, 0.02)),
        mix((brush, 1, 0), (speed(snap, 0.9), 0.45, 0.05)),
        mix((speed(snap, 1.1), 0.9, 0.012), (speed(brush, 0.88), 0.7, 0)),
    ]
    net = even([rises(dies(lift(x, 2500, 4), 0.2, 0.07), 0.012) for x in net], db=-17)

    dunk = [
        mix(
            (speed(clang[i], 0.8), 1, 0),
            (speed(knock, 0.78), 0.75, 0.012),
            (thump(62, 0.09, 40), 1.1, 0),
            (speed(clang[j], 0.9), 0.35, 0.19),
            (speed(knock, 0.9), 0.3, 0.27),
            (peak(net[k], 0), 0.35, 0.05),
        )
        for i, j, k in [(1, 3, 0), (0, 4, 1)]
    ]
    dunk = even([dies(x, 0.45, 0.2) for x in dunk], db=-11)
    ring = even([dies(mix((speed(clang[2], 0.92), 1, 0), (speed(knock, 0.95), 0.6, 0.06), (clang[4], 0.4, 0.13)), 0.25, 0.14)], db=-16)

    chirps = [(3.58, 0.16), (3.82, 0.09), (4.225, 0.14), (4.385, 0.075), (4.63, 0.09), (4.965, 0.15), (5.52, 0.09), (5.63, 0.165), (6.11, 0.1)]
    squeak = [passes(cut("71224", t, t + s), 500) for t, s in chirps]
    squeak = [rises(dies(x, max(0.02, len(x) / RATE - 0.05), 0.02), 0.008) for x in squeak]
    squeak += [rises(dies(passes(cut("693390", t, t + 0.34), 420), 0.09, 0.07), 0.004) for t in (1.662, 7.425, 13.95)]
    squeak = even(squeak, seconds=0.03, db=-17)

    strides = [9.525, 9.87, 12.02, 12.715, 11.295, 7.015]
    step = [dies(passes(hit("565708", t, 0.16), 55), 0.05, 0.03) for t in strides]
    land = even([dies(mix((speed(peak(step[i], 0), 0.8), 1, 0), (speed(peak(step[j], 0), 0.75), 0.7, 0.035), (thump(74, 0.035, 20), 0.8, 0)), 0.08, 0.05) for i, j in [(0, 2), (3, 4)]], db=-15)
    step = even(step, db=-18)

    whistle = [peak(dies(cut("218318", 0.09, 1.25), 0.45, 0.35), -4)]
    horn = [peak(dies(passes(cut("131930", 0.345, 2.3), 60), 1.72, 0.12), -4)]
    return {
        "floor": floor, "catch": catch, "slap": slap, "rim": rim, "board": board, "net": net, "dunk": dunk,
        "ring": ring, "squeak": squeak, "step": step, "land": land, "whistle": whistle, "horn": horn,
    }  # fmt: skip


def shaped(x, up, hold, down):
    """Rises over `up`, holds, and goes down over `down` seconds to nothing."""
    t = np.arange(len(x)) / RATE
    env = np.clip(t / up, 0, 1) ** 1.3
    env *= np.where(t < hold, 1.0, 0.5 + 0.5 * np.cos(np.pi * np.clip((t - hold) / down, 0, 1)))
    return (x * env[:, None])[: int((hold + down) * RATE)]


def arena():
    """The hall: two beds that never stop, and what it does when something happens."""
    murmur = loop(loud(passes(cut("546676", 43.0, 57.2, mono=False), 90), -23), 12)
    # One microphone, so each ear is given its own ten seconds of the same crowd.
    left, right = steady(cut("412160", 0.6, 11.0)), steady(cut("412160", 11.4, 21.8))
    n = min(len(left), len(right))
    roar = np.concatenate([left[:n], right[:n]], axis=1)
    middle = roar.mean(axis=1, keepdims=True)
    roar = loop(loud(passes(0.75 * roar + 0.35 * middle, 90), -20), 8.6)

    burst = wide(cut("412160", 103.0, 108.6), 1)
    yeah = wide(cut("324892", 0.62, 5.4), 2)
    others = wide(cut("324892", 21.98, 26.6), 3)
    woo = cut("365132", 1.6, 6.4, mono=False)
    hands = lambda s, n: cut("397435", s, s + n, mono=False)  # noqa: E731
    unit = lambda x: loud(x, -18)  # noqa: E731
    roars = [
        shaped(mix((unit(burst), 1, 0), (unit(hands(1.5, 5.4)), 0.75, 0.05), (unit(yeah), 0.55, 0)), 0.16, 2.4, 2.9),
        shaped(mix((unit(yeah), 0.9, 0), (unit(hands(8.0, 5.4)), 0.85, 0.02), (unit(woo), 0.5, 0.1), (unit(burst), 0.5, 0.05)), 0.12, 2.3, 2.6),
    ]
    cheers = [
        shaped(mix((unit(speed(burst, 1.04)), 0.9, 0), (unit(hands(13.6, 4)), 0.55, 0.04)), 0.18, 1.3, 1.9),
        shaped(mix((unit(yeah), 0.8, 0), (unit(hands(10.4, 4)), 0.6, 0.05)), 0.12, 1.2, 1.8),
        shaped(mix((unit(woo), 0.8, 0), (unit(hands(3.2, 4)), 0.7, 0)), 0.2, 1.2, 1.9),
    ]
    few = [shaped(unit(others), 0.05, 1.2, 1.4), shaped(unit(speed(others[int(1.9 * RATE):], 1.05)), 0.08, 0.9, 1.3)]
    oh = cut("619007", 0.36, 2.0, mono=False)
    groan = [
        shaped(mix((unit(oh), 1, 0), (unit(wide(speed(oh, 0.91), 4)), 0.7, 0.06)), 0.03, 1.0, 0.75),
        shaped(mix((unit(speed(oh, 0.95)), 1, 0), (unit(wide(speed(oh, 1.07), 5)), 0.6, 0.09)), 0.03, 1.0, 0.8),
    ]
    # A few people clapping together, many times over: a stand full of them, each a little out.
    claps = [0.175, 0.82, 1.5, 2.145, 2.785, 3.41, 4.04, 4.68, 6.61, 7.27, 7.915, 8.545, 9.235, 11.245]
    clap = []
    for k in range(4):
        parts = []
        for _ in range(26):
            x = hit("197435", claps[rng.integers(len(claps))], 0.3, rate=rng.uniform(0.88, 1.14))
            x = passes(x, 250, rng.uniform(3500, 9000))
            pan = rng.uniform(0, 1)
            parts.append((np.concatenate([x * np.sqrt(1 - pan), x * np.sqrt(pan)], axis=1), rng.uniform(0.35, 1), rng.uniform(0, 0.05)))
        clap.append(dies(mix(*parts), 0.12, 0.09))
    return {
        "murmur": [murmur], "roar": [roar],
        "big": [soft(loud(x, -15), 0.9) for x in roars], "cheer": [soft(loud(x, -16), 0.9) for x in cheers],
        "few": [loud(x, -18) for x in few], "groan": [loud(x, -17) for x in groan],
        "claps": even(clap, seconds=0.08, db=-15),
    }  # fmt: skip


def street():
    """The street court: the ball on stone, and a city beyond the fence."""
    stone = [1.62, 2.115, 2.745, 3.63, 4.4, 5.14]
    ball = even([dies(lift(passes(hit("396309", t, 0.3), 55), 900, 3), 0.05, 0.07) for t in stone])
    city = loop(loud(passes(cut("396049", 12.0, 27.0, mono=False), 70), -26), 12.6)
    few = [wide(cut("324892", 21.98, 25.0), 6), wide(cut("324892", 24.6, 27.4), 7), cut("365132", 5.9, 8.2, mono=False)]
    return {
        "stone": ball, "city": [city],
        "few": [shaped(loud(x, -18), 0.06, len(x) / RATE - 1.3, 1.2) for x in few],
    }  # fmt: skip


def beach():
    """The beach: the ball on a slab, the sea, gulls, and a couple of hundred people with no roof over them."""
    stone = [1.62, 2.115, 2.745, 3.63, 4.4, 5.14]
    ball = even([dies(lift(passes(hit("396309", t, 0.3), 55), 900, 3), 0.05, 0.07) for t in stone])
    murmur = loop(loud(passes(cut("546676", 20.0, 34.0, mono=False), 160), -25), 12)
    woo = steady(cut("365132", 1.4, 12.6, mono=False))
    hands = lambda s, n: cut("397435", s, s + n, mono=False)  # noqa: E731
    unit = lambda x: loud(x, -18)  # noqa: E731
    roar = loop(loud(passes(mix((unit(woo), 1, 0), (unit(steady(hands(2.0, len(woo) / RATE))), 0.55, 0))[: len(woo)], 130), -20), 8.6)

    yeah = wide(cut("324892", 0.62, 5.4), 12)
    others = wide(cut("324892", 21.98, 26.6), 13)
    cheers = cut("365132", 1.6, 6.4, mono=False)
    big = [
        shaped(mix((unit(yeah), 1, 0), (unit(cheers), 0.7, 0.07), (unit(hands(1.5, 5.0)), 0.55, 0.05)), 0.14, 2.2, 2.5),
        shaped(mix((unit(cheers), 0.9, 0), (unit(speed(others, 0.97)), 0.8, 0.05), (unit(hands(8.0, 5.0)), 0.6, 0.02)), 0.12, 2.0, 2.4),
    ]
    cheer = [
        shaped(mix((unit(others), 0.9, 0), (unit(hands(10.4, 3.6)), 0.5, 0.05)), 0.1, 1.1, 1.7),
        shaped(mix((unit(speed(yeah, 1.05)), 0.8, 0), (unit(hands(3.2, 3.6)), 0.5, 0)), 0.14, 1.0, 1.7),
    ]
    few = [wide(cut("324892", 24.6, 27.4), 7), cut("365132", 5.9, 8.2, mono=False)]
    oh = cut("619007", 0.36, 2.0, mono=False)
    groan = [
        shaped(unit(oh), 0.03, 0.9, 0.7),
        shaped(mix((unit(speed(oh, 0.94)), 1, 0), (unit(wide(speed(oh, 1.08), 15)), 0.4, 0.08)), 0.03, 0.9, 0.75),
    ]
    claps = [0.175, 0.82, 1.5, 2.145, 2.785, 3.41, 4.04, 4.68, 6.61, 7.27, 7.915, 8.545, 9.235, 11.245]
    own = np.random.default_rng(31)
    clap = []
    for _ in range(4):
        parts = []
        for _ in range(15):
            x = passes(hit("197435", claps[own.integers(len(claps))], 0.3, rate=own.uniform(0.88, 1.14)), 250, own.uniform(3000, 7000))
            pan = own.uniform(0, 1)
            parts.append((np.concatenate([x * np.sqrt(1 - pan), x * np.sqrt(pan)], axis=1), own.uniform(0.35, 1), own.uniform(0, 0.055)))
        clap.append(dies(mix(*parts), 0.1, 0.07))

    # One bird calls fifteen times in the recording. A few of them at a time, each run rising and falling, and further off.
    def cry(first, count, rate, top):
        x = passes(cut("npsgull", 0.065 + 0.3005 * first, 0.065 + 0.3005 * (first + count) + 0.08, rate), 650, top, order=3)
        share = np.arange(len(x)) / len(x)
        swell = (0.35 + 0.65 * np.sin(np.pi * np.clip(share * 1.15 + 0.08, 0, 1)) ** 0.8)[:, None]
        return rises(dies(x * swell, len(x) / RATE - 0.12, 0.06), 0.03)

    gull = [loud(x, -20) for x in (cry(0, 3, 0.93, 5200), cry(4, 5, 0.88, 4200), cry(8, 2, 0.82, 4600), cry(10, 4, 1.0, 3800))]
    return {
        "stone": ball, "surf": [loud(surf(), -23)], "murmur": [murmur], "roar": [roar],
        "big": [soft(loud(x, -15), 0.9) for x in big], "cheer": [soft(loud(x, -16), 0.9) for x in cheer],
        "few": [shaped(loud(x, -18), 0.06, len(x) / RATE - 1.3, 1.2) for x in few], "groan": [loud(x, -18) for x in groan],
        "claps": even(clap, seconds=0.08, db=-16), "gull": gull,
    }  # fmt: skip


FUNK_BPM = 99.0


def music():
    """Sixteen bars that come round: eight of the groove and eight with the tune over it."""
    x = cut("fma", 0, 59.9, mono=False)
    bars = 16 * 4 * 60 / FUNK_BPM
    # The beat, from the low drum.
    low = passes(x.mean(axis=1, keepdims=True), 35, 130)[:, 0]
    n = int(0.01 * RATE)
    e = np.sqrt(over(low ** 2, n, whole=True))
    jump = np.maximum(0, e[n:] - e[:-n])
    beat = 60 / FUNK_BPM * RATE
    phases = np.arange(0, beat, 40)
    score = [sum(jump[int(p + k * beat) : int(p + k * beat) + 400].max() for k in range(8, 90)) for p in phases]
    first = phases[int(np.argmax(score))]
    # The groove comes in at 1.67 s. From a bar later the recording repeats itself to the sample after
    # sixteen bars, so that is where the loop starts: the join is one the band itself made.
    start = first + round((1.67 * RATE - first) / beat) * beat + 4 * beat
    m = int(round(bars * RATE))
    same = np.corrcoef(x[int(start) : int(start) + RATE].mean(axis=1), x[int(start) + m : int(start) + m + RATE].mean(axis=1))[0, 1]
    print(f"[sound] music: starts {start / RATE:.3f} s, {bars:.3f} s round, the join {same:.3f} alike")
    s = int(start) - int(0.004 * RATE)
    y = x[s : s + m].copy()
    f = int(0.02 * RATE)
    w = np.linspace(0, 1, f)[:, None]
    y[:f] = x[s : s + f] * w + x[s + m : s + m + f] * (1 - w)
    y = np.concatenate([y, y[: int(0.3 * RATE)]])
    return {"funk": [loud(y, -17)]}


BEDS = {"murmur": 12, "roar": 8.6, "city": 12.6, "surf": SURF / RATE, "funk": 16 * 4 * 60 / FUNK_BPM}
PLACES = {
    # name: (what makes it, channels, rate in the file, kilobits a second)
    "court": (court, 1, 44100, 80),
    "arena": (arena, 2, 32000, 80),
    "street": (street, 2, 32000, 72),
    "beach": (beach, 2, 32000, 64),
    "music": (music, 2, 32000, 80),
}


def pack(place):
    make, channels, rate, kbps = PLACES[place]
    takes = make()
    click = np.zeros((int((CLICK_AT + 0.12) * RATE), channels))
    # A short bump, so that no encoder can lose it: a cosine lobe 0.4 ms wide.
    w = int(0.0004 * RATE)
    click[int(CLICK_AT * RATE) - w : int(CLICK_AT * RATE) + w] = (0.9 * np.cos(np.linspace(-np.pi / 2, np.pi / 2, 2 * w)))[:, None]
    parts, table, at = [click], {}, len(click)
    for name, sounds in takes.items():
        table[name] = []
        for x in sounds:
            if x.shape[1] != channels:
                x = np.repeat(x, 2, axis=1) if channels == 2 else x.mean(axis=1, keepdims=True)
            table[name].append((at / RATE - CLICK_AT, BEDS.get(name, len(x) / RATE)))
            parts += [x, np.zeros((int(GAP * RATE), channels))]
            at += len(x) + int(GAP * RATE)
    whole = np.concatenate(parts)
    assert np.abs(whole).max() <= 1.0, (place, np.abs(whole).max())
    wav, mp3 = os.path.join(WORK, place + ".wav"), os.path.join(OUT, place + ".mp3")
    sf.write(wav, whole, RATE, subtype="FLOAT")
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", wav, "-ar", str(rate), "-ac", str(channels), "-c:a", "libmp3lame", "-b:a", f"{kbps}k",
         "-map_metadata", "-1", "-id3v2_version", "0", "-write_id3v1", "0", mp3], check=True,
    )  # fmt: skip
    print(f"[sound] {place}: {len(whole) / RATE:.1f} s, {os.path.getsize(mp3) / 1024:.0f} KB, " + ", ".join(f"{k} x{len(v)}" for k, v in table.items()))
    return table


HEAD = """// Where each recorded take starts and how long it runs, in seconds after the click its file opens with.
// Written by tools/sound/build.py: change that and run it again, not this.
export type Take = readonly [start: number, length: number];

/** The files, one a place, and the takes in each. A bed (one that loops) is as long as one time round. */
export const TAKES = {
"""


def main():
    only = [p for p in args.only.split(",") if p] or list(PLACES)
    path = os.path.join(ROOT, "src", "audio", "takes.ts")
    if set(only) != set(PLACES):
        # The table is written whole, so a part build is for looking at only.
        print("[sound] part build: src/audio/takes.ts is left as it was")
    tables = {p: pack(p) for p in only}
    if set(only) == set(PLACES):
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            f.write(HEAD)
            for place, table in tables.items():
                f.write(f"  {place}: {{\n")
                for name, takes in table.items():
                    f.write(f"    {name}: [" + ", ".join(f"[{s:.4f}, {n:.4f}]" for s, n in takes) + "],\n")
                f.write("  },\n")
            f.write("} as const satisfies Record<string, Record<string, readonly Take[]>>;\n")


main()
