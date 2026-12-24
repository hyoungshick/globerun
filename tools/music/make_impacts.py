"""The crash sounds of the game, cut together from recordings of real car crashes (assets/sfx/impact_*.mp3).

Nothing here is generated: a first set was mostly synthesized and sounded like it. The order of events follows
what makers of console racing games describe (Burnout: one long, dense first impact out of scrapyard recordings,
then the car being mangled, in many variants):
  contact   0 ms      the bang: the loudest moment of a real crash, with struck metal and a slammed hood on it
  weight    0 ms      the low end: rubble and a heavy metal thing coming down
  crush     0-450 ms  a second real crash under the first, pressed together, so the car keeps giving way and the
                      blow has a body instead of a click
  breakup   50 ms on  glass and pieces, to both sides
  settle    last      what comes down, well under the rest
Recordings keep at least 0.8 of their speed. Rounded peaks and a limiter make them loud.

Six variants of big, four each of mid and light. Sources, authors, licences: tools/music/recordings/CREDITS.md.
Usage (needs numpy, scipy, ffmpeg):  python3 tools/music/make_impacts.py
"""
import os, subprocess
import numpy as np
from scipy.ndimage import minimum_filter1d, uniform_filter1d
from scipy.signal import butter, sosfilt

SR = 44100
HERE = os.path.dirname(os.path.abspath(__file__))
SFX = os.path.join(os.path.dirname(os.path.dirname(HERE)), 'assets', 'sfx')
REC = os.path.join(HERE, 'recordings')
_cache = {}


