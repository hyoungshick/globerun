"""The crash sounds of the game, built in layers and mastered as finished recordings (assets/sfx/impact_*.mp3).

A crash used to be put together while playing: short, dull recordings plus about forty oscillators and noise
bursts, all squeezed through one compressor. In the first 30 ms nearly all of it lay below 90 Hz, which a phone
speaker cannot play, so on a phone the blow was only about 6 dB over the sound of driving. Here every
sound is a mix of
  crack   the first contact: a very short, bright burst that carries on any speaker,
  weight  a fast falling tone driven into saturation; its overtones (200-900 Hz) are heard where the tone is not,
  crush   sheet metal folding: a dense, uneven train of small blows through some seventy damped plate modes,
  steel   Kenney recordings of metal, plates, punches and a car crash, slowed down,
  glass   and scrap landing afterwards, spread from left to right,
  room    a short, dark reflection, so it happens in a street and not in a box,
saturated and limited together, so it is dense without being clipped again in the game.

Four variants each of big, mid and light. Usage (needs numpy, scipy, ffmpeg):  python3 tools/music/make_impacts.py
"""
import os, subprocess
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

SR = 44100
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SFX = os.path.join(ROOT, 'assets', 'sfx')


def load(name):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(SFX, name + '.mp3'), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).astype(float)
    on = np.argmax(np.abs(x) > 0.1 * np.abs(x).max())
    return x[max(0, on - 40):] / np.abs(x).max()


def rate(x, r):
    return np.interp(np.arange(0, len(x) - 1, r), np.arange(len(x)), x)


def band(x, lo, hi, order=2):
    if lo: x = sosfilt(butter(order, lo, 'high', fs=SR, output='sos'), x)
    if hi: x = sosfilt(butter(order, hi, 'low', fs=SR, output='sos'), x)
    return x


def norm(x):
    return x / (np.abs(x).max() + 1e-9)


class Mix:
    def __init__(self, sec):
        self.n = int(sec * SR); self.b = np.zeros((self.n, 2))

    def add(self, x, gain, at=0.0, pan=0.0):
        i = int(at * SR); x = x[:max(0, self.n - i)]
        a = (pan + 1) * np.pi / 4
        self.b[i:i + len(x), 0] += x * gain * np.cos(a) * 1.414; self.b[i:i + len(x), 1] += x * gain * np.sin(a) * 1.414


def modes(rng, count, lo, hi, decay, sec):
    """The ring of a sheet of metal: `count` inharmonic modes; high ones die sooner."""
    t = np.arange(int(sec * SR)) / SR; out = np.zeros_like(t)
    for f in np.exp(rng.uniform(np.log(lo), np.log(hi), count)):
        d = decay * (400 / f) ** 0.45 * rng.uniform(0.6, 1.5)
        out += np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28)) * np.exp(-t / d) * (500 / f) ** 0.25
    return norm(out)


def crush(rng, sec, density, bright):
    """Metal folding: blows that come thick at first and thin out, each a tiny burst of noise, into plate modes."""
    n = int(sec * SR); ex = np.zeros(n); t = 0.0
    while t < sec * 0.92:
        u = t / sec; k = int(t * SR); L = int(rng.uniform(0.0008, 0.0045) * SR)
        b = rng.normal(0, 1, L) * np.hanning(L) * rng.uniform(0.25, 1.0) ** 1.6 * (1 - u) ** 1.5
        ex[k:k + L] += b[:max(0, n - k)]; t += rng.exponential(1 / (density * (1 - 0.72 * u)))
    a = fftconvolve(ex, modes(rng, 75, 170, 4200, 0.050, 0.45))[:n]; c = fftconvolve(ex, modes(rng, 40, 900, 7500, 0.022, 0.2))[:n]
    return norm(norm(a) + bright * norm(c) + 0.25 * norm(band(ex, 700, 6500)))


def scrap(rng, m, start, end, count, gain):
    for q in np.sort(rng.beta(1.1, 2.4, count)):
        f = rng.uniform(420, 2100)
        x = modes(rng, 9, f, f * 4.2, rng.uniform(0.018, 0.05), 0.28)
        x[:60] += rng.normal(0, 0.7, 60) * np.linspace(1, 0, 60)
        m.add(norm(x), gain * (1 - 0.72 * q) * rng.uniform(0.4, 1), start + q * (end - start), rng.uniform(-0.85, 0.85))


def room(x, rng, sec, gain):
    n = int(sec * SR); t = np.arange(n) / SR; out = x.copy()
    for c in range(2):
        ir = band(rng.normal(0, 1, n), 160, 3600) * np.exp(-t / (sec * 0.2)); ir[:int(0.009 * SR)] = 0
        for d in (0.011, 0.019, 0.031, 0.047): ir[int((d + c * 0.0021) * SR)] += 9 * np.exp(-d * 22)
        ir /= np.sqrt((ir ** 2).sum()); out[:, c] += gain * fftconvolve(x[:, c], ir)[:len(x)]
    return out


