# Makes the media fixtures (drawn here, so there is no licence question). Re-run only to change them:
#   uv run --with pillow python tests/fixtures/make.py
# clip.mp4 (the [video] of tests/wp-embeds.spec.ts) is ffmpeg's test pattern, in VP9 (Playwright's Chromium has no H.264):
#   ffmpeg -f lavfi -i testsrc2=s=640x360:d=2:r=24 -c:v libvpx-vp9 -b:v 200k -pix_fmt yuv420p -movflags +faststart -an tests/fixtures/clip.mp4
import math, os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))

def scene(w, h, sky, sea, sun, seed):
	img = Image.new('RGB', (w, h))
	d = ImageDraw.Draw(img)
	for y in range(h):  # sky to sea gradient
		t = y / h
		top, bottom = (sky, sea) if t < 0.6 else (sea, tuple(c // 2 for c in sea))
		k = (t / 0.6) if t < 0.6 else (t - 0.6) / 0.4
		d.line([(0, y), (w, y)], fill=tuple(int(a + (b - a) * k) for a, b in zip(top, bottom)))
	r = h // 7
	d.ellipse([w * 0.68 - r, h * 0.3 - r, w * 0.68 + r, h * 0.3 + r], fill=sun)
	for i in range(9):  # hills
		x = (i * 0.17 + seed * 0.05) % 1.2 * w - w * 0.1
		hh = h * (0.18 + 0.08 * math.sin(i * 1.7 + seed))
		d.polygon([(x - w * 0.25, h * 0.6), (x, h * 0.6 - hh), (x + w * 0.25, h * 0.6)], fill=(40 + i * 12, 70 + i * 8, 60 + i * 5))
	for i in range(40):  # waves
		y = h * 0.62 + i * h * 0.009
		d.line([(w * ((i * 37) % 100) / 100, y), (w * ((i * 37) % 100) / 100 + w * 0.08, y)], fill=(230, 240, 250), width=max(1, h // 400))
	return img

scene(1600, 1067, (250, 190, 120), (40, 90, 140), (255, 230, 160), 1).save(os.path.join(HERE, 'harbour.jpg'), quality=88)
scene(3000, 2000, (150, 190, 240), (30, 80, 110), (255, 250, 220), 3).save(os.path.join(HERE, 'mountain.jpg'), quality=80)
scene(1200, 800, (200, 120, 160), (60, 60, 120), (255, 200, 120), 5).save(os.path.join(HERE, 'sunset.jpg'), quality=85)  # uploaded by the tests

logo = Image.new('RGBA', (512, 512), (0, 0, 0, 0))
d = ImageDraw.Draw(logo)
d.ellipse([16, 16, 496, 496], fill=(34, 113, 177, 255))
d.ellipse([112, 112, 400, 400], fill=(255, 255, 255, 0))
d.rectangle([236, 60, 276, 452], fill=(240, 180, 40, 255))
logo.save(os.path.join(HERE, 'logo.png'))

pdf = Image.new('RGB', (1240, 1754), 'white')
d = ImageDraw.Draw(pdf)
font = ImageFont.load_default(size=64)
d.text((120, 140), 'Market day menu', fill='black', font=font)
for i, item in enumerate(['Nasi lemak', 'Roti canai', 'Teh tarik', 'Kuih lapis']):
	d.text((120, 320 + i * 110), f'{item}', fill=(60, 60, 60), font=ImageFont.load_default(size=48))
pdf.save(os.path.join(HERE, 'menu.pdf'))
