#!/usr/bin/env python3
"""Render the in-game tactical map from the game's OWN world data.

Why this exists (Nov 28, 2026): the old map backdrop was an AI-generated
poster. Its geography is artistic, not plotted, so the player marker could
never line up with the real streets — it sat a few percent off everywhere,
worse in some districts. This map is drawn from the same polygons, roads
and station coordinates the simulation runs on, over MAP_RECT below, and
App.tsx maps world coordinates into that same rectangle — so markers sit
exactly where things are, and north is truly up.

Regenerate:
  ./node_modules/.bin/tsx scripts/dump-map-geometry.mts   # writes /tmp/map-geometry.json
  python3 scripts/render-tactical-map.py                  # writes public/assets/tactical-map.png
If MAP_RECT changes here, change it in src/App.tsx too — they must match.
"""
import json
import math
from PIL import Image, ImageDraw, ImageFont, ImageFilter

MAP_RECT = {"minX": -850, "maxX": 2605, "minZ": -770, "maxZ": 849}
W, H = 2764, 1295  # 0.8 px per world meter over MAP_RECT

with open("/tmp/map-geometry.json") as f:
    data = json.load(f)


def px(x):
    return (x - MAP_RECT["minX"]) / (MAP_RECT["maxX"] - MAP_RECT["minX"]) * W


def py(z):
    return (z - MAP_RECT["minZ"]) / (MAP_RECT["maxZ"] - MAP_RECT["minZ"]) * H


def pt(v):
    return (px(v["x"]), py(v["z"]))


# --- water: deep navy gradient + faint survey grid -------------------------
img = Image.new("RGB", (W, H), (5, 16, 28))
top = (7, 22, 38)
bot = (4, 12, 22)
grad = Image.linear_gradient("L").resize((W, H))
img = Image.composite(Image.new("RGB", (W, H), top), Image.new("RGB", (W, H), bot), grad)
d = ImageDraw.Draw(img, "RGBA")
step = 200  # meters
gx = math.floor(MAP_RECT["minX"] / step) * step
while gx <= MAP_RECT["maxX"]:
    d.line([(px(gx), 0), (px(gx), H)], fill=(120, 180, 220, 14), width=1)
    gx += step
gz = math.floor(MAP_RECT["minZ"] / step) * step
while gz <= MAP_RECT["maxZ"]:
    d.line([(0, py(gz)), (W, py(gz))], fill=(120, 180, 220, 14), width=1)
    gz += step

# --- land -------------------------------------------------------------------
LAND = (23, 36, 50)
COAST = (84, 140, 175)
for poly in data["polys"].values():
    pts = [pt(v) for v in poly]
    d.polygon(pts, fill=LAND)
# coast glow: stroke the polygons a few times on a blurred layer
glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
gd = ImageDraw.Draw(glow)
for poly in data["polys"].values():
    pts = [pt(v) for v in poly]
    gd.line(pts + [pts[0]], fill=(90, 170, 220, 120), width=7)
img = Image.alpha_composite(img.convert("RGBA"), glow.filter(ImageFilter.GaussianBlur(6)))
d = ImageDraw.Draw(img, "RGBA")
for poly in data["polys"].values():
    pts = [pt(v) for v in poly]
    d.line(pts + [pts[0]], fill=COAST + (255,), width=3)
lh = data["lighthouse"]
d.ellipse(
    [px(lh["c"]["x"] - lh["r"]), py(lh["c"]["z"] - lh["r"]), px(lh["c"]["x"] + lh["r"]), py(lh["c"]["z"] + lh["r"])],
    fill=LAND, outline=COAST + (255,), width=3,
)

# --- roads ------------------------------------------------------------------
ROAD_COLORS = {
    "avenue": (148, 190, 224, 255),
    "street": (104, 138, 168, 255),
    "coastal": (104, 138, 168, 255),
    "bridge": (190, 220, 245, 255),
    "ramp": (104, 138, 168, 255),
    "roundabout": (148, 190, 224, 255),
}
for road in data["roads"]:
    pts = [pt(v) for v in road["points"]]
    wpx = max(2, int(road["width"] * 0.8))
    col = ROAD_COLORS.get(road["kind"], ROAD_COLORS["street"])
    d.line(pts, fill=(10, 18, 28, 255), width=wpx + 3, joint="curve")  # asphalt casing
    d.line(pts, fill=col, width=wpx, joint="curve")
    for v in road["points"]:
        x, y = pt(v)
        d.ellipse([x - wpx / 2, y - wpx / 2, x + wpx / 2, y + wpx / 2], fill=col)

# --- metro loop ---------------------------------------------------------------
metro = [pt(v) for v in data["metro"]]
d.line(metro + [metro[0]], fill=(229, 72, 77, 235), width=4, joint="curve")

# --- labels -------------------------------------------------------------------
def load_font(size, bold=False):
    names = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ]
    for n in names:
        try:
            return ImageFont.truetype(n, size)
        except Exception:
            continue
    return ImageFont.load_default()


def centroid(poly):
    return (sum(v["x"] for v in poly) / len(poly), sum(v["z"] for v in poly) / len(poly))


region_font = load_font(44, bold=True)
for name, key in [("К А Л У Г А", "island"), ("Э Л И З И Я", "island4"), ("З О Н А - 9", "island3"), ("С Е К Т О Р  4", "sector4"), ("М А Т Е Р И К", "mainland")]:
    cx, cz = centroid(data["polys"][key])
    d.text((px(cx), py(cz)), name, font=region_font, fill=(190, 220, 245, 90), anchor="mm")

# stations: cyan dots + codes
station_font = load_font(21, bold=True)
for s in data["stations"]:
    x, y = px(s["x"]), py(s["z"])
    d.ellipse([x - 10, y - 10, x + 10, y + 10], fill=(10, 20, 32, 255), outline=(240, 250, 255, 255), width=3)
    d.ellipse([x - 6, y - 6, x + 6, y + 6], fill=(34, 211, 238, 255))
    label = s["code"]
    d.text((x + 15, y - 1), label, font=station_font, fill=(0, 0, 0, 200), anchor="lm")
    d.text((x + 14, y - 2), label, font=station_font, fill=(165, 243, 252, 255), anchor="lm")

# north arrow, top-right
nx, ny = W - 70, 66
arrow_font = load_font(30, bold=True)
d.polygon([(nx, ny - 30), (nx - 13, ny + 12), (nx + 13, ny + 12)], fill=(190, 220, 245, 230))
d.text((nx, ny + 34), "N", font=arrow_font, fill=(190, 220, 245, 230), anchor="mm")

img.convert("RGB").save("public/assets/tactical-map.png")
print(f"wrote public/assets/tactical-map.png ({W}x{H}) over MAP_RECT {MAP_RECT}")
