"""Builds the parts a collision is made of (assets/sfx/imp_*.mp3) and the takedown (crash_ko_*.mp3).

Usage: python3 scripts/prepare-crash.py SRC [OUT]     (with OUT, WAVs are written there instead)
SRC holds 44.1 kHz stereo float WAVs of the recordings listed in assets/sfx/CREDITS.md (no synthesis anywhere):
  px_*    the owner's picks from Pixabay (not in the repository: their licence allows a mix, not passing them on)
  ki_*    Kenney impact sounds          oga_*  OpenGameArt (both CC0, from the npm package game-sound-effects)
  kick_*, tom_power, taiko_*            drums rendered dry from FluidR3 GM

The game does not play a finished crash. It plays these parts in the amounts the collision calls for
(SoundStudio.playImpact, from Impact.of): a slow, heavy meeting is mostly thud; a fast one rings; metal that is
driven in buckles; enough energy and pieces fly.
  imp_thud    the weight: a struck drum skin under a heavy blow, dark. What a slow bump is.
  imp_slam    the same for the biggest hits: lower, longer, with the room in it
  imp_metal   steel meeting steel: the crack, the plate, and its ring
  imp_body    a car body taking the hit: short and dense
  imp_crumple sheet metal buckling after the contact: the longer and lower, the deeper it went
  imp_debris  glass and trim coming off
  imp_wood    a trunk or a post        imp_soft   a body without panels (the hippo, the dino, an animal)
"""
import sys, os, subprocess, tempfile, numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, resample_poly
from scipy.ndimage import minimum_filter1d, uniform_filter1d
SR = 44100; SRC = sys.argv[1]; CACHE = {}

def load(n, start=0.0):
    if n not in CACHE:
        sr, a = wavfile.read(f'{SRC}/{n}.wav'); a = a.astype(np.float64); assert sr == SR, n
        if a.ndim == 1: a = np.stack([a, a], 1)
        a = a / np.abs(a).max(); i = int(np.argmax(np.abs(a).max(1) > .12)); CACHE[n] = a[max(0, i - 44):]
    return CACHE[n][int(start * SR):]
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
def darken(a, f0, f1, tau):   # the highs die first, as in a real space: nothing hisses after the hit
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
    pk = np.abs(resample_poly(a, 4, 1, axis=0)).max(1)[:len(a) * 4].reshape(-1, 4).max(1)
    g = np.minimum(1, ceil / np.maximum(pk, 1e-9)); g = uniform_filter1d(minimum_filter1d(g, 133), 133); return a * g[:, None]

# layers: (bus, samples, dB, at seconds). low: summed in mono, phase-aligned. hit: transient-shaped. tail: ducked under the hit.
def build(layers, sec, loud=1.5, dark=2200, hi=16000, pch=.35, tau=.22, fade=.2):
    n = int(sec * SR); bus = {k: np.zeros((n, 2)) for k in ('low', 'hit', 'tail')}
    for b, a, db, at in layers:
        i = int(at * SR); a = a[:n - i] * 10 ** (db / 20); seg = bus[b][i:i + len(a)]
        if b == 'low' and np.sum(seg[:2600] * a[:2600]) < 0: a = -a   # low layers push the same way, never cancel
        seg += a
    low = bus['low'].mean(1)[:, None].repeat(2, 1); hit, tail = bus['hit'], bus['tail']
    if hit.any():
        tail = tail * (1 / (1 + 7 * follow(hit, .05)))[:, None]       # what comes after makes room for the hit
        hit = punch(hit, pch); hit = hit + .35 * comp(hit, -28, 5)     # a little parallel compression: density under the attack
    low = np.tanh(low * 2.2) / 2.2 + .25 * band(np.tanh(low * 6) / 6, 120, 420)   # harmonics carry the bass to small speakers
    y = darken(hit + tail, hi, dark, tau) + low
    y = band(y, 40, None, 3); y = y / np.abs(y).max()
    y = np.tanh(y * loud) / np.tanh(loud); y = limit(y / np.abs(y).max() * 1.05, .87)
    f = int(fade * SR); y[-f:] *= (np.linspace(1, 0, f) ** 2)[:, None]
    return y

J = [1.0, .94, 1.06, .97, 1.03, .91]
DRUM = ['kick_orch', 'tom_power', 'kick_power', 'taiko_mid', 'kick_orch2', 'taiko_hi']
def drum(i, db, at=0, r=1.0, hold=.06, tau=.09): return ('low', env(level(band(rate(load(DRUM[i % 6]), r * J[i % 6]), 44, 200)), hold, tau), db, at)

