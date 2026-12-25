"""Level of each variant of a sound effect family, and the trim that evens them out.

The recorded effects were peak-normalised (CREDITS.md), so the variants of one sound, of which the game picks
one at random (`SfxBank.pick('crunch', 5)`), differ by up to 4 to 5 dB in loudness: the same hit came out loud
one time and soft the next. This measures every variant (EBU R128 maximum momentary loudness, the loudest
400 ms) and prints, for each family, the trim in dB that brings each variant to the family's median. The game
keeps that table in `SFX_VARIANT_TRIM_DB` (src/02b_sfx_bank.js); a test checks the two agree.

Usage (needs ffmpeg):  python3 tools/music/sfx_levels.py
"""
import json, os, re, subprocess, statistics

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SFX = os.path.join(ROOT, 'assets', 'sfx')
FAMILIES = {'imp_thud': 4, 'imp_slam': 3, 'imp_metal': 6, 'imp_body': 4, 'imp_crumple': 6, 'imp_scrape': 3, 'imp_debris': 3, 'imp_wood': 3, 'imp_soft': 3, 'crash_ko': 2, 'firework': 5, 'popper': 2, 'tree_snap': 3, 'crunch': 5, 'glass_heavy': 3, 'laser': 3, 'lowboom': 2, 'metal_heavy': 5, 'metal_med': 3,
            'plate_heavy': 3, 'punch_heavy': 3}


def max_momentary(path):
    err = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-af', 'apad=pad_dur=0.5,ebur128',
                          '-f', 'null', '-'], capture_output=True).stderr.decode()
    return max(float(m) for m in re.findall(r'M:\s*(-?[\d.]+)', err))


def trims():
    out = {}
    for fam, n in FAMILIES.items():
        lv = {f'{fam}_{i}': max_momentary(os.path.join(SFX, f'{fam}_{i}.mp3')) for i in range(n)}
        med = statistics.median(lv.values())
        for k, v in lv.items():
            out[k] = round(med - v, 1)
    return out


if __name__ == '__main__':
    print(json.dumps(trims(), indent=1))
