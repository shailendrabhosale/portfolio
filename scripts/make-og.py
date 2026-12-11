"""Render public/og.png (1200x630) for link previews. Run: npm run og (needs Pillow)."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

NAME = sys.argv[1] if len(sys.argv) > 1 else "Shailendra Bhosale"
ROLE = "Backend Engineer · Java & Spring Boot"
LINE = "Microservices · JWT security · PostgreSQL · Kafka"

W, H = 1200, 630
BG, INK, INK2, ACC = (14, 16, 19), (236, 238, 241), (160, 168, 180), (79, 209, 161)

def font(paths, size):
    for p in paths:
        try:
            return ImageFont.truetype(p, size)
        except OSError:
            continue
    return ImageFont.load_default(size)

SANS_B = ["DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "arialbd.ttf"]
SANS = ["DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "arial.ttf"]
MONO = ["DejaVuSansMono.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", "consola.ttf"]

img = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(img)
for x in range(0, W, 40):
    d.line([(x, 0), (x, H)], fill=(20, 23, 28))
for y in range(0, H, 40):
    d.line([(0, y), (W, y)], fill=(20, 23, 28))
d.rectangle([0, 0, 14, H], fill=ACC)
d.text((90, 150), "{ backend }", font=font(MONO, 34), fill=ACC)
d.text((90, 215), NAME, font=font(SANS_B, 84), fill=INK)
d.text((90, 335), ROLE, font=font(SANS, 40), fill=INK2)
d.text((90, 470), LINE, font=font(MONO, 28), fill=INK2)
out = Path(__file__).resolve().parent.parent / "public" / "og.png"
img.save(out, optimize=True)
print(f"wrote {out}")
