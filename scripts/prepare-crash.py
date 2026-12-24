"""Mixes assets/sfx/crash_*.mp3, crash_heavy_*.mp3 and crash_ko_*.mp3 from recordings (no synthesis).

Usage: python3 scripts/prepare-crash.py SRC [OUT]     (with OUT, WAVs are written there instead)
SRC holds 44.1 kHz float WAVs of the sources listed in assets/sfx/CREDITS.md. The Pixabay files are not in the
repository: their licence allows using them in a mix, not passing them on as they are.
  px_crash, px_crash2, px_clank, px_heavy, px_boom, px_glass     Pixabay
  kick_orch, kick_power, tom_power, taiko_mid, taiko_lo          drums rendered dry from FluidR3 GM

How a crash is built, layer by layer:
  contact   struck steel, a few hundredths of a second: tells the ear the exact moment
  body      a car crash, short and dense: what the hit is made of
  weight    drum and blast below 140 Hz, in mono: what the chest feels
  debris    the tail of a longer crash, wide, ducked under the hit and darkening as it dies: no hiss is left
A hard hit lands in two beats, steel and then the blast. The last hit (ko) adds glass and a long, low end.
"""
import sys, os, subprocess, tempfile, numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, sosfiltfilt, resample_poly
SR = 44100; SRC = sys.argv[1]; CACHE = {}

def load(n):
    if n not in CACHE:
        sr, a = wavfile.read(f'{SRC}/{n}.wav'); a = a.astype(np.float64); assert sr == SR, n
        if a.ndim == 1: a = np.stack([a, a], 1)
        a = a / np.abs(a).max(); i = int(np.argmax(np.abs(a).max(1) > .12)); CACHE[n] = a[max(0, i - 44):]
    return CACHE[n]
def rate(a, r):
    n = np.arange(0, len(a) - 1, r); return np.stack([np.interp(n, np.arange(len(a)), a[:, c]) for c in (0, 1)], 1)
def band(a, lo=None, hi=None, o=2):
    if lo: a = sosfilt(butter(o, lo, 'high', fs=SR, output='sos'), a, axis=0)
    if hi: a = sosfilt(butter(o, hi, 'low', fs=SR, output='sos'), a, axis=0)
    return a
def env(a, hold, tau, attack=0):
    t = np.arange(len(a)) / SR; e = np.where(t < hold, 1, np.exp(-(t - hold) / tau))
    if attack: e = e * np.minimum(1, t / attack)
    return a * e[:, None]
def width(a, w):
    m, s = a.mean(1), (a[:, 0] - a[:, 1]) / 2; return np.stack([m + s * w, m - s * w], 1)
def spread(a, ms=11, w=.5):   # a mono recording gets sides from its own delayed highs; the sum stays as it was
    d = int(ms * SR / 1000); s = band(a.mean(1)[:, None].repeat(2, 1), 500)[:, 0]; s = np.concatenate([np.zeros(d), s[:-d]]) * w
    return np.stack([a[:, 0] + s, a[:, 1] - s], 1)
def level(a, sec=.2): return a / (np.sqrt(np.mean(a[:int(sec * SR)] ** 2)) + 1e-9) * .1
def darken(a, f0, f1, tau):   # the highs die first, as in a real space
    t = np.arange(len(a)) / SR; fs = np.geomspace(f0, f1, 6); pos = (1 - np.exp(-t / tau)) * 5; out = np.zeros_like(a)
    for k, f in enumerate(fs): out += band(a, None, f) * np.clip(1 - np.abs(pos - k), 0, 1)[:, None]
    return out
def follow(a, tau):
    e = np.abs(a).max(1); k = np.exp(-1 / (tau * SR)); return sosfilt([[1 - k, 0, 0, 1, -k, 0]], e)
def punch(a, amt):   # transient shaper: the attack (fast level over slow level) is lifted, what follows it is not
    g = np.clip(follow(a, .0015) / (follow(a, .035) + 1e-4), 1, 4) ** amt; return a * np.minimum(g, 2.2)[:, None]
def comp(a, thr, ratio, tau=.012):
    e = 20 * np.log10(follow(a, tau) + 1e-6); return a * (10 ** (np.minimum(0, thr - e) * (1 - 1 / ratio) / 20))[:, None]
def limit(a, ceil):   # look-ahead peak limiter on the 4x oversampled signal
    from scipy.ndimage import minimum_filter1d, uniform_filter1d
    pk = np.abs(resample_poly(a, 4, 1, axis=0)).max(1)[:len(a) * 4].reshape(-1, 4).max(1)
    g = np.minimum(1, ceil / np.maximum(pk, 1e-9)); g = uniform_filter1d(minimum_filter1d(g, 133), 133); return a * g[:, None]

