"""Remaster of the game's music: seamless loops, one tonal balance, one loudness, better fidelity.

What it does, for every looping track:
  - Loop seam. A city track is written to loop, but its last sample does not meet its first, which
    clicks once a loop. The last 12 ms are crossfaded into the first 12 ms of the track (the loop gets
    12 ms shorter), so the wrap is continuous.
  - Tonal balance. Each city track is moved part of the way toward the median long-term spectrum of all
    of them (1/3-octave bands, smoothed, at most +-2.5 dB, at most +1.5 dB above 9 kHz, never a boost
    below 40 Hz). The tracks keep their own colour; a dark one and a bright one end up closer together,
    so moving from city to city no longer sounds like a different radio.
  - Loudness. -16 LUFS integrated with a lookahead limiter at -1 dBTP, measured after the EQ.
  - Every filter runs on the loop as a ring (an FFT of the whole loop, or three copies end to end with
    the middle one kept), so nothing the processing adds breaks the seam.

The Antarctic final (lyria_combat_bgm) and the ending theme (lyria_ending_bgm) were embedded as 24 kHz
40 kbps clips: everything above about 6 kHz was gone, the decoded peaks clipped, and each clip faded out
and in again at its loop point, so the music dipped every 32 (26) seconds. They are rebuilt here:
  - the loop point is moved onto the 8-second phrase grid and the fade at the seam is replaced by the
    same moment of the previous phrase (the final keeps all 32 s; the ending loops its three full
    phrases, 24 s, and drops the two-second tail that faded out);
  - resampled to 48 kHz (SoX), declipped, the missing top octave regenerated with a harmonic exciter
    (kept 6 dB under the city tracks' top octave), their 2.5-7 kHz glare (6 dB over the others) taken
    down, and the same balance and loudness pass as the city tracks.
They are written as assets/music/antarctica-final.* and ending.* and registered in the manifest; the
small embedded copies stay as the offline fallback.

The source is always the original files at SOURCE_REV, read from git, so running this again gives the
same result instead of processing the processed files.

Usage (needs ffmpeg with libopus, libmp3lame and soxr, and numpy):
  python3 tools/music/remaster.py            rewrites assets/music/*.{mp3,ogg} and manifest.json
  python3 tools/music/remaster.py --report   prints the before/after measurements only
  --only=ending,tokyo-minato                 limits either run to some tracks
"""
import base64, json, os, re, subprocess, sys, tempfile
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MUSIC = os.path.join(ROOT, 'assets', 'music')
SOURCE_REV = '26977de'   # main before the remaster: the original Lyria files
SR = 48000
LUFS = -16.0
TP = -1.0
SEAM_MS = 12
CITY_TRACKS = ['default', 'asia_neon', 'euro_grand', 'coastal_festival', 'americas_rush', 'mideast_oasis',
               'seoul-gwanghwamun', 'busan-haeundae', 'tokyo-minato', 'shanghai-bund', 'paris-eiffel',
               'london-westminster', 'nyc-manhattan', 'rome-colosseum', 'san-francisco-gg', 'singapore-marina',
               'dubai-downtown', 'cairo-giza', 'cape-town', 'rio-copacabana', 'sydney-harbour', 'training-ground',
               'city_drive']
# Rebuilt from the embedded clips: name -> (asset key, phrase-grid loop in seconds, tail substitute or None)
EMBEDDED = {
    'antarctica-final': ('lyria_combat_bgm', 32.0, 16.0, {'ko': '남극 최종 결전 테마', 'en': 'Antarctic Final Battle'}),
    # gain: the ending was mixed louder than the race music (it plays alone); the old clip sat at -11.6
    # LUFS, so it keeps nearly that level (+3.8 dB over -16, short of the clipper's knee)
    'ending': ('lyria_ending_bgm', 24.0, None, {'ko': '엔딩 테마', 'en': 'Ending Theme', 'gain': 1.55}),
}


