"""The crash sounds of the game, cut together from real recordings only (assets/sfx/impact_*.mp3).

A crash used to be put together while playing: short recordings plus about forty oscillators and noise bursts.
A first set of finished files was mostly synthesized too (about 70% of what is heard), and it sounded like it.
So nothing here is generated. Every layer is a recording:
  crash   a real car crash (metal giving way, glass, pieces coming down): the main voice of big and mid,
  hit     the first contact: a hammer, a slam, struck metal and plates,
  weight  a heavy punch, a pick in rock and a heavy thing dropped, for the low end,
  scrap   pots and thin plates falling, behind a big one.
They are cut, played a little slower for weight (never below 0.78 of their speed, or they turn into an effect),
balanced, and pressed together lightly.

Four variants each of big, mid and light. Sources and licences: assets/sfx/CREDITS.md.
Usage (needs numpy, scipy, ffmpeg):  python3 tools/music/make_impacts.py
"""
import os, subprocess
import numpy as np
from scipy.signal import butter, sosfilt

SR = 44100
HERE = os.path.dirname(os.path.abspath(__file__))
SFX = os.path.join(os.path.dirname(os.path.dirname(HERE)), 'assets', 'sfx')
REC = os.path.join(HERE, 'recordings')


def load(name, at=0.0):
    """A recording from its first contact (or from `at` seconds on), at full scale."""
    p = os.path.join(REC, name + '.mp3'); p = p if os.path.exists(p) else os.path.join(SFX, name + '.mp3')
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).astype(float)[int(at * SR):]
    on = int(np.argmax(np.abs(x) > 0.25 * np.abs(x).max())); x = x[max(0, on - 60):].copy()
    x[:40] *= np.linspace(0, 1, 40); t = min(len(x) // 2, int(0.18 * SR)); x[-t:] *= np.linspace(1, 0, t) ** 1.5   # no cut-off room tone
    return x / np.abs(x).max()


def rate(x, r):
    return np.interp(np.arange(0, len(x) - 1, r), np.arange(len(x)), x)


def band(x, lo, hi, order=2):
    if lo: x = sosfilt(butter(order, lo, 'high', fs=SR, output='sos'), x)
    if hi: x = sosfilt(butter(order, hi, 'low', fs=SR, output='sos'), x)
    return x


def press(x, thr, ratio, att=0.002, rel=0.09):
    """A compressor: brings the body of the crash up behind its first blow."""
    e = np.abs(x); env = np.zeros_like(e); g = 0.0; a, r = np.exp(-1 / (att * SR)), np.exp(-1 / (rel * SR))
    for i, v in enumerate(e): g = (a if v > g else r) * g + (1 - (a if v > g else r)) * v; env[i] = g
    return x * np.maximum(1, env / thr) ** (1 / ratio - 1)


class Mix:
    def __init__(self, sec):
        self.n = int(sec * SR); self.b = np.zeros((self.n, 2))

    def add(self, x, gain, at=0.0, pan=0.0):
        i = int(at * SR); x = x[:max(0, self.n - i)]
        a = (pan + 1) * np.pi / 4
        self.b[i:i + len(x), 0] += x * gain * np.cos(a) * 1.414; self.b[i:i + len(x), 1] += x * gain * np.sin(a) * 1.414


# where each variant enters the two crash recordings: (recording, second, speed), then a second one under it
CRASH = [(('car_crash-2', 0.33, 0.88), ('car_crash-1', 0.03, 0.80)), (('car_crash-1', 0.50, 0.86), ('car_crash-2', 0.33, 0.80)),
         (('car_crash-1', 0.03, 0.90), ('car_crash-2', 0.50, 0.82)), (('car_crash-2', 0.50, 0.84), ('car_crash-1', 0.50, 0.92))]


def make(kind, v):
    big, light = kind == 'big', kind == 'light'
    m = Mix({'big': 1.6, 'mid': 1.0, 'light': 0.42}[kind]); s = {'big': 0.82, 'mid': 0.95, 'light': 1.05}[kind]
    if not light:
        (a, at, r), (b, bt, q) = CRASH[v]; k = 1 if big else 1.14
        m.add(press(band(rate(load(a, at), r * k), 70, None), 0.25, 2.5), 1.25 if big else 1.1, 0, -0.18)
        if big: m.add(press(band(rate(load(b, bt), q), 70, None), 0.25, 2.5), 0.8, 0.028, 0.32)
    else:
        m.add(rate(load('car_crash-1', [0.03, 0.5, 0.82, 1.0][v]), 1.2)[:int(0.16 * SR)] * np.linspace(1, 0, int(0.16 * SR)) ** 1.5, 0.45, 0.002, 0.1)
    # first contact
    m.add(rate(load(f'hammer-{1 + v % 2}'), s), 0.8, 0, 0.05); m.add(rate(load(f'metal_med_{v % 3}'), s * 0.9), 0.42, 0, -0.15)
    m.add(rate(load(f'impactTin_medium_00{v}'), s * 0.9), 0.4, 0.004, 0.25)
    m.add(rate(load(f'impactPlate_light_00{v}'), s * 0.95), 0.4 if light else 0.5, 0.003, -0.3)
    if not light:
        m.add(rate(load(f'ground_slam-{[2, 3, 5, 1][v]}'), s), 0.75, 0); m.add(rate(load(f'metal_heavy_{v}'), s), 0.6, 0); m.add(rate(load(f'plate_heavy_{v % 3}'), s), 0.5, 0.008, 0.2)
    # weight
    m.add(rate(load(f'punch_heavy_{v % 3}'), s * 1.15), 0.95 if big else 0.7 if not light else 0.35, 0)
    if not light:
        m.add(rate(load(f'impactMining_00{1 + v % 3}'), 0.9), 0.9 if big else 0.4, 0.002)
        m.add(rate(load(f'impactSoft_heavy_00{[0, 1, 3, 4][v]}'), 0.86 if big else 1.1), 2.0 if big else 1.2, 0.004)
    # what comes down after
    if big: m.add(rate(load(f'metalPot{[1, 3][v % 2]}'), 0.84), 0.30, 0.2 + 0.03 * v, [0.5, -0.5][v % 2])
    x = np.stack([band(m.b[:, c], 36, 15000) for c in range(2)], 1)
    x = x + 0.5 * np.stack([band(x[:, c], 300, 3800, 1) for c in range(2)], 1)     # the range every speaker can play, a little forward
    x /= np.abs(x).max(); x = np.tanh(x * 2.6) / np.tanh(2.6)                      # tape-like, no more: the recordings stay themselves
    x *= np.minimum(1, (len(x) - np.arange(len(x))) / ((0.3 if big else 0.2 if not light else 0.1) * SR))[:, None]
    return x / np.abs(x).max() * 0.94


if __name__ == '__main__':
    for kind in ('big', 'mid', 'light'):
        xs = [make(kind, v) for v in range(4)]
        # the variants of one size are equally loud (energy of the first 250 ms)
        e = [np.sqrt((x[:int(0.25 * SR)] ** 2).mean()) for x in xs]; ref = min(e)
        for v, x in enumerate(xs):
            y = (x * ref / e[v]).astype(np.float32)
            subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '128k', os.path.join(SFX, f'impact_{kind}_{v}.mp3')], input=y.tobytes(), check=True)
            ph = band(y.mean(1), 220, 9000); r = lambda a, b, z: 20 * np.log10(np.sqrt((z[int(a * SR):int(b * SR)] ** 2).mean()) + 1e-9)
            W = [(0, .03), (.03, .1), (.1, .25), (.25, .4 if kind == 'light' else .5)] + ([(.5, .9)] if kind != 'light' else [])
            print(f'impact_{kind}_{v} peak {np.abs(y).max():.2f}  full', *[f'{r(*w, y.mean(1)):.1f}' for w in W], ' phone', *[f'{r(*w, ph):.1f}' for w in W])