def load(name, at=0.0, sec=None):
    """A recording from its first contact after `at` seconds, `sec` long, at full scale."""
    if name not in _cache:
        p = next(os.path.join(REC, name + e) for e in ('.ogg', '.mp3') if os.path.exists(os.path.join(REC, name + e)))
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
        _cache[name] = np.frombuffer(raw, np.float32).astype(float)
    x = _cache[name][int(at * SR):]
    on = int(np.argmax(np.abs(x) > 0.3 * np.abs(x[:int(0.6 * SR)]).max())); x = x[max(0, on - 50):].copy()
    if sec: x = x[:int(sec * SR)]
    x[:30] *= np.linspace(0, 1, 30); t = min(len(x) // 2, int(0.2 * SR)); x[-t:] *= np.linspace(1, 0, t) ** 1.5   # no cut-off room tone
    return x / np.abs(x).max()


def rate(x, r):
    return np.interp(np.arange(0, len(x) - 1, r), np.arange(len(x)), x)


def band(x, lo, hi, order=2):
    if lo: x = sosfilt(butter(order, lo, 'high', fs=SR, output='sos'), x)
    if hi: x = sosfilt(butter(order, hi, 'low', fs=SR, output='sos'), x)
    return x


def press(x, target, amount, win=0.03):
    """Evens a recording out: where it is quieter than `target` (rms) it comes up, by `amount` (0-1) of the way."""
    e = np.sqrt(uniform_filter1d(x ** 2, int(win * SR))) + 1e-4
    return x * np.clip((target / e) ** amount, 0.4, 6)


def limit(x, ceiling, look=0.0025, rel=0.05):
    """A look-ahead peak limiter over both sides."""
    pk = np.abs(x).max(1); g = np.minimum(1, ceiling / np.maximum(pk, 1e-9)); n = int(look * SR)
    g = minimum_filter1d(g, 2 * n + 1); a = np.exp(-1 / (rel * SR)); out = np.empty_like(g); c = 1.0
    for i, v in enumerate(g): c = v if v < c else a * c + (1 - a) * v; out[i] = c
    return x * uniform_filter1d(out, n)[:, None]


class Mix:
    def __init__(self, sec):
        self.n = int(sec * SR); self.b = np.zeros((self.n, 2))

    def add(self, x, gain, at=0.0, pan=0.0):
        i = int(at * SR); x = x[:max(0, self.n - i)]
        a = (pan + 1) * np.pi / 4
        self.b[i:i + len(x), 0] += x * gain * np.cos(a) * 1.414; self.b[i:i + len(x), 1] += x * gain * np.sin(a) * 1.414


# contact, crush: (recording, second, speed)
BIG = [(('crash_wreck_02', 3.6, 0.95), ('crash_wreck_01', 0.0, 0.90)), (('crash_wreck_04', 0.40, 0.92), ('car_crash-1', 0.03, 0.85)),
       (('car_crash-1', 0.50, 0.90), ('crash_wreck_03', 0.60, 0.92)), (('crash_fold_01', 0.0, 0.88), ('car_crash-2', 0.33, 0.86)),
       (('crash_wreck_03', 0.60, 0.90), ('crash_wreck_04', 0.40, 0.84)), (('crash_fold_03', 1.38, 0.95), ('crash_fold_01', 0.0, 0.84))]
MID = [('crash_dent_04', 0.0, 0.95), ('crash_dent_03', 0.0, 0.95), ('crash_fold_01', 0.0, 1.08), ('car_crash-2', 0.33, 1.05)]
LIGHT = [('crash_dent_02', 0.0, 1.0), ('crash_dent_05', 0.0, 1.05), ('crash_dent_04', 0.0, 1.15), ('crash_dent_03', 0.0, 1.15)]
COUNT = {'big': 6, 'mid': 4, 'light': 4}


def make(kind, v):
    big, light = kind == 'big', kind == 'light'; m = Mix({'big': 1.9, 'mid': 1.0, 'light': 0.42}[kind])
    s = {'big': 0.88, 'mid': 1.0, 'light': 1.08}[kind]; d = np.arange(m.n) / SR
    if big:
        (a, at, r), (b, bt, q) = BIG[v]
        x = press(band(rate(load(a, at), r), 60, None), 0.30, 0.45); y = press(band(rate(load(b, bt), q), 60, None), 0.28, 0.6)
        m.add(x, 1.0, 0, -0.12); m.add(y * np.interp(np.arange(len(y)) / SR, [0, 0.35, 0.8, 2], [1, 0.9, 0.35, 0.12]), 0.95, 0.022, 0.25)
    else:
        a, at, r = (LIGHT if light else MID)[v]
        m.add(press(band(rate(load(a, at, 0.35 if light else None), r), 60, None), 0.3, 0.35), 1.0, 0, -0.08)
        if not light: m.add(rate(load('crash_dent_06', 0.05, 0.9), 0.95 + 0.06 * v), 0.45, 0.02, 0.3)
    # contact
    m.add(rate(load('impact_metal_1'), s * (0.94 + 0.04 * v)), 0.5 if light else 0.8 if big else 0.7, 0, 0.1)
    m.add(rate(load(f'car_hood_shut_0{1 + v % 3}', [0.05, 1.2, 0.14][v % 3], 0.5), s), 0.85 if big else 0.35 if light else 0.65, 0, -0.2)
    # weight
    if not light:
        m.add(band(rate(load('rubble_crash', 0, 1.3), 0.94 + 0.03 * v), None, 900), 0.85 if big else 0.45, 0.002)
        m.add(rate(load('impact_metal_4'), s), 1.35 if big else 0.6, 0.001)
        m.add(band(rate(load('crash_wreck_03', 0.60, 0.5), s), None, 130), 1.5 if big else 0.6, 0.001)   # the lowest part of a real crash
    # breakup
    if not light: m.add(rate(load(f'glass_shatter_close_0{1 + v}'), 0.92), 0.34 if big else 0.2, 0.05, 0.55 if v % 2 else -0.55)
    if big: m.add(rate(load(f'glass_debris_fall_close_0{1 + v % 4}'), 0.95), 0.2, 0.42 + 0.03 * v, -0.5 if v % 2 else 0.5)
    x = np.stack([band(m.b[:, c], 38, 15000) for c in range(2)], 1)
    # the shape of the blow: full through the crush, then it falls away
    x *= np.interp(d, *{'big': ([0, .045, .09, .32, .6, 1.0, 1.9], [1.15, 1.15, 1, .95, .55, .28, .1]), 'mid': ([0, .035, .07, .2, .5, 1], [1.15, 1.15, 1, .85, .4, .1]), 'light': ([0, .06, .2, .42], [1, .8, .3, 0])}[kind])[:, None]
    # the low end and the rest are levelled apart, so neither pushes the other away
    lo = np.stack([band(x[:, c], None, 150, 4) for c in range(2)], 1); hi = np.stack([band(x[:, c], 150, None, 4) for c in range(2)], 1)
    hi = hi + 0.6 * np.stack([band(hi[:, c], 320, 4200, 1) for c in range(2)], 1)     # the range every speaker can play, a little forward
    drive = {'big': 2.2, 'mid': 1.9, 'light': 1.5}[kind]
    lo = np.tanh(lo / np.abs(lo).max() * 1.6) * (0.42 if big else 0.3 if not light else 0.15); hi = limit(np.tanh(hi / np.abs(hi).max() * drive), 0.8)
    x = limit(lo + hi, 0.92)
    return x * np.minimum(1, (len(x) - np.arange(len(x))) / ((0.4 if big else 0.1 if light else 0.2) * SR))[:, None]


if __name__ == '__main__':
    for kind, n in COUNT.items():
        xs = [make(kind, v) for v in range(n)]
        # the variants of one size are equally loud (energy of the first 250 ms)
        e = [np.sqrt((x[:int(0.25 * SR)] ** 2).mean()) for x in xs]; ref = min(e)
        for v, x in enumerate(xs):
            y = (x * ref / e[v]).astype(np.float32)
            subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '160k' if kind == 'big' else '128k', os.path.join(SFX, f'impact_{kind}_{v}.mp3')], input=y.tobytes(), check=True)
            ph = band(y.mean(1), 220, 9000); r = lambda a, b, z: 20 * np.log10(np.sqrt((z[int(a * SR):int(b * SR)] ** 2).mean()) + 1e-9)
            W = [(0, .03), (.03, .1), (.1, .25), (.25, .4 if kind == 'light' else .5)] + ([(.5, .9)] if kind != 'light' else [])
            print(f'impact_{kind}_{v} peak {np.abs(y).max():.2f}  full', *[f'{r(*w, y.mean(1)):.1f}' for w in W], ' phone', *[f'{r(*w, ph):.1f}' for w in W])