def build(layers, sec, loud, dark):
    n = int(sec * SR); low = np.zeros((n, 2)); hit = np.zeros((n, 2)); tail = np.zeros((n, 2))
    for bus, a, db, at in layers:
        i = int(at * SR); a = a[:n - i] * 10 ** (db / 20); b = {'low': low, 'hit': hit, 'tail': tail}[bus]
        seg = b[i:i + len(a)]
        if bus == 'low' and np.sum(seg[:2600] * a[:2600]) < 0: a = -a   # low layers push the same way, never cancel
        seg += a
    low = low.mean(1)[:, None].repeat(2, 1)
    duck = 1 / (1 + 7 * follow(hit, .05)); tail *= duck[:, None]       # the debris makes room for the hit
    hit = punch(hit, .35); hit = hit + .35 * comp(hit, -28, 5)          # a little parallel compression: density under the attack
    low = np.tanh(low * 2.2) / 2.2 + .25 * band(np.tanh(low * 6) / 6, 120, 420)   # harmonics carry the bass to small speakers
    y = darken(hit + tail, 16000, dark, .22) + low
    y = band(y, 32); y = y / np.abs(y).max()
    y = np.tanh(y * loud) / np.tanh(loud); y = limit(y / np.abs(y).max() * 1.05, .87)
    f = int(.2 * SR); y[-f:] *= (np.linspace(1, 0, f) ** 2)[:, None]
    return y

J = [1.0, .94, 1.06, .97, 1.03]
def contact(i, db): return ('hit', env(width(band(rate(load('px_clank'), [1.12, 1.0, 1.24, .94, 1.06][i]), 260, 12000), 1.2), .035, .05), db, 0)
def body(i, r, hold, tau, db, at=0):
    return ('hit', env(spread(band(rate(load('px_crash2'), r * J[i]), 110, 11000)), hold, tau), db, at)
def drum(i, db, at=0): return ('low', env(level(band(rate(load(['kick_orch', 'tom_power', 'kick_power', 'taiko_mid', 'kick_orch'][i]), J[i]), 36, 170)), .06, .09), db, at)
def crash(i):
    s = load('px_crash')[int([.02, .16, .30, .09, .23][i] * SR):]
    return build([contact(i, 0), body(i, .98, .05, .12, 0), drum(i, 12),
                  ('low', env(level(band(rate(load('px_heavy'), 1.12 * J[i]), 36, 150)), .07, .15), 10, .004),
                  ('tail', env(width(band(rate(s, 1.04 * J[i]), 260, 7500), 2.2), .12, .20, .03), -4, .03)], 1.15, 1.7, 2400)
def heavy(i):
    s = load('px_crash')[int([.0, .22, .12, .34, .06][i] * SR):]; d = [.088, .096, .082, .092, .100][i]
    return build([contact(i, 1), body(i, 1.12, .018, .022, -3), drum(i, 2), ('hit', contact((i + 2) % 5, 0)[1], -1, d), body(i, .84, .08, .17, 1, d), drum((i + 2) % 5, 13, d),
                  ('hit', env(width(band(rate(load('px_heavy'), .98 * J[i]), 130, 6000), 1.1), .09, .19), -4, d),
                  ('low', env(level(band(rate(load('px_boom'), 1.10 * J[i]), 34, 150)), .14, .26), 12, d),
                  ('tail', env(width(band(rate(s, .94 * J[i]), 220, 7000), 2.4), .24, .28, .04), -3, d + .03),
                  ('tail', env(width(band(rate(load('px_glass'), J[i]), 1800, 9500), 1.3), .10, .16, .01), -19, d + .05)], 1.75, 1.8, 1900)
def ko(i):
    d = .1
    return build([contact(i, 1), body(i, 1.05, .02, .025, -3), drum(i, 3), ('hit', contact(i + 2, 0)[1], -1, d), body(i, .74, .08, .22, 1, d), drum(3, 13, d),
                  ('hit', env(width(band(rate(load('px_heavy'), .84 * J[i]), 110, 5500), 1.2), .12, .28), -5, d),
                  ('low', env(level(band(rate(load('px_boom'), .82 * J[i]), 32, 140)), .20, .48), 12, d),
                  ('tail', env(width(band(rate(load('px_crash'), .80 * J[i]), 180, 6500), 2.4), .50, .42, .05), -4, d + .04),
                  ('tail', env(width(band(rate(load('px_glass'), .92 * J[i]), 1500, 9500), 1.4), .30, .30, .01), -15, .16)], 2.9, 1.8, 1500)

if __name__ == '__main__':
    game = len(sys.argv) < 3
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'sfx') if game else sys.argv[2]
    os.makedirs(out, exist_ok=True)
    for fam, make, n in (('crash', crash, 5), ('crash_heavy', heavy, 5), ('crash_ko', ko, 2)):
        for i in range(n):
            y = (make(i) * 32767).astype(np.int16)
            if not game: wavfile.write(f'{out}/{fam}_{i}.wav', SR, y); continue
            with tempfile.NamedTemporaryFile(suffix='.wav') as w:
                wavfile.write(w.name, SR, y)
                subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', w.name, '-c:a', 'libmp3lame', '-b:a', '160k', f'{out}/{fam}_{i}.mp3'], check=True)