def git_blob(path):
    return subprocess.run(['git', '-C', ROOT, 'show', f'{SOURCE_REV}:{path}'], check=True, capture_output=True).stdout


def decode(data, rate=SR):
    """Any encoded audio bytes -> float64 (n, 2) at `rate`, resampled with SoX."""
    with tempfile.NamedTemporaryFile(suffix='.bin', delete=False) as f:
        f.write(data)
    try:
        out = subprocess.run(['ffmpeg', '-v', 'error', '-i', f.name, '-af',
                              f'aresample={rate}:resampler=soxr:precision=28', '-ac', '2', '-f', 'f32le', '-'],
                             check=True, capture_output=True).stdout
    finally:
        os.unlink(f.name)
    return np.frombuffer(out, np.float32).reshape(-1, 2).astype(np.float64)


def ffilter(x, graph):
    """Runs an ffmpeg filter graph on x."""
    out = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-af', graph,
                          '-f', 'f32le', '-'], input=x.astype(np.float32).tobytes(), check=True, capture_output=True).stdout
    return np.frombuffer(out, np.float32).reshape(-1, 2).astype(np.float64)


def ring(x, graph):
    """A filter graph applied to a loop as a ring: three copies end to end, the middle one kept, aligned
    by cross-correlation in case the filter delays its output."""
    n = len(x)
    y = ffilter(np.concatenate([x, x, x]), graph)
    K, w = 2048, SR
    ref = x[:w].mean(1)
    seg = y[n - K: n + w + K].mean(1)
    c = np.correlate(seg, ref, 'valid')            # c[j] = lag j - K
    lag = int(np.argmax(c)) - K
    return y[n + lag: 2 * n + lag].copy()


def seam(x, ms=SEAM_MS):
    """The last `ms` crossfaded into the first `ms`: the loop wraps without a step."""
    L = int(SR * ms / 1000)
    t = np.linspace(0, np.pi / 2, L, endpoint=False)[:, None]
    y = x[L:].copy()
    y[-L:] = x[-L:] * np.cos(t) + x[:L] * np.sin(t)
    return y


def phrase_loop(x, loop_s, tail_from):
    """Rebuilds a clip that fades out and in at its ends into a loop on its phrase grid.
    loop_s: the loop length; tail_from: where the same bar of the previous phrase starts (the final's last
    0.6 s are taken from there), or None when real music runs on past loop_s (the ending)."""
    P = int(round(loop_s * SR))
    y = x[:P].copy()
    head = int(0.30 * SR)
    th = np.linspace(0, 1, head)[:, None]
    if tail_from is None:
        cont = x[P:P + head]                       # what follows the loop point in the clip itself
    else:
        F = int(0.60 * SR)
        src = int(round(tail_from * SR))
        tf = np.linspace(0, 1, int(0.12 * SR))[:, None]
        sub = x[src - F: src].copy()               # the same bar one phrase earlier, at full level
        y[P - F: P - F + len(tf)] = y[P - F: P - F + len(tf)] * (1 - tf) + sub[:len(tf)] * tf
        y[P - F + len(tf): P] = sub[len(tf):]
        cont = x[src: src + head]                  # and what came after it
    # the fade-in at the start is replaced by the continuation, which hands over to the real start
    w = 0.5 - 0.5 * np.cos(np.pi * th)
    y[:head] = cont * (1 - w) + y[:head] * w
    return y


BANDS = 1000 * 2 ** (np.arange(-16, 14) / 3)   # 1/3-octave centres, 25 Hz .. 20 kHz


def spectrum(x):
    m = x.mean(1)
    X = np.abs(np.fft.rfft(m)) ** 2 / len(m)        # power per bin does not grow with the length
    f = np.fft.rfftfreq(len(m), 1 / SR)
    out = []
    for c in BANDS:
        lo, hi = c / 2 ** (1 / 6), c * 2 ** (1 / 6)
        out.append(10 * np.log10(X[(f >= lo) & (f < hi)].mean() + 1e-20))
    return np.array(out)


