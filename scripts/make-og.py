"""Render public/og.png (1200x630) for link previews. Run: npm run og (needs Pillow)."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

NAME = sys.argv[1] if len(sys.argv) > 1 else "Shailendra Bhosale"
ROLE = "Backend Engineer · Java & Spring Boot"
LINE = "Microservices · JWT security · PostgreSQL · Kafka"

W, H = 1200, 630
BG, INK, INK2, ACC = (10, 10, 12), (242, 242, 240), (163, 163, 168), (255, 75, 31)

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
for x in range(30, W, 30):
    for y in range(30, H, 30):
        d.ellipse([x - 2, y - 2, x + 2, y + 2], fill=(38, 38, 43))
d.rectangle([0, 0, 14, H], fill=ACC)

# The logo, solid tiles: corner each tile rounds, None = square
T, GAP, LX, LY = 50, 2, 960, 56
ROUND = [["tl", None, "tr"], ["bl", "hot", "tr"], ["bl", None, "br"]]
START = {"tl": 180, "tr": 270, "br": 0, "bl": 90}
for r, row in enumerate(ROUND):
    for c, kind in enumerate(row):
        x0, y0, s = LX + c * T + GAP, LY + r * T + GAP, T - 2 * GAP
        if kind in START:
            cx = x0 + (s if kind[1] == "l" else 0)
            cy = y0 + (s if kind[0] == "t" else 0)
            d.pieslice([cx - s, cy - s, cx + s, cy + s], START[kind], START[kind] + 90, fill=INK)
        else:
            d.rectangle([x0, y0, x0 + s, y0 + s], fill=ACC if kind == "hot" else INK)
d.text((90, 150), "{ backend }", font=font(MONO, 34), fill=ACC)
d.text((90, 215), NAME, font=font(SANS_B, 84), fill=INK)
d.text((90, 335), ROLE, font=font(SANS, 40), fill=INK2)
d.text((90, 470), LINE, font=font(MONO, 28), fill=INK2)
out = Path(__file__).resolve().parent.parent / "public" / "og.png"
img.save(out, optimize=True)
print(f"wrote {out}")
