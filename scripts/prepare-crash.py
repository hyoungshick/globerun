"""Mixes assets/sfx/crash_*.mp3 and crash_heavy_*.mp3 from recordings: no oscillators, no noise generators.

A crash lands in two beats, steel first and then the blast with a struck drum under it, and the highs die
away first so nothing hisses after the hit. Usage: python3 scripts/prepare-crash.py SRC [OUT [FLAVOUR]]
SRC holds mono 44.1 kHz WAVs of the sources named in assets/sfx/CREDITS.md:
  expl_zaq, expl_reade, expl_es_s, expl_es_m   explosions        rock, hit2          rock break, struck object
  taiko_lo|mid|hi, kick_orch, kick_orch2, kick_power, tom_power  drums rendered dry from FluidR3 GM
  k_<name>                                     assets/sfx/<name>.mp3 (Kenney)
FLAVOUR: A two beats (the one in the game), B steel first, C blast first. With OUT it writes WAVs there.
"""
import sys, os, subprocess, tempfile, numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, sosfiltfilt, resample
SR = 44100; SRC = sys.argv[1]
def load(n):
    sr, a = wavfile.read(f'{SRC}/{n}.wav'); a = a.astype(np.float64)
    if a.ndim > 1: a = a.mean(1)
    if np.abs(a).max() > 8: a /= 32768
    a /= np.abs(a).max() + 1e-9
    i = int(np.argmax(np.abs(a) > 0.12)); return a[max(0, i - 40):]   # start on the attack
def rate(a, r): n = np.arange(0, len(a) - 1, r); return np.interp(n, np.arange(len(a)), a)
def filt(a, lo=None, hi=None, o=2):
    if lo: a = sosfilt(butter(o, lo, 'high', fs=SR, output='sos'), a)
    if hi: a = sosfilt(butter(o, hi, 'low', fs=SR, output='sos'), a)
    return a
def fade(a, hold, tau):   # hold, then an exponential release: the length of a layer
    t = np.arange(len(a)) / SR; return a * np.where(t < hold, 1, np.exp(-(t - hold) / tau))
def dampen(a, f0, f1, tau):   # the highs die first, as they do in a real space: no hiss left hanging
    t = np.arange(len(a)) / SR; out = np.zeros_like(a); edges = [f0, f0 * .6, f0 * .35, f1 * 1.4, f1]
    bank = [filt(a, None, f, 2) for f in edges]; pos = (1 - np.exp(-t / tau)) * (len(edges) - 1)
    for k, b in enumerate(bank): out += b * np.clip(1 - np.abs(pos - k), 0, 1)
    return out
def norm(a): return a / (np.sqrt(np.mean(a[:int(.25 * SR)] ** 2)) + 1e-9)
def mix(layers, sec, drive, ceil=0.89):
    y = np.zeros(int(sec * SR))
    for a, g_db, delay in layers:
        i = int(delay * SR); a = norm(a) * 10 ** (g_db / 20) * .1; n = min(len(a), len(y) - i); y[i:i + n] += a[:n]
    y = filt(y, 34, None, 2)
    pk = np.abs(y).max(); y = np.tanh(y / pk * drive) / np.tanh(drive)          # one glue stage: density without fuzz
    y = dampen(y, 13000, 2600, 0.16)
    n = int(.12 * SR); y[-n:] *= np.linspace(1, 0, n) ** 2
    return y / np.abs(y).max() * ceil
# weight: a struck drum skin (recorded); body: a real blast; metal: struck steel; crack: the first contact
def crash(f, i, heavy):
    j = [1.0, .955, 1.045, .985][i % 4]; h = 1 if heavy else 0
    drum = ['taiko_mid', 'taiko_lo', 'taiko_hi', 'taiko_mid'][i % 4]; punch = ['kick_orch', 'kick_power', 'tom_power', 'kick_orch2'][i % 4]
    blast = [['expl_zaq', 'expl_reade', 'expl_zaq', 'expl_reade'], ['expl_reade', 'expl_zaq', 'expl_es_s', 'expl_reade']][h][i % 4]
    plate = ['k_plate_heavy_0', 'k_plate_heavy_2', 'k_car_impact_0', 'k_plate_heavy_1'][i % 4]
    g = {'A': dict(drum=0, punch=1, blast=3, plate=-1, crack=-2, tail=-9, rock=-14, gap=.075), 'B': dict(drum=-3, punch=1, blast=-5, plate=0, crack=-3, tail=-14, rock=-12, gap=0), 'C': dict(drum=1, punch=0, blast=4, plate=-6, crack=-4, tail=-5, rock=-16, gap=0)}[f]
    d = g['gap'] * (1 + .15 * h)   # A lands in two beats: steel first, then the blast and the weight ("kwa-KWANG")
    L = [(fade(filt(rate(load(drum), 1.12 * j), 38, 260), .10, .14 + .08 * h), g['drum'] + 2 * h, d),
         (fade(filt(rate(load(punch), 1.05 * j), 70, 1800), .06, .07), g['punch'], 0),
         (fade(filt(rate(load(blast), (.98 - .1 * h) * j), 85, 6500), .09 + .05 * h, .15 + .10 * h), g['blast'] + h, d + .002),
         (fade(filt(rate(load(plate), .84 * j), 180, 7500), .10, .12 + .04 * h), g['plate'], .001),
         (fade(filt(rate(load('k_metal_heavy_' + str(i % 2)), .8 * j), 400, 9000), .04, .05), g['plate'] - 2, 0),
         (fade(filt(rate(load('hit2'), 1.0 * j), 700, 11000), .012, .022), g['crack'], 0),
         (fade(filt(rate(load('rock'), .9 * j), 200, 4200), .10, .13), g['rock'], d + .03),
         (fade(filt(rate(load('expl_es_m' if i % 2 else 'expl_reade'), .62 * j), 90, 1100), .05, .30 + .12 * h), g['tail'] + 2 * h, d + .05)]
    # the blast's own midrange, so a phone speaker (nothing below 250 Hz) still gets the punch
    L.append((fade(filt(rate(load(blast), 1.25 * j), 350, 5200), .07, .10 + .05 * h), g['blast'] - 3, d + .001))
    if d: L.append((fade(filt(rate(load('k_punch_heavy_1'), 1.0 * j), 60, 2500), .05, .07), 1, d))
    return mix(L, 1.15 + .45 * h, 1.7 + .3 * h)
if __name__ == '__main__':
    flavour = sys.argv[3] if len(sys.argv) > 3 else 'A'
    game = len(sys.argv) < 3
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'sfx') if game else sys.argv[2]
    os.makedirs(out, exist_ok=True)
    for heavy in (0, 1):
        for i in range(4):
            name, y = f"{'crash_heavy' if heavy else 'crash'}_{i}", (crash(flavour, i, heavy) * 32767).astype(np.int16)
            if not game: wavfile.write(f'{out}/{flavour}_{name}.wav', SR, y); continue
            with tempfile.NamedTemporaryFile(suffix='.wav') as w:
                wavfile.write(w.name, SR, y)
                subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', w.name, '-ac', '1', '-b:a', '128k', f'{out}/{name}.mp3'], check=True)