def correction(spec, target, limit=2.5, top=1.5):
    d = target - spec
    d = d - np.average(d, weights=np.exp(-((np.log2(BANDS / 1500)) ** 2) / 4))   # level is not EQ's job
    d = np.convolve(np.pad(d, 1, mode='edge'), [0.25, 0.5, 0.25], 'valid')    # smooth over neighbours
    d = np.clip(d, -limit, limit)
    d[BANDS > 9000] = np.minimum(d[BANDS > 9000], top)
    d[BANDS < 40] = np.minimum(d[BANDS < 40], 0)
    return d


def relative(spec, target):
    d = spec - target
    return d - np.average(d, weights=np.exp(-((np.log2(BANDS / 1500)) ** 2) / 4))


def highpass(x, f0, f1):
    """Zero-phase circular high-pass, a raised-cosine slope from f0 to f1."""
    n = len(x)
    f = np.fft.rfftfreq(n, 1 / SR)
    g = 0.5 - 0.5 * np.cos(np.pi * np.clip((f - f0) / (f1 - f0), 0, 1))
    return np.stack([np.fft.irfft(np.fft.rfft(x[:, c]) * g, n) for c in range(2)], 1)


def top_fill(y, target, below=6.0):
    """Regenerates the octave a 24 kHz clip lost: harmonics of its 3.5-7 kHz content (ffmpeg aexciter in
    listen mode), kept above 7-8 kHz only, and set `below` dB under the city tracks' median top octave
    (relative to the 0.8-2.6 kHz level), so it adds air without turning into a second, synthetic mix."""
    h = ring(y, 'aexciter=level_in=1:level_out=1:amount=1:drive=6:blend=0:freq=3500:ceil=16000:listen=1')
    H = highpass(h, 7000, 8000)
    sel, ref = (BANDS >= 9000) & (BANDS < 16500), (BANDS >= 800) & (BANDS < 2600)
    sy, sh = spectrum(y), spectrum(H)
    want = (target[sel] - target[ref].mean()) + sy[ref].mean() - below
    return y + H * 10 ** ((want.mean() - sh[sel].mean()) / 20)


def eq(x, gains_db):
    """Zero-phase EQ over the whole loop (circular): gains on 1/3-octave centres, interpolated on log f."""
    n = len(x)
    f = np.fft.rfftfreq(n, 1 / SR)
    g = np.interp(np.log2(np.maximum(f, 1)), np.log2(BANDS), gains_db)
    G = 10 ** (g / 20)
    return np.stack([np.fft.irfft(np.fft.rfft(x[:, c]) * G, n) for c in range(2)], 1)


def lufs(x):
    out = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-',
                          '-af', 'ebur128=peak=true', '-f', 'null', '-'], input=x.astype(np.float32).tobytes(),
                         capture_output=True).stderr.decode()
    summ = out[out.rfind('Summary'):]
    i = float(re.search(r'I:\s+(-?[\d.]+) LUFS', summ).group(1))
    pk = float(re.search(r'Peak:\s+(-?[\d.inf]+) dBFS', summ).group(1))
    return i, pk


def loudness(x):
    i, _ = lufs(x)
    y = x * 10 ** ((LUFS - i) / 20)
    lim = 10 ** ((TP - 0.3) / 20)
    y = ring(y, f'alimiter=limit={lim:.4f}:attack=4:release=60:level=0:latency=1:asc=1')
    i2, _ = lufs(y)
    return y * 10 ** ((LUFS - i2) / 20)


def encode(x, name):
    raw = x.astype(np.float32).tobytes()
    base = ['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-']
    subprocess.run(base + ['-c:a', 'libopus', '-b:a', '160k', '-vbr', 'on', '-compression_level', '10',
                           os.path.join(MUSIC, name + '.ogg')], input=raw, check=True)
    subprocess.run(base + ['-af', 'aresample=44100:resampler=soxr:precision=28', '-c:a', 'libmp3lame', '-b:a', '192k',
                           os.path.join(MUSIC, name + '.mp3')], input=raw, check=True)


