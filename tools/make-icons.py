"""
make-icons.py - draws the app icons (a white paw on a blue background).

You only need this if you want to change the icons. Run it from anywhere:

    python tools/make-icons.py

It writes these files into the icons folder (no extra software needed):
    icon-192.png, icon-512.png     rounded-square icons (browsers, desktop)
    icon-maskable-512.png          full-bleed icon Android crops into its own shape
    apple-touch-icon.png           iPhone / iPad home-screen icon (180 x 180)
    favicon-32.png                 small browser-tab icon
    icon.svg                       sharp icon for browsers that accept SVG

To change the colors, edit BLUE and PAW_COLOR below and run it again.
"""

import math
import struct
import zlib
from pathlib import Path

BLUE = (10, 71, 169)        # #0A47A9, the app's main color
PAW_COLOR = (255, 255, 255)

# The paw, drawn on a 24 x 24 grid (the same shapes as the paw inside the app).
# Each toe/pad is an ellipse: (center x, center y, radius x, radius y, rotation in degrees)
PAW = [
    (12.0, 16.2, 5.2, 4.3, 0),     # main pad
    (5.6, 10.6, 1.9, 2.5, -20),    # outer left toe
    (9.3, 6.6, 1.9, 2.6, 0),       # inner left toe
    (14.7, 6.6, 1.9, 2.6, 0),      # inner right toe
    (18.4, 10.6, 1.9, 2.5, 20),    # outer right toe
]
PAW_CENTER = (12.0, 12.25)         # middle of the paw's outline

ICONS_DIR = Path(__file__).resolve().parent.parent / "icons"


def ellipse_distance(x, y, shape):
    """Approximate distance (grid units) from a point to an ellipse's edge; negative = inside."""
    cx, cy, rx, ry, cos_a, sin_a = shape
    dx, dy = x - cx, y - cy
    lx = dx * cos_a + dy * sin_a
    ly = -dx * sin_a + dy * cos_a
    f = (lx / rx) ** 2 + (ly / ry) ** 2 - 1.0
    g = 2.0 * math.sqrt((lx / (rx * rx)) ** 2 + (ly / (ry * ry)) ** 2)
    if g < 1e-9:
        return -min(rx, ry)
    return f / g


def render(size, paw_scale, corner_radius):
    """Returns PNG scanlines. paw_scale = icon fraction per paw grid unit;
    corner_radius = fraction of the size, or None for a full square."""
    shapes = [(cx, cy, rx, ry, math.cos(math.radians(a)), math.sin(math.radians(a))) for cx, cy, rx, ry, a in PAW]
    unit = paw_scale * size  # pixels per paw grid unit
    half = size / 2.0
    rows = []
    for py in range(size):
        row = bytearray([0])  # PNG filter type 0 (none) for this row
        y = py + 0.5
        for px in range(size):
            x = px + 0.5
            # How much of this pixel is inside the (rounded) square: 0..1
            if corner_radius is None:
                background = 1.0
            else:
                r = corner_radius * size
                qx = abs(x - half) - (half - r)
                qy = abs(y - half) - (half - r)
                d = math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - r
                background = min(1.0, max(0.0, 0.5 - d))
            # How much of this pixel is inside the paw: 0..1 (smooth edges)
            gx = (x - half) / unit + PAW_CENTER[0]
            gy = (y - half) / unit + PAW_CENTER[1]
            paw = 0.0
            for shape in shapes:
                coverage = 0.5 - ellipse_distance(gx, gy, shape) * unit
                if coverage > paw:
                    paw = coverage
            paw = min(1.0, max(0.0, paw))
            color = [round(b * (1 - paw) + p * paw) for b, p in zip(BLUE, PAW_COLOR)]
            row.extend(color)
            row.append(round(255 * background))
        rows.append(bytes(row))
    return rows


def write_png(path, size, rows):
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    header = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)  # 8-bit RGBA
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(b"".join(rows), 9)) + chunk(b"IEND", b"")
    path.write_bytes(png)
    print(f"Wrote {path.name} ({size}x{size}, {len(png) // 1024 or 1} KB)")


def write_svg(path, paw_scale, corner_radius):
    size = 512
    scale = paw_scale * size
    paw = "".join(
        f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}"' + (f' transform="rotate({a} {cx} {cy})"' if a else "") + "/>"
        for cx, cy, rx, ry, a in PAW
    )
    hex_blue = "#%02X%02X%02X" % BLUE
    hex_paw = "#%02X%02X%02X" % PAW_COLOR
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}">'
        f'<rect width="{size}" height="{size}" rx="{round(corner_radius * size)}" fill="{hex_blue}"/>'
        f'<g fill="{hex_paw}" transform="translate({size / 2} {size / 2}) scale({scale:.4f}) translate({-PAW_CENTER[0]} {-PAW_CENTER[1]})">{paw}</g>'
        "</svg>\n"
    )
    path.write_text(svg, encoding="utf-8")
    print(f"Wrote {path.name}")


def main():
    ICONS_DIR.mkdir(exist_ok=True)
    # name, size, paw size, corner rounding (None = square; the phone adds its own shape)
    for name, size, paw_scale, corner in [
        ("icon-192.png", 192, 0.037, 0.22),
        ("icon-512.png", 512, 0.037, 0.22),
        ("icon-maskable-512.png", 512, 0.031, None),  # paw stays inside Android's "safe zone"
        ("apple-touch-icon.png", 180, 0.036, None),
        ("favicon-32.png", 32, 0.042, 0.22),
    ]:
        write_png(ICONS_DIR / name, size, render(size, paw_scale, corner))
    write_svg(ICONS_DIR / "icon.svg", 0.037, 0.22)


if __name__ == "__main__":
    main()
