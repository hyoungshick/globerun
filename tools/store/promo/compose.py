"""Composes the promo from filmed frames (tools/store/film_promo.py): punchy verb captions that pop in,
info pills, an end card, then joins the segments and adds music.

usage: python3 tools/store/promo/compose.py [frames_dir] [out.mp4]
Fonts: Black Han Sans TTFs in /tmp/fonts (convert vendor/fonts woff2 with fontTools).
"""
import math, os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

FR = sys.argv[1] if len(sys.argv) > 1 else '/tmp/promo'
OUT = sys.argv[2] if len(sys.argv) > 2 else '/tmp/promo_build/promo.mp4'
WORK = '/tmp/promo_build'; os.makedirs(WORK, exist_ok=True)
KO, LAT = '/tmp/fonts/bhs_ko.ttf', '/tmp/fonts/bhs_lat.ttf'
MUSIC = os.path.join(os.path.dirname(__file__), '../../../assets/music/default.mp3')
W, H, FPS = 1920, 1080, 30
NAVY = (11, 18, 53)

# (scene, first frame, frame count, caption, kind)
SEGMENTS = [
    ('s6_ram', 105, 45, '부숴라!', 'big'),
    ('s1_globe', 0, 90, '실제 지도 위 세계 15개 도시', 'pill'),
    ('s2_intro', 0, 90, '도시마다 다른 몬스터', 'pill'),
    ('s3_chase', 30, 75, '쫓고!', 'big'),
    ('s3b_dash', 4, 60, '대시!', 'big'),
    ('s4_skill', 5, 75, '피하고!', 'big'),
    ('s6_ram', 15, 90, '들이받아!', 'big'),
    ('s7_gp', 0, 75, '레이스까지!', 'big'),
]
END_SEC = 4.0


def gradient_text(text, font, stroke, angle):
    pad = stroke * 2 + 20
    bbox = font.getbbox(text, stroke_width=stroke)
    w, h = bbox[2] - bbox[0] + pad * 2, bbox[3] - bbox[1] + pad * 2
    org = (pad - bbox[0], pad - bbox[1])
    mask = Image.new('L', (w, h), 0); ImageDraw.Draw(mask).text(org, text, font=font, fill=255)
    outline = Image.new('L', (w, h), 0); ImageDraw.Draw(outline).text(org, text, font=font, fill=255, stroke_width=stroke, stroke_fill=255)
    shadow = Image.new('L', (w, h), 0); ImageDraw.Draw(shadow).text((org[0], org[1] + stroke), text, font=font, fill=255, stroke_width=stroke, stroke_fill=255)
    grad = Image.new('RGB', (w, h)); gd = ImageDraw.Draw(grad)
    stops = [(0, (255, 251, 222)), (0.42, (255, 214, 64)), (0.75, (255, 150, 20)), (1, (232, 96, 8))]
    for y in range(h):
        t = y / max(1, h - 1)
        for (a, ca), (b, cb) in zip(stops, stops[1:]):
            if a <= t <= b:
                u = (t - a) / (b - a); c = tuple(int(ca[k] + (cb[k] - ca[k]) * u) for k in range(3)); break
        gd.line([(0, y), (w, y)], fill=c)
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    im.paste(NAVY + (255,), mask=shadow); im.paste((255, 255, 255, 255), mask=outline)
    inner = Image.new('L', (w, h), 0); ImageDraw.Draw(inner).text(org, text, font=font, fill=255, stroke_width=max(2, stroke - 9), stroke_fill=255)
    im.paste(NAVY + (255,), mask=inner); im.paste(grad, mask=mask)
    return im.rotate(angle, resample=Image.BICUBIC, expand=True)