def thud(i):      # a heavy blow with nothing ringing: drum skin, a mass landing, the knock of the body
    return build([drum([0, 1, 2, 4][i], 10, r=1.3, hold=.07, tau=.12),
                  ('low', env(level(band(rate(load('px_heavy'), 1.3 * J[i]), 55, 200)), .08, .14), 7, .003),
                  ('hit', env(band(rate(load(f'ki_soft_{i}'), .9 * J[i]), 90, 900), .06, .09), 3, 0),
                  ('hit', env(band(rate(load(f'ki_punch_{(i + 2) % 5}'), .85 * J[i]), 110, 1200), .05, .08), 1, .002),
                  ('hit', env(band(rate(load(f'ki_mining_{i}'), .8 * J[i]), 180, 2200), .03, .07), -1, 0),
                  ('hit', env(band(rate(load(f'oga_slam_{[1, 4, 1, 4][i]}'), .8 * J[i]), 100, 1800), .04, .09), -2, .001),
                  ('tail', env(width(band(rate(load('px_heavy', [.05, .18, .1, .25][i]), .8 * J[i]), 140, 1100), 1.6), .08, .16, .02), -10, .02)],
                 .8, 1.6, 1300, hi=5000, pch=.35, tau=.16)
def slam(i):      # the biggest: a great drum, a blast underneath, the air moving
    return build([drum(3 + 2 * (i % 2), 8, r=1.05 - .04 * i, hold=.10, tau=.2),
                  ('low', env(level(band(rate(load('taiko_lo'), 1.1 * J[i]), 45, 170)), .12, .28), 6, .004),
                  ('low', env(level(band(rate(load('px_boom'), 1.15 * J[i]), 42, 160)), .2, .42), 6, .008),
                  ('hit', env(band(rate(load('px_heavy'), .86 * J[i]), 100, 2200), .10, .22), 1, 0),
                  ('hit', env(band(rate(load(f'oga_slam_{[1, 4, 1][i]}'), .7 * J[i]), 120, 2400), .05, .12), -3, 0),
                  ('tail', env(width(band(rate(load('px_boom', .1), .75 * J[i]), 90, 700), 1.8), .3, .4, .04), -8, .05)],
                 1.7, 1.7, 900, hi=5000, pch=.35, tau=.24, fade=.35)
def metal(i):     # steel on steel: crack, plate, ring
    return build([('hit', env(width(band(rate(load('px_clank'), [1.0, .88, 1.12, .8, .94, 1.2][i]), 200, 13000), 1.2), .05, .09), 0, 0),
                  ('hit', env(band(rate(load(f'ki_metal_heavy_{i % 5}'), [.9, .8, 1.0, .75, .85, .95][i]), 320, 12000), .03, .05), -2, 0),
                  ('hit', env(spread(band(rate(load(f'ki_plate_heavy_{(i * 2) % 5}'), .82 * J[i]), 200, 9000)), .07, .12), -3, .001),
                  ('hit', env(band(rate(load(f'ki_metal_med_{i % 5}'), .7 * J[i]), 350, 9000), .03, .07), -7, .002),
                  ('hit', env(width(band(rate(load('px_crash', [0, .03, .06, .1, .14, .02][i]), [1.0, 1.1, .92, 1.05, .96, 1.15][i]), 2500, 15000), 1.6), .03, .07), -4, 0),
                  ('tail', env(width(band(rate(load('px_glass', [0, .05, .1, .02, .07, .12][i]), [.8, .9, .75, .85, .95, .7][i]), 2200, 13000), 1.4), .04, .12, .004), -10, .012),
                  ('tail', env(width(spread(band(rate(load(f'ki_plate_med_{i % 5}'), .7 * J[i]), 260, 7000), 14, .6), 1.5), .08, .22, .004), -1, .01),
                  ('tail', env(width(spread(band(rate(load(f'oga_clang_{1 + i % 3}'), [.8, .9, .72, 1.0, .85, .78][i]), 220, 5200), 17, .7), 1.6), .10, .34, .006), -2, .012)],
                 1.1, 1.5, 4500, hi=18000, pch=.5, tau=.5)
def body(i):      # a car taking it: short, dense, no tail of its own
    s = [('px_crash2', 0, 1.0), ('oga_crash_1', 0, .92), ('px_crash', 0, .95), ('oga_crash_2', 0, .9)][i]
    return build([('hit', env(spread(band(rate(load(s[0], s[1]), s[2]), 140, 10000)), .06, .10), 0, 0),
                  ('hit', env(band(rate(load(f'ki_plate_heavy_{i}'), .9), 160, 6000), .05, .07), -8, 0),
                  ('tail', env(width(band(rate(load('px_crash', .1 + .12 * i), 1.0), 300, 7000), 2.0), .06, .12, .02), -9, .03)],
                 .7, 1.6, 5000, hi=18000, pch=.4, tau=.4)
