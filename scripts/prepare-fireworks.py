#!/usr/bin/env python3
"""Fireworks, party poppers and a breaking tree trunk, from recordings (nothing here is synthesized).

  python3 scripts/prepare-fireworks.py SRC [OUT]      SRC: the folder of source WAVs (44.1 kHz), as for prepare-crash.py

  firework_0..4   single shells cut from a recording of a firework show (freesound 132273, CC0): the bang with its
                  own boom; where the next shell of the show cut in, the show's last, free tail carries on under it
  fwcrackle_0     the crackle of a shell's stars (SFX Kit by Wyzowl, CC0)
  popper_0..1     a party popper and its paper (SFX Kit by Wyzowl, CC0)
  tree_snap_0..2  a trunk breaking: twigs snapping and an axe in wood (OpenGameArt, CC0), an octave down
"""
import sys, os, subprocess, tempfile, importlib.util, numpy as np
from scipy.io import wavfile
spec = importlib.util.spec_from_file_location('crash', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'prepare-crash.py'))
C = importlib.util.module_from_spec(spec); spec.loader.exec_module(C)
SR, load, rate, band, env, limit, width, build, drum, J = C.SR, C.load, C.rate, C.band, C.env, C.limit, C.width, C.build, C.drum, C.J
RAW = {}
def raw(n, start, sec):   # a stretch of a long recording from its own time, as it was recorded
    if n not in RAW:
        sr, a = wavfile.read(f'{C.SRC}/{n}.wav'); a = a.astype(np.float64); assert sr == SR, n
        RAW[n] = (a if a.ndim == 2 else np.stack([a, a], 1)) / np.abs(a).max()
    return RAW[n][int(start * SR):int((start + sec) * SR)]

def finish(y, peak=.89, fade=.25):
    y = band(y, 28, None, 2); y = limit(y / np.abs(y).max() * 1.02, peak)
    f = int(fade * SR); y[-f:] *= (np.linspace(1, 0, f) ** 2)[:, None]
    return y

SHELLS = [(3.22, .74), (3.96, .80), (5.06, .92), (5.98, .80), (7.08, 1.49)]   # where a shell bursts in the show, and how long until the next
def firework(i):
    t, gap = SHELLS[i]
    a = raw('fw_show', t - .012, 2.2).copy(); n = len(a)
    # its own sound up to the next shell, dying away just before it
    k = np.ones(n); j = int((gap - .16) * SR); k[j:] = np.exp(-np.arange(n - j) / (.07 * SR)); a *= k[:, None]
    if i < 4:
        # the open tail of the show's last shell, from as far into it as this one got
        tail = raw('fw_show', 7.08 + gap - .16, 1.4).copy(); m = min(len(tail), n - j)
        tail[:int(.12 * SR)] *= np.linspace(0, 1, int(.12 * SR))[:, None]
        own = np.sqrt(np.mean(raw('fw_show', t + gap - .3, .12) ** 2)) + 1e-9; ref = np.sqrt(np.mean(raw('fw_show', 7.08 + gap - .3, .12) ** 2)) + 1e-9
        a[j:j + m] += tail[:m] * min(2.0, own / ref)
    return finish(a[:int(1.9 * SR)], .89, .5)
def fwcrackle(i): return finish(raw('fw_kit_fireworks', .93, 2.4), .8, .5)
def popper(i):
    a = rate(load('fw_kit_popper'), [1.0, .88][i]); n = int(1.3 * SR); y = np.zeros((n, 2)); y[:min(n, len(a))] += a[:n]
    c = rate(load('fw_kit_confetti'), [1.0, .9][i])[:n - int(.08 * SR)] * .55; y[int(.08 * SR):int(.08 * SR) + len(c)] += c
    return finish(y, .8, .4)
def tree_snap(i):   # the crack of the trunk, the wood tearing after it, and the weight behind it
    tw = ['oga_twig_snap_2', 'oga_twig_snap_1', 'oga_twig_snap_2'][i]
    return build([drum(1 + i, 1, r=1.15),
                  ('hit', env(band(rate(load(tw), [.5, .56, .44][i]), 140, 7000), .16, .14), 3, 0),
                  ('hit', env(band(rate(load(f'oga_chop_{[1, 3, 5][i]}'), .62 * J[i]), 90, 3200), .05, .08), 0, .012),
                  ('tail', env(width(band(rate(load(['oga_twig_snap_1', 'oga_twig_snap_2', 'oga_twig_snap_1'][i]), [.4, .36, .46][i]), 200, 5000), 1.3), .2, .2, .01), -5, .16)],
                 1.1, 1.4, 1800, hi=9000, pch=.3, tau=.25, fade=.3)

FAMILIES = (('firework', firework, 5), ('fwcrackle', fwcrackle, 1), ('popper', popper, 2), ('tree_snap', tree_snap, 3))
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