def measure(x):
    i, pk = lufs(x)
    s = spectrum(x)
    # the step across the wrap, against the 99.9th percentile of the steps inside the track
    jump = float(np.abs(x[0] - x[-1]).max() / np.percentile(np.abs(np.diff(x, axis=0)), 99.9))
    return {'lufs': round(i, 1), 'tp': round(pk, 1), 'seam_step': round(jump, 4), 'spec': s}


def main():
    report = '--report' in sys.argv
    src = {k: decode(git_blob(f'assets/music/{k}.mp3')) for k in CITY_TRACKS}
    assets = git_blob('src/01b_gemini_audio_assets.js').decode()
    for name, (key, loop_s, tail_from, _) in EMBEDDED.items():
        m = re.search(key + r"""['"]?\s*:\s*['"]data:audio/mpeg;base64,([A-Za-z0-9+/=]+)""", assets)
        src[name] = decode(base64.b64decode(m.group(1)))
    target = np.median(np.array([spectrum(src[k]) for k in CITY_TRACKS]), 0)

    only = next((a.split('=', 1)[1].split(',') for a in sys.argv if a.startswith('--only=')), None)
    rows = []
    for name, x in src.items():
        if only and name not in only:
            continue
        before = measure(x)
        if name in EMBEDDED:
            _, loop_s, tail_from, _ = EMBEDDED[name]
            y = phrase_loop(x, loop_s, tail_from)
            y = ring(y, 'adeclip=window=55:overlap=75:arorder=8:threshold=10:hsize=1000')
            y = top_fill(y, target)
            # the balance pass: these clips were 6 dB hot from 2.5 to 7 kHz (harsh), so that range may be cut
            # by up to 6 dB; the regenerated top is not lifted further
            c = correction(spectrum(y), target, limit=3.0, top=0.0)
            sp = (BANDS >= 2000) & (BANDS < 7500)
            c[sp] = np.clip(-relative(spectrum(y), target)[sp], -6, 3)
            y = eq(y, c)
        else:
            y = seam(x)
            y = eq(y, correction(spectrum(y), target))
        y = loudness(y)
        after = measure(y)
        rows.append((name, before, after))
        if not report:
            encode(y, name)

    def bands(s):
        b = lambda lo, hi: s[(BANDS >= lo) & (BANDS < hi)].mean()
        return f'{b(30, 120):6.1f} {b(120, 500):6.1f} {b(500, 2000):6.1f} {b(2000, 5000):6.1f} {b(5000, 9000):6.1f} {b(9000, 17000):6.1f}'
    print(f"{'track':20s} {'LUFS':>5s} {'TP':>5s} {'seam':>6s} | {'low':>6s} {'lomid':>6s} {'mid':>6s} {'pres':>6s} {'air':>6s} {'top':>6s}  (band dB re median shape; seam = wrap step / p99.9 step)")
    for name, b, a in rows:
        print(f"{name:20s} {b['lufs']:5.1f} {b['tp']:5.1f} {b['seam_step']:6.3f} | {bands(relative(b['spec'], target))}")
        print(f"{'':20s} {a['lufs']:5.1f} {a['tp']:5.1f} {a['seam_step']:6.3f} | {bands(relative(a['spec'], target))}")

    if not report:
        path = os.path.join(MUSIC, 'manifest.json')
        man = json.load(open(path, encoding='utf8'))
        for name, (_, _, _, label) in EMBEDDED.items():
            man[name] = dict({'file': name + '.mp3'}, **label)
        with open(path, 'w', encoding='utf8') as f:
            json.dump(man, f, ensure_ascii=False, indent=2)
            f.write('\n')


if __name__ == '__main__':
    main()
