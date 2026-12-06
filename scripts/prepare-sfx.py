#!/usr/bin/env python3
"""Rebuild assets/sfx/*.mp3 from CC0/MIT Kenney source packs.

Sources (clone with git, see assets/sfx/CREDITS.md):
  IMPACT  = kenney-impact-sounds-for-godot/addons/kenney impact sounds   (CC0)
  SCIFI   = kenney-sci-fi-sounds-for-godot/addons/kenney sci-fi sounds   (CC0)
  UI      = kenney-interface-sounds/addons/kenney_interface_sounds       (CC0)
  RACING  = KenneyNL/Starter-Kit-Racing/audio                            (MIT)
  PLAT    = KenneyNL/Starter-Kit-3D-Platformer/sounds                    (MIT)
Usage: python3 scripts/prepare-sfx.py <dir containing the clones>
One-shots: mono 44.1 kHz MP3 96 kbps. Loops: crossfaded into a seamless body
with 0.1 s of wrap-around padding on both sides (SfxBank loops [0.1, 0.1 + body]).
"""
import os, subprocess, sys, tempfile
import numpy as np
import scipy.io.wavfile as wavfile

base = sys.argv[1]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'sfx')
os.makedirs(out, exist_ok=True)
IMPACT = os.path.join(base, 'kenney-impact-sounds-for-godot/addons/kenney impact sounds')
SCIFI = os.path.join(base, 'kenney-sci-fi-sounds-for-godot/addons/kenney sci-fi sounds')
UI = os.path.join(base, 'kenney-interface-sounds/addons/kenney_interface_sounds')
RACING = os.path.join(base, 'Starter-Kit-Racing/audio')
PLAT = os.path.join(base, 'Starter-Kit-3D-Platformer/sounds')

ONESHOTS = {}
for i in range(5): ONESHOTS[f'metal_heavy_{i}'] = f'{IMPACT}/impact_metal_heavy_00{i}.ogg'
for i in range(3): ONESHOTS[f'metal_med_{i}'] = f'{IMPACT}/impact_metal_medium_00{i}.ogg'
for i in range(3): ONESHOTS[f'plate_heavy_{i}'] = f'{IMPACT}/impact_plate_heavy_00{i}.ogg'
for i in range(3): ONESHOTS[f'punch_heavy_{i}'] = f'{IMPACT}/impact_punch_heavy_00{i}.ogg'
for i in range(3): ONESHOTS[f'glass_heavy_{i}'] = f'{IMPACT}/impact_glass_heavy_00{i}.ogg'
for i in range(5): ONESHOTS[f'crunch_{i}'] = f'{SCIFI}/explosion_crunch_00{i}.ogg'
for i in range(2): ONESHOTS[f'lowboom_{i}'] = f'{SCIFI}/low_frequency_explosion_00{i}.ogg'
for i in range(3): ONESHOTS[f'laser_{i}'] = f'{SCIFI}/laser_large_00{i}.ogg'
ONESHOTS['forcefield_0'] = f'{SCIFI}/force_field_000.ogg'
ONESHOTS['car_impact_0'] = f'{RACING}/impact.ogg'
ONESHOTS['break_0'] = f'{PLAT}/break.ogg'
ONESHOTS['coin_0'] = f'{PLAT}/coin.ogg'
ONESHOTS['ui_click'] = f'{UI}/click_002.wav'
ONESHOTS['ui_select'] = f'{UI}/select_002.wav'
ONESHOTS['ui_confirm'] = f'{UI}/confirmation_002.wav'
ONESHOTS['ui_back'] = f'{UI}/back_002.wav'
ONESHOTS['ui_open'] = f'{UI}/maximize_006.wav'
LOOPS = {
    'engine_loop': f'{RACING}/engine.ogg',
    'thrust_loop': f'{SCIFI}/thruster_fire_001.ogg',
    'skid_loop': f'{RACING}/skid.ogg',
}

def decode(src):
    tmp = tempfile.mktemp(suffix='.wav')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-ac', '1', '-ar', '44100', '-c:a', 'pcm_f32le', tmp], check=True)
    sr, d = wavfile.read(tmp); os.unlink(tmp)
    return sr, d.astype(np.float32)

def encode(sr, d, name, kbps):
    tmp = tempfile.mktemp(suffix='.wav')
    wavfile.write(tmp, sr, d.astype(np.float32))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-ac', '1', '-ar', '44100', '-b:a', f'{kbps}k', os.path.join(out, name + '.mp3')], check=True)
    os.unlink(tmp)

for name, src in ONESHOTS.items():
    sr, d = decode(src)
    nz = np.nonzero(np.abs(d) > 0.002)[0]
    if len(nz): d = d[max(0, nz[0] - 32):]          # trim leading silence for tight attack
    peak = np.max(np.abs(d)) or 1.0
    encode(sr, d / peak * 0.89, name, 96)           # normalise peaks to -1 dBFS

for name, src in LOOPS.items():
    sr, d = decode(src)
    xf = int(sr * 0.25); pad = int(sr * 0.1)
    body = d[:-xf].copy()
    ramp = np.linspace(0, 1, xf, dtype=np.float32)
    body[:xf] = d[:xf] * ramp + d[-xf:] * (1 - ramp)   # tail crossfades into head
    peak = np.max(np.abs(body)) or 1.0
    body = body / peak * 0.89
    seq = np.concatenate([body[-pad:], body, body[:pad]])
    encode(sr, seq, name, 96)
    print(f'{name}: body {len(body) / sr:.3f}s')
print('done', len(ONESHOTS), 'one-shots', len(LOOPS), 'loops')