def pill(text):
    f = ImageFont.truetype(KO, 64)
    w = int(f.getlength(text)) + 110; h = 120
    im = Image.new('RGBA', (w + 12, h + 18), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, w + 12, h + 18], radius=(h + 18) // 2, fill=NAVY + (255,))
    d.rounded_rectangle([6, 6, w + 6, h + 6], radius=h // 2, fill=(255, 255, 255, 255))
    d.rounded_rectangle([11, 11, w + 1, h + 1], radius=(h - 10) // 2, fill=(32, 50, 122, 255))
    d.text(((w + 12) // 2, (h + 12) // 2 + 2), text, font=f, fill=(255, 255, 255, 255), anchor='mm')
    return im


BIG_FONT = ImageFont.truetype(KO, 190)


def encode(path, frames_iter, n):
    tmp = path.replace('.mp4', '.tmp.mp4')
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                          '-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-r', str(FPS), tmp], stdin=subprocess.PIPE)
    for fr in frames_iter: p.stdin.write(fr.tobytes())
    p.stdin.close()
    if p.wait() == 0: os.replace(tmp, path)


def caption_params(kind, i, n):
    pop = min(1.0, i / 5.0)
    scale = (1.55 - 0.55 * (1 - (1 - pop) ** 3)) if kind == 'big' else 1.0
    if kind == 'big' and 5 <= i < 9: scale *= 1.0 + 0.04 * math.sin((i - 5) * math.pi / 2)
    alpha = min(1.0, i / 3.0) * min(1.0, (n - 1 - i) / 6.0)
    if kind == 'pill': alpha = min(1.0, max(0, i - 6) / 6.0) * min(1.0, (n - 1 - i) / 6.0)
    return scale, alpha, ((W // 2, 300) if kind == 'big' else (W // 2, 235))


def end_card():
    bg = Image.open(f'{FR}/s3b_dash/0030.jpg').convert('RGB').resize((W, H)).filter(ImageFilter.GaussianBlur(16))
    bg = Image.blend(bg, Image.new('RGB', (W, H), NAVY), 0.5)
    logo = gradient_text('GLOBE RUN', ImageFont.truetype(LAT, 230), 18, 0)
    tag = ImageFont.truetype(KO, 74); sub = ImageFont.truetype(KO, 50); hs = ImageFont.truetype(LAT, 40)
    frames = []
    n = int(END_SEC * FPS)
    for i in range(n):
        f = bg.copy(); d = ImageDraw.Draw(f)
        s = 1.35 - 0.35 * (1 - (1 - min(1, i / 8)) ** 3)
        spr = logo.resize((int(logo.width * s), int(logo.height * s)), Image.BICUBIC)
        f.paste(spr, (W // 2 - spr.width // 2, 360 - spr.height // 2), spr)
        if i >= 12:
            t = '쌓인 스트레스, 들이받아 날려버려!'
            tw = int(tag.getlength(t)) + 120; x0 = W // 2 - tw // 2; y0 = 560
            d.rounded_rectangle([x0 - 6, y0 - 6, x0 + tw + 6, y0 + 124], radius=26, fill=NAVY)
            d.rounded_rectangle([x0, y0, x0 + tw, y0 + 112], radius=22, fill=(255, 255, 255))
            d.rounded_rectangle([x0 + 5, y0 + 5, x0 + tw - 5, y0 + 107], radius=18, fill=(229, 38, 46))
            d.text((W // 2, y0 + 57), t, font=tag, anchor='mm', fill=(255, 255, 255))
        if i >= 24:
            d.text((W // 2, 770), '콘솔급 3D 추격 레이싱, 이제 폰으로', font=sub, anchor='mm', fill=(255, 255, 255), stroke_width=6, stroke_fill=NAVY)
        d.text((W // 2, 990), 'HERSOFT', font=hs, anchor='mm', fill=(203, 213, 225))
        frames.append(f)
    return frames


if __name__ == '__main__':
    files = []
    for k, (scene, start, n, text, kind) in enumerate(SEGMENTS):
        base = gradient_text(text, BIG_FONT, 22, 6) if kind == 'big' else pill(text)
        def gen(scene=scene, start=start, n=n, kind=kind, base=base):
            for i in range(n):
                f = Image.open(f'{FR}/{scene}/{start + i:04d}.jpg').convert('RGB').resize((W, H))
                scale, alpha, (cx, cy) = caption_params(kind, i, n)
                if alpha > 0:
                    spr = base if scale == 1.0 else base.resize((max(1, int(base.width * scale)), max(1, int(base.height * scale))), Image.BICUBIC)
                    if alpha < 1: spr = spr.copy(); spr.putalpha(spr.getchannel('A').point(lambda v: int(v * alpha)))
                    f.paste(spr, (cx - spr.width // 2, cy - spr.height // 2), spr)
                yield f
        path = f'{WORK}/seg{k}.mp4'; encode(path, gen(), n); files.append(path); print('seg', k, flush=True)
    path = f'{WORK}/seg_end.mp4'; encode(path, iter(end_card()), int(END_SEC * FPS)); files.append(path)
    with open(f'{WORK}/list2.txt', 'w') as fh:
        for p in files: fh.write(f"file '{p}'\n")
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', f'{WORK}/list2.txt', '-c', 'copy', f'{WORK}/video2.mp4'], check=True)
    dur = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f'{WORK}/video2.mp4']).decode())
    tmp = OUT.replace('.mp4', '.tmp.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'{WORK}/video2.mp4', '-i', MUSIC, '-map', '0:v', '-map', '1:a', '-c:v', 'copy',
                    '-af', f'atrim=0:{dur},afade=in:st=0:d=0.3,afade=out:st={dur - 1.8}:d=1.8,loudnorm=I=-15:TP=-1.5',
                    '-c:a', 'aac', '-b:a', '160k', '-shortest', tmp], check=True)
    os.replace(tmp, OUT); print('done', OUT, round(dur, 2))
