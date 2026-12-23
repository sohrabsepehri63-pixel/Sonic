#!/usr/bin/env python3
"""Builds the parallax background layers (sky/ocean, clouds, far hills, mid hills)."""

from __future__ import annotations

import math
import os
import random
from PIL import Image, ImageDraw

from build_assets import ASSETS, OUT, rgba


def pixel_circle(px, cx, cy, r, col, size=320, height=224):
    for y in range(max(0, cy - r), min(height, cy + r + 1)):
        for x in range(max(0, cx - r), min(size, cx + r + 1)):
            if (x - cx) ** 2 + (y - cy) ** 2 <= r * r:
                px[x, y] = col


def make_sky():
    W, H = 320, 224
    img = Image.new("RGBA", (W, H), rgba("1167d8"))
    px = img.load()
    bands = [
        (0, rgba("1167d8")), (28, rgba("1b78e8")), (54, rgba("2c91f3")),
        (80, rgba("45aaf9")), (104, rgba("65c2fd")), (124, rgba("8bd8ff")),
        (140, rgba("b4ebff")), (150, rgba("d9f8ff")),
    ]
    for y in range(150):
        idx = 0
        for i, (start, _) in enumerate(bands):
            if y >= start:
                idx = i
        c0 = bands[idx][1]
        c1 = bands[min(idx + 1, len(bands) - 1)][1]
        next_start = bands[idx + 1][0] if idx + 1 < len(bands) else 150
        rows_left = next_start - y
        for x in range(W):
            if rows_left <= 6 and ((x + y) % 2 == 0) and idx + 1 < len(bands):
                px[x, y] = c1
            else:
                px[x, y] = c0

    sun_x, sun_y = 262, 34
    pixel_circle(px, sun_x, sun_y, 29, rgba("6cc7fd"))
    pixel_circle(px, sun_x, sun_y, 24, rgba("9addff"))
    pixel_circle(px, sun_x, sun_y, 20, rgba("c9f1ff"))
    pixel_circle(px, sun_x, sun_y, 17, rgba("fff0a0"))
    pixel_circle(px, sun_x, sun_y, 14, rgba("fff6bf"))
    for k in range(8):
        ang = k * math.pi / 4 + 0.2
        for r in (20, 21):
            x = int(sun_x + r * math.cos(ang))
            y = int(sun_y + r * math.sin(ang))
            if 0 <= x < W and 0 <= y < H:
                px[x, y] = rgba("fff0a0")

    sea_bands = [
        (150, rgba("63d3f4")), (152, rgba("27a7e6")), (160, rgba("1d93dd")),
        (174, rgba("1781ce")), (190, rgba("126fbe")), (208, rgba("0e60aa")),
    ]
    for y in range(150, H):
        idx = 0
        for i, (start, _) in enumerate(sea_bands):
            if y >= start:
                idx = i
        c0 = sea_bands[idx][1]
        c1 = sea_bands[min(idx + 1, len(sea_bands) - 1)][1]
        next_start = sea_bands[idx + 1][0] if idx + 1 < len(sea_bands) else H
        for x in range(W):
            wave = (y == 150 and ((x // 8) % 2 == 0))
            dither = (next_start - y <= 4) and ((x + y) % 2 == 0) and idx + 1 < len(sea_bands)
            px[x, y] = rgba("a7f0ff") if wave else (c1 if dither else c0)

    rng = random.Random(11)
    for _ in range(90):
        y = rng.randint(156, 221)
        x = rng.randint(0, W - 16)
        length = rng.randint(2, 7) if y < 190 else rng.randint(2, 5)
        col = rgba("8be8ff") if rng.random() < 0.65 else rgba("0b4f95")
        for dx in range(length):
            if x + dx < W:
                px[x + dx, y] = col
    for _ in range(26):
        x = rng.randint(0, W - 2)
        y = rng.randint(154, 176)
        px[x, y] = rgba("ffffff")
        px[x + 1, y] = rgba("ffffff")
    img.save(os.path.join(ASSETS, "bg_sky.png"))
    return img


def cloud_sprite(w, h, blobs):
    mask = Image.new("L", (w, h), 0)
    md = ImageDraw.Draw(mask)
    for box in blobs:
        md.ellipse(box, fill=255)
    md.rectangle([blobs[0][0] + 4, h - 7, blobs[-1][2] - 2, h - 3], fill=255)
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    shifted = Image.new("L", (w, h), 0)
    shifted.paste(mask, (0, 2))
    img.paste(rgba("b8e3ff"), (0, 0), shifted)
    img.paste(rgba("ffffff"), (0, 0), mask)
    d = ImageDraw.Draw(img)
    d.line([(blobs[0][0] + 8, h - 5), (blobs[-1][2] - 3, h - 5)], fill=rgba("d4f1ff"), width=2)
    return img


def make_clouds():
    sheet = Image.new("RGBA", (128, 24), (0, 0, 0, 0))
    c0 = cloud_sprite(64, 24, [(4, 9, 28, 25), (14, 3, 44, 25), (30, 7, 54, 25), (42, 11, 60, 25)])
    c1 = cloud_sprite(64, 24, [(8, 10, 28, 23), (17, 4, 39, 23), (29, 8, 50, 23), (36, 12, 54, 23)])
    sheet.alpha_composite(c0, (0, 0))
    sheet.alpha_composite(c1, (64, 0))
    sheet.save(os.path.join(ASSETS, "bg_clouds.png"))
    return sheet


def make_far():
    W, H = 640, 96
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    px = img.load()
    base = rgba("58c9ba")
    shade = rgba("4ebdb1")
    hi1 = rgba("a5efda")
    hi2 = rgba("7adcca")

    def ridge(x):
        return H - (46 + 14 * math.sin(2 * math.pi * x / W + 0.2)
                    + 8 * math.sin(4 * math.pi * x / W + 1.1)
                    + 4 * math.sin(8 * math.pi * x / W + 0.6))

    for x in range(W):
        top = int(round(ridge(x)))
        for y in range(max(0, top), H):
            dist = y - top
            if dist < 2:
                col = hi1
            elif dist == 2:
                col = hi2
            elif ((x // 8) + (y // 8)) % 2 == 0 and dist > 8:
                col = shade
            else:
                col = base
            px[x, y] = col
    d = ImageDraw.Draw(img)
    for bx in (88, 236, 414, 566):
        top = int(round(ridge(bx)))
        d.ellipse([bx - 11, top - 8, bx + 11, top + 5], fill=rgba("3fae9f"), outline=rgba("2b8f84"))
        d.ellipse([bx - 6, top - 11, bx + 6, top + 2], fill=rgba("4dbfae"))
        d.point((bx - 4, top - 7), fill=hi1)
    img.save(os.path.join(ASSETS, "bg_far.png"))
    return img


def draw_palm(d, base_x, base_y, height, bend, scale=1.0):
    steps = height
    prev = None
    for i in range(steps + 1):
        t = i / steps
        x = base_x + bend * (t ** 1.6)
        y = base_y - height * t
        w = 4 if t > 0.65 else (5 if t > 0.25 else 6)
        x0, y0 = int(round(x)), int(round(y))
        if prev is not None:
            d.line([prev, (x0, y0)], fill=OUT, width=w + 2)
            d.line([prev, (x0, y0)], fill=rgba("9a5d31"), width=w)
            d.line([(prev[0] - 1, prev[1]), (x0 - 1, y0)], fill=rgba("c98b4c"), width=max(1, w - 3))
        if i % 4 == 1:
            d.line([(x0 - w // 2, y0), (x0 + w // 2, y0)], fill=rgba("6f3f22"), width=1)
        prev = (x0, y0)
    cx, cy = prev
    leaves = [
        (-1.0, -0.25, 26, 7), (-0.85, -0.75, 24, 7), (-0.3, -1.0, 22, 6),
        (0.35, -1.0, 22, 6), (0.9, -0.7, 25, 7), (1.05, -0.15, 27, 7), (-0.4, 0.35, 20, 5),
    ]
    for li, (dx, dy, length, width) in enumerate(leaves):
        length = length * scale
        ex = cx + dx * length
        ey = cy + dy * length + 6 * scale * (abs(dx) ** 1.5)
        mx = cx + dx * length * 0.55
        my = cy + dy * length * 0.55 - 6
        normal = (-dy, dx)
        pts = [
            (cx, cy), (mx + normal[0] * width * 0.5, my + normal[1] * width * 0.5),
            (ex, ey), (mx - normal[0] * width * 0.5, my - normal[1] * width * 0.5),
        ]
        base_col = rgba("16884a") if li % 2 else rgba("1fa457")
        d.polygon(pts, fill=base_col, outline=rgba("0a5a36"))
        d.line([(cx, cy), (ex, ey)], fill=rgba("63d96c") if li % 2 == 0 else rgba("49c362"), width=1)
        d.line([(mx, my - 1), (ex - dx * 4, ey - 2)], fill=rgba("8bee7c"), width=1)
    for ox, oy in ((-4, 2), (3, 3), (0, 5)):
        d.ellipse([cx + ox - 2, cy + oy - 2, cx + ox + 2, cy + oy + 2], fill=rgba("7a4426"), outline=OUT)
        d.point((cx + ox - 1, cy + oy - 1), fill=rgba("c48a54"))


def make_mid():
    W, H = 640, 224
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    px = img.load()

    def top_back(x):
        return H - (70 + 16 * math.sin(2 * math.pi * x / W + 0.8)
                    + 9 * math.sin(4 * math.pi * x / W + 2.0)
                    + 5 * math.sin(6 * math.pi * x / W + 0.3))

    def top_front(x):
        return H - (38 + 12 * math.sin(2 * math.pi * x / W + 2.6)
                    + 7 * math.sin(4 * math.pi * x / W + 0.4)
                    + 4 * math.sin(8 * math.pi * x / W + 1.3))

    for x in range(W):
        top = int(round(top_back(x)))
        for y in range(max(0, top), H):
            dist = y - top
            if dist < 3:
                col = rgba("8cef69") if dist == 0 else (rgba("4fd05f") if dist == 1 else rgba("2fb956"))
            elif dist < 6:
                col = rgba("1b9a4e")
            else:
                col = rgba("35bf65") if ((x // 16) + (y // 16)) % 2 == 0 else rgba("2aad5b")
            px[x, y] = col
        if x % 9 == 0:
            px[x, top + 6] = rgba("1b9a4e")
            px[x, top + 7] = rgba("1b9a4e")

    d = ImageDraw.Draw(img)
    for i, (px0, height, bend) in enumerate([(84, 66, 8), (246, 78, -9), (404, 62, 7), (558, 72, -8)]):
        base_y = int(round(top_back(px0))) + 14
        draw_palm(d, px0, base_y, height, bend, scale=0.96 + (i % 2) * 0.08)

    for x in range(W):
        top = int(round(top_front(x)))
        for y in range(max(0, top), H):
            dist = y - top
            if dist < 2:
                col = rgba("9af46a") if dist == 0 else rgba("55d862")
            elif dist < 4:
                col = rgba("22a356")
            else:
                col = rgba("1e9552") if ((x // 16) + (y // 16)) % 2 == 0 else rgba("17844a")
            px[x, y] = col
        if x % 11 == 2:
            px[x, max(0, top - 2)] = rgba("9af46a")
            px[x, max(0, top - 1)] = rgba("55d862")
    img.save(os.path.join(ASSETS, "bg_mid.png"))
    return img


if __name__ == "__main__":
    make_sky()
    make_clouds()
    make_far()
    make_mid()
    print("backgrounds written")