def crumple(i):   # panels folding after the contact: it swells in, grinds, and dies low
    a = [('px_crash', .12, .80), ('px_crash', .42, .74), ('oga_crash_1', .07, .76), ('px_heavy', .12, .9), ('px_crash', .26, .68)][i]
    b = [('px_heavy', .2, .8), ('oga_crash_2', .38, .8), ('px_crash', .5, .7), ('oga_crash_1', .3, .7), ('oga_crash_2', .06, .66)][i]
    return build([('tail', env(width(spread(band(rate(load(a[0], a[1]), a[2]), 170, 9000), 11, .3), 1.3), .30 + .05 * i, .30, .035), 0, 0),
                  ('tail', env(width(spread(band(rate(load(b[0], b[1]), b[2]), 220, 7000), 15, .35), 1.3), .22, .34, .06), -5, .05),
                  ('tail', env(band(rate(load(f'ki_plate_med_{i}'), .55), 200, 3000), .05, .12, .01), -12, .09)],
                 1.6, 1.3, 2600, hi=13000, tau=.55, fade=.4)
def debris(i):    # glass and trim
    return build([('tail', env(width(band(rate(load('px_glass'), [1.0, .9, 1.1][i]), 1400, 10500), 1.2), .25, .3, .01), 0, 0),
                  ('tail', env(width(band(rate(load('px_crash', .9), [1.0, 1.1, .92][i]), 800, 8000), 1.5), .2, .25, .02), -7, .03)],
                 1.7, 1.2, 5000, hi=17000, tau=.7, fade=.4)
def wood(i):      # a trunk does not ring: a knock, a crack, a low end
    return build([drum(1 + i, 6, r=1.1), ('hit', env(band(rate(load(f'ki_wood_{i}'), .9 * J[i]), 60, 2500), .05, .06), 2, 0),
                  ('hit', env(band(rate(load(f'oga_chop_{[1, 3, 5][i]}'), .8 * J[i]), 300, 6000), .03, .05), -1, 0),
                  ('hit', env(band(rate(load(f'ki_punch_{i}'), 1.0), 110, 900), .05, .07), -5, .002)],
                 .6, 1.5, 1500, hi=8000, pch=.35, tau=.12)
def soft(i):      # a body without panels
    return build([drum(i, 6, r=1.0), ('hit', env(band(rate(load(f'ki_soft_{i + 1}'), .95 * J[i]), 70, 900), .06, .09), 2, 0),
                  ('hit', env(band(rate(load(f'ki_punch_{i + 1}'), .9 * J[i]), 90, 1400), .05, .08), 0, .002)],
                 .6, 1.5, 700, hi=3000, pch=.25, tau=.12)
def ko(i):        # the last hit: steel, then everything, then the pieces, with a low end that rolls away
    d = .1
    m = lambda k, r, db, at: ('hit', env(width(band(rate(load('px_clank'), r), 220, 12000), 1.2), .04, .06), db, at)
    return build([m(i, 1.1, 1, 0), ('hit', env(spread(band(rate(load('px_crash2'), 1.05 * J[i]), 110, 11000)), .02, .025), -3, 0), drum(i, 3),
                  m(i + 2, .84, 1, d), ('hit', env(spread(band(rate(load('px_crash2'), .74 * J[i]), 110, 11000)), .08, .22), 1, d), drum(3, 13, d, r=.85, hold=.1, tau=.2),
                  ('hit', env(spread(band(rate(load(f'ki_plate_heavy_{i * 2}'), .7), 180, 8000)), .08, .14), -2, d),
                  ('hit', env(width(band(rate(load('px_heavy'), .84 * J[i]), 110, 5500), 1.2), .12, .28), -4, d),
                  ('low', env(level(band(rate(load('px_boom'), .82 * J[i]), 30, 140)), .20, .48), 12, d),
                  ('low', env(level(band(rate(load('taiko_lo'), .85), 32, 140)), .12, .3), 9, d + .004),
                  ('tail', env(width(spread(band(rate(load(f'oga_clang_{1 + i}'), .7), 200, 4500), 17, .7), 1.6), .15, .4, .01), -6, d + .02),
                  ('tail', env(width(band(rate(load('px_crash'), .80 * J[i]), 180, 6500), 2.4), .50, .42, .05), -3, d + .04),
                  ('tail', env(width(band(rate(load('px_glass'), .92 * J[i]), 1500, 9500), 1.4), .30, .30, .01), -14, .16)], 3.0, 1.8, 3200, hi=18000, tau=.5)

FAMILIES = (('imp_thud', thud, 4), ('imp_slam', slam, 3), ('imp_metal', metal, 6), ('imp_body', body, 4), ('imp_crumple', crumple, 5),
            ('imp_debris', debris, 3), ('imp_wood', wood, 3), ('imp_soft', soft, 3), ('crash_ko', ko, 2))
if __name__ == '__main__':
    game = len(sys.argv) < 3
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'sfx') if game else sys.argv[2]
    os.makedirs(out, exist_ok=True)
    for fam, make, n in FAMILIES:
        for i in range(n):
            y = (make(i) * 32767).astype(np.int16)
            if not game: wavfile.write(f'{out}/{fam}_{i}.wav', SR, y); continue
            with tempfile.NamedTemporaryFile(suffix='.wav') as w:
                wavfile.write(w.name, SR, y)
                subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', w.name, '-c:a', 'libmp3lame', '-b:a', '160k', f'{out}/{fam}_{i}.mp3'], check=True)