def make(kind, v):
    rng = np.random.default_rng({'big': 100, 'mid': 200, 'light': 300}[kind] + v * 7)
    P = {'big': dict(sec=1.75, w=1.0, f0=235, f1=54, wd=0.17, crack=1.0, crush=0.50, dens=130, steel=1.0, glass=0.34, scrap=20, slow=0.62, room=0.24),
         'mid': dict(sec=1.05, w=0.8, f0=260, f1=72, wd=0.11, crack=0.9, crush=0.36, dens=130, steel=0.9, glass=0.20, scrap=9, slow=0.78, room=0.26),
         'light': dict(sec=0.5, w=0.5, f0=290, f1=105, wd=0.06, crack=0.75, crush=0.15, dens=120, steel=0.8, glass=0.0, scrap=2, slow=0.95, room=0.18)}[kind]
    m = Mix(P['sec']); t = np.arange(int(0.75 * SR)) / SR
    # weight
    f = P['f1'] + (P['f0'] - P['f1']) * np.exp(-t / 0.028); ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.tanh(3.4 * np.sin(ph) * np.exp(-t / P['wd'])) + 0.45 * np.tanh(5 * np.sin(ph * 2.02 + 0.4) * np.exp(-t / (P['wd'] * 0.55)))
    body *= np.minimum(1, t / 0.0012); m.add(norm(band(body, 38, 2600)), 0.56 * P['w'])
    if kind == 'big': m.add(norm(np.sin(2 * np.pi * np.cumsum(44 + 26 * np.exp(-t / 0.09)) / SR) * np.exp(-t / 0.2)) * np.minimum(1, t / 0.006), 0.38)
    # crack
    n = int(0.05 * SR); c = np.arange(n) / SR; noise = rng.normal(0, 1, n)
    m.add(norm(band(noise, 700, 5200)) * np.exp(-c / 0.009), 1.3 * P['crack']); m.add(norm(band(rng.normal(0, 1, n), 2600, 9500)) * np.exp(-c / 0.0035), 0.42 * P['crack'])
    # crush
    m.add(crush(rng, P['crush'], P['dens'], 0.5), 1.05, 0.004, -0.16); m.add(crush(rng, P['crush'] * 0.85, P['dens'] * 0.8, 0.65), 0.8, 0.011, 0.24)
    if kind == 'big': m.add(crush(rng, 0.30, 90, 0.4), 0.30, 0.22 + rng.uniform(0, 0.06), rng.uniform(-0.4, 0.4))    # it gives way a second time
    # steel: the recordings, slowed
    s, g = P['slow'], P['steel']
    m.add(rate(load(f'metal_heavy_{v % 5}'), s), 0.72 * g, 0, -0.1); m.add(rate(load(f'plate_heavy_{v % 3}'), s * 1.05), 0.5 * g, 0.006, 0.2)
    m.add(rate(load(f'metal_med_{v % 3}'), s * 0.92), 0.62 * g, 0.001, 0.1); m.add(rate(load(f'metal_med_{(v + 1) % 3}'), s * 0.7), 0.44 * g, 0.034, -0.3)
    m.add(rate(load(f'punch_heavy_{v % 3}'), s * 1.25), 0.36 * g, 0)
    if kind != 'light':
        m.add(band(rate(load('car_impact_0'), 0.8 + 0.07 * v), 90, None), 0.6 * g, 0.003); m.add(band(rate(load('crunch_2'), 0.82 + 0.06 * v), 140, 6000), 0.5 * g, 0.012, 0.15)
        for k in range(7): m.add(norm(band(modes(rng, 14, 2300, 8800, 0.035, 0.2), 1800, None)), P['glass'] * rng.uniform(0.3, 1) * (1 - k * 0.09), 0.016 + k * rng.uniform(0.014, 0.034), rng.uniform(-0.7, 0.7))
    scrap(rng, m, 0.16 if kind != 'light' else 0.09, P['sec'] * 0.86, P['scrap'], 0.2 if kind == 'big' else 0.16)
    x = room(m.b, rng, 0.42 if kind == 'big' else 0.28, P['room'])
    # master: the range every speaker can play comes forward (the room at the bottom is worth nothing on a
    # phone), then saturation and a gentle limiter
    x = x + 0.75 * np.stack([band(x[:, c], 380, 3600, 1) for c in range(2)], 1)
    x = np.stack([band(x[:, c], 34, 13500) for c in range(2)], 1)
    x = np.tanh(x / np.abs(x).max() * 3.0) / np.tanh(3.0)
    env = np.convolve(np.abs(x).max(1), np.hanning(530) / np.hanning(530).sum(), 'same')
    x = x / (np.maximum(1, env / 0.45) ** 0.4)[:, None]
    fade = np.minimum(1, (len(x) - np.arange(len(x))) / (0.09 * SR)); x *= fade[:, None]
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
            print(f'impact_{kind}_{v} peak {np.abs(y).max():.2f}  full 0-30 {r(0, .03, y.mean(1)):.1f} 30-100 {r(.03, .1, y.mean(1)):.1f} 100-250 {r(.1, .25, y.mean(1)):.1f}  phone 0-30 {r(0, .03, ph):.1f} 30-100 {r(.03, .1, ph):.1f} 100-250 {r(.1, .25, ph):.1f} 250-500 {r(.25, .5, ph):.1f}')
