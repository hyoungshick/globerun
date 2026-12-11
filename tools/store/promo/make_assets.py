from PIL import Image, ImageDraw, ImageFont, ImageFilter
KO = '/tmp/fonts/bhs_ko.ttf'; LAT = '/tmp/fonts/bhs_lat.ttf'
def pill(text, path):
    f = ImageFont.truetype(KO, 64)
    w = int(f.getlength(text)); h = 64
    W, H = w + 110, h + 56
    im = Image.new('RGBA', (1920, 1080), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    x0, y0 = (1920 - W) // 2, 175
    d.rounded_rectangle([x0 - 6, y0 - 6, x0 + W + 6, y0 + H + 12], radius=(H + 12) // 2, fill=(11, 18, 53, 255))
    d.rounded_rectangle([x0, y0, x0 + W, y0 + H], radius=H // 2, fill=(255, 255, 255, 255))
    d.rounded_rectangle([x0 + 5, y0 + 5, x0 + W - 5, y0 + H - 5], radius=(H - 10) // 2, fill=(32, 50, 122, 255))
    d.text((1920 // 2, y0 + H // 2 + 2), text, font=f, fill=(255, 255, 255, 255), anchor='mm')
    im.save(path)
for i, t in enumerate(['실제 지도로 만든 세계 15개 도시', '도시마다 다른 몬스터', '몬스터마다 다른 기술', '들이받아서 잡아요']):
    pill(t, f'cap{i}.png')
# End card: blurred lobby, gold logo, red ribbon
bg = Image.open('/tmp/promo/s1_globe/0060.jpg').convert('RGB').filter(ImageFilter.GaussianBlur(18))
bg = Image.blend(bg, Image.new('RGB', bg.size, (11, 18, 53)), 0.45)
logo_f = ImageFont.truetype(LAT, 250)
text = 'GLOBE RUN'
mask = Image.new('L', (1920, 1080), 0); md = ImageDraw.Draw(mask)
md.text((960, 470), text, font=logo_f, anchor='mm', fill=255)
grad = Image.new('RGB', (1920, 1080))
gd = ImageDraw.Draw(grad)
top, bot = 470 - 125, 470 + 125
for y in range(1080):
    t = min(1, max(0, (y - top) / (bot - top)))
    stops = [(0, (255, 247, 214)), (0.38, (253, 224, 71)), (0.62, (245, 158, 11)), (1, (224, 138, 0))]
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        if a <= t <= b:
            u = (t - a) / (b - a); c = tuple(int(ca[k] + (cb[k] - ca[k]) * u) for k in range(3)); break
    gd.line([(0, y), (1920, y)], fill=c)
outline = Image.new('L', (1920, 1080), 0); od = ImageDraw.Draw(outline)
od.text((960, 470), text, font=logo_f, anchor='mm', fill=255, stroke_width=14, stroke_fill=255)
shadow = Image.new('L', (1920, 1080), 0); sd = ImageDraw.Draw(shadow)
sd.text((960, 486), text, font=logo_f, anchor='mm', fill=255, stroke_width=14, stroke_fill=255)
card = bg.copy()
card.paste((11, 18, 53), mask=shadow)
card.paste((11, 18, 53), mask=outline)
card.paste(grad, mask=mask)
d = ImageDraw.Draw(card)
rf = ImageFont.truetype(KO, 62); rt = '몬스터 추격 레이싱'
rw = int(rf.getlength(rt)) + 120; rx = (1920 - rw) // 2; ry = 640
d.rounded_rectangle([rx - 6, ry - 6, rx + rw + 6, ry + 110], radius=24, fill=(11, 18, 53))
d.rounded_rectangle([rx, ry, rx + rw, ry + 98], radius=20, fill=(255, 255, 255))
d.rounded_rectangle([rx + 5, ry + 5, rx + rw - 5, ry + 93], radius=16, fill=(229, 38, 46))
d.text((960, ry + 50), rt, font=rf, anchor='mm', fill=(255, 255, 255))
hf = ImageFont.truetype(LAT, 40)
d.text((960, 960), 'HERSOFT', font=hf, anchor='mm', fill=(203, 213, 225))
card.save('endcard.png')
print('ok')
