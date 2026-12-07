"""Builds Android launcher icons and splash images from icons/icon-512.png.

usage: python3 tools/android/make_icons.py   (run from the repo root after `npx cap add android`)
"""
import glob, os
from PIL import Image

SRC = Image.open('icons/icon-512.png').convert('RGBA')
BG = SRC.getpixel((4, 4))[:3]
RES = 'android/app/src/main/res'
DENS = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}

for d, k in DENS.items():
    s = round(48 * k)
    for name in ('ic_launcher.png', 'ic_launcher_round.png'):
        SRC.resize((s, s), Image.LANCZOS).save(f'{RES}/mipmap-{d}/{name}')
    # Adaptive foreground: 108 dp canvas, artwork inside the 66 dp safe circle.
    f = round(108 * k)
    fg = Image.new('RGBA', (f, f), (0, 0, 0, 0))
    a = round(72 * k)
    fg.alpha_composite(SRC.resize((a, a), Image.LANCZOS), ((f - a) // 2, (f - a) // 2))
    fg.save(f'{RES}/mipmap-{d}/ic_launcher_foreground.png')

hexbg = '#%02X%02X%02X' % BG
for p in glob.glob(f'{RES}/values/ic_launcher_background.xml'):
    open(p, 'w').write(f'<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">{hexbg}</color>\n</resources>\n')

# Splash: dark field with the emblem in the middle, same size as each generated splash.png.
for p in glob.glob(f'{RES}/drawable*/splash.png'):
    w, h = Image.open(p).size
    im = Image.new('RGB', (w, h), BG)
    e = round(min(w, h) * 0.34)
    im.paste(SRC.resize((e, e), Image.LANCZOS), ((w - e) // 2, (h - e) // 2), SRC.resize((e, e), Image.LANCZOS))
    im.save(p)
print('icons and splash written, background', hexbg)
