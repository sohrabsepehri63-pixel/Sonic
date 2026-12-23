#!/usr/bin/env python3
"""Builds every pixel-art asset used by Emerald Run.

The game ships the generated PNGs, so this script only needs to be run when
the art is changed:  python3 tools/build_assets.py
All artwork here is original and drawn procedurally at native 16-bit sizes.
"""

from __future__ import annotations

import math
import os
import random
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets")
os.makedirs(ASSETS, exist_ok=True)

RIGHT = Image.Resampling.NEAREST


def rgba(hex_color: str, alpha: int = 255):
    hex_color = hex_color.lstrip("#")
    return (int(hex_color[0:2], 16), int(hex_color[2:4], 16), int(hex_color[4:6], 16), alpha)


# ----------------------------------------------------------------------------
# Palette
# ----------------------------------------------------------------------------
OUT = rgba("0a1830")
BLUE = rgba("1f6dff")
BLUE_D = rgba("1245c4")
BLUE_HI = rgba("72bcff")
SKIN = rgba("f5c38d")
SKIN_D = rgba("d68b55")
WHITE = rgba("ffffff")
WHITE_S = rgba("b9cdeb")
RED = rgba("ee3044")
RED_D = rgba("a8142e")
RED_HI = rgba("ff7a78")
GOLD = rgba("ffd23f")
GOLD_HI = rgba("fff59a")
GOLD_D = rgba("d88a12")
GOLD_OUT = rgba("6b3900")
GREEN_HI = rgba("a7f45a")
GREEN = rgba("3ad64a")
GREEN_D = rgba("189a45")
GREEN_DD = rgba("0c6d3a")


def d_ellipse(d, box, fill, outline=OUT, width=1):
    d.ellipse(box, fill=fill, outline=outline, width=width)


def thick_line(d, p0, p1, fill, width, outline=OUT):
    d.line([p0, p1], fill=outline, width=width + 2)
    d.line([p0, p1], fill=fill, width=width)


# ----------------------------------------------------------------------------
# Tiles  (16x16, sheet is 128x32: 8 columns x 2 rows)
# ----------------------------------------------------------------------------
def make_dirt(base_y=0, muted=False):
    """Generic 16x16 checker dirt tile. `base_y` shifts the checker phase."""
    img = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    px = img.load()
    light_a, light_b = (rgba("d89455"), rgba("c4743c")) if not muted else (rgba("a75d30"), rgba("8a4826"))
    dark_a, dark_b = (rgba("bd6b36"), rgba("a4572a")) if not muted else (rgba("7c3f22"), rgba("67311c"))
    for y in range(16):
        for x in range(16):
            c = ((x // 8) + ((y + base_y) // 8)) % 2
            if ((x // 8) + ((y + base_y) // 8)) % 2 == 0:
                px[x, y] = light_a if (x // 8) % 2 == 0 else light_b
            else:
                px[x, y] = dark_a if (x // 8) % 2 == 1 else dark_b
    # small speckles for texture
    for (x, y) in [(3, 5), (11, 2), (6, 12), (13, 9)]:
        px[x, y] = rgba("8f4a27") if not muted else rgba("552818")
    for (x, y) in [(9, 6), (2, 10), (14, 13)]:
        px[x, y] = rgba("efb16d") if not muted else rgba("b96a3a")
    return img


def add_grass_lip(img, top=1, seed=0):
    px = img.load()
    # solid green lip with a jagged lower edge
    rng = random.Random(seed)
    for x in range(16):
        depth = 5 + (1 if (x + seed) % 5 in (0, 1) else 0)
        if x in (3, 4) or x in (11, 12):
            depth = 7
        for y in range(top, depth):
            if y == top:
                px[x, y] = GREEN_HI if x % 4 != 1 else rgba("d6ff8e")
            elif y == top + 1:
                px[x, y] = GREEN_HI if x % 3 == 0 else GREEN
            elif y == depth - 1:
                px[x, y] = GREEN_D
            else:
                px[x, y] = GREEN
        # shadow under the lip
        if depth < 16:
            px[x, depth] = rgba("743a20")
        # highlight blades sticking up
        if x % 5 == 0:
            px[x, 0] = GREEN_HI
        if x % 5 == 1 and top > 0:
            px[x, 0] = GREEN


def make_grass():
    img = make_dirt(base_y=6)
    add_grass_lip(img, top=1, seed=2)
    return img


def make_platform_top():
    img = make_dirt(base_y=6)
    add_grass_lip(img, top=0, seed=5)
    px = img.load()
    for x in range(16):
        px[x, 15] = rgba("7d3c21")
    return img


def make_platform_under():
    img = make_dirt(base_y=6, muted=True)
    px = img.load()
    for x in range(16):
        px[x, 13] = rgba("4b2a20")
        px[x, 14] = rgba("9aa9b8") if x % 4 < 2 else rgba("67798d")
        px[x, 15] = rgba("35465c")
        if x % 4 == 2:
            px[x, 14] = rgba("c8d6e2")
    return img


def make_spikes():
    img = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # three steel spikes in a row
    for i, bx in enumerate((0, 5, 10)):
        tip = (bx + 3, 3)
        poly = [(bx + 1, 14), tip, (bx + 6, 14)]
        d.polygon(poly, fill=rgba("c5d3df"), outline=OUT)
        d.line([(bx + 3, 5), (bx + 2, 13)], fill=WHITE, width=1)
        d.line([(bx + 4, 7), (bx + 5, 13)], fill=rgba("778a9e"), width=1)
    # base bar
    d.rectangle([0, 13, 15, 15], fill=rgba("4c5f75"), outline=OUT)
    for x in (2, 7, 12):
        d.point((x, 14), fill=rgba("a9bbcc"))
    return img


def build_tiles():
    sheet = Image.new("RGBA", (16 * 8, 16), (0, 0, 0, 0))
    tiles = [make_grass(), make_dirt(), make_dirt(muted=True), make_platform_top(), make_platform_under(), make_spikes()]
    for i, tile in enumerate(tiles):
        sheet.paste(tile, (i * 16, 0))
    sheet.save(os.path.join(ASSETS, "tiles.png"))
    return sheet


# ----------------------------------------------------------------------------
# Player sprite sheet (22 frames; 8 columns x 3 rows of 32x32 cells)
#   0-1 idle, 2-9 run, 10-13 ball, 14-17 spin dash, 18 skid, 19 hurt, 20-21 victory
# ----------------------------------------------------------------------------
S = 32


def draw_shoe(d, cx, cy, bright=True, stretch=0, tilt=0):
    """Chunky red shoe pointing right."""
    c_main = RED if bright else RED_D
    c_hi = RED_HI if bright else rgba("d14352")
    c_sole = WHITE if bright else WHITE_S
    # upper
    upper = [(cx - 5, cy - 3), (cx + 1 + stretch, cy - 4), (cx + 5 + stretch, cy - 2),
             (cx + 6 + stretch, cy + 1), (cx - 4, cy + 2)]
    d.polygon(upper, fill=c_main, outline=OUT)
    d.polygon([(cx - 3, cy - 2), (cx + 1 + stretch, cy - 3), (cx + 3 + stretch, cy - 1), (cx - 2, cy)], fill=c_hi)
    # white strap
    d.line([(cx, cy - 3), (cx - 1, cy + 1)], fill=WHITE, width=2)
    d.line([(cx + 1, cy - 3), (cx, cy + 1)], fill=WHITE_S, width=1)
    # sole
    d.rectangle([cx - 5, cy + 2, cx + 5 + stretch, cy + 3], fill=c_sole, outline=OUT)
    d.line([(cx - 4, cy + 3), (cx + 4 + stretch, cy + 3)], fill=rgba("9aa8bd"), width=1)
    # cuff
    d.rectangle([cx - 2, cy - 5, cx + 2, cy - 3], fill=WHITE, outline=OUT)


def draw_glove(d, cx, cy, r=3, outline=True):
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=WHITE, outline=OUT if outline else WHITE)
    d.point((cx - 1, cy - 1), fill=WHITE)
    # cuff
    d.line([(cx - r, cy + 1), (cx + r - 1, cy + 1)], fill=WHITE_S, width=1)


def draw_sonic(d, *, bob=0, head_dx=0, body_dx=0, arm="idle", eye="open", feet=None,
               back_foot=None, raised=False, lean=0):
    """Side-view blue hedgehog hero, facing right, drawn inside a 32x32 cell."""
    hx = 18 + head_dx
    hy = 10 + bob
    bx = 14 + body_dx
    by = 19 + bob

    # --- back quills (behind head) ---
    quills = [
        [(hx - 6, hy - 5), (hx - 16 + head_dx, hy - 8), (hx - 10, hy + 0)],
        [(hx - 8, hy + 0), (hx - 18 + head_dx, hy + 1), (hx - 9, hy + 5)],
        [(hx - 7, hy + 4), (hx - 14 + head_dx, hy + 9), (hx - 5, hy + 8)],
    ]
    for qi, poly in enumerate(quills):
        d.polygon(poly, fill=BLUE_D if qi == 2 else BLUE, outline=OUT)
        if qi < 2:
            d.line([poly[0], ((poly[0][0] + poly[1][0]) // 2, (poly[0][1] + poly[1][1]) // 2)], fill=BLUE_HI, width=1)

    # --- back arm ---
    if arm == "run":
        thick_line(d, (bx - 2, by - 1), (bx - 7, by + 4), SKIN_D, 3)
        draw_glove(d, bx - 8, by + 5, 3)
    elif arm == "hurt":
        thick_line(d, (bx - 2, by - 2), (bx - 8, by - 6), SKIN_D, 3)
        draw_glove(d, bx - 9, by - 7, 3)

    # --- back foot + leg ---
    if feet is None:
        fx, fy = 24, 29
        bx_foot, by_foot = 9, 29
        stretch = 1
        back_bright = False
    else:
        (fx, fy), (bx_foot, by_foot) = feet
        stretch = 0 if abs(fx - 17) < 6 else 1
        back_bright = False
    thick_line(d, (bx - 1, by + 5), (bx_foot + 1, by_foot - 3), SKIN_D, 3)
    draw_shoe(d, bx_foot, by_foot, bright=back_bright)

    # --- body ---
    d_ellipse(d, [bx - 6, by - 6, bx + 5, by + 7], BLUE)
    # highlight on the back/top of the torso
    d.arc([bx - 6, by - 6, bx + 5, by + 7], 185, 260, fill=BLUE_HI, width=1)
    d_ellipse(d, [bx - 2, by - 4, bx + 6, by + 6], SKIN)
    d.line([(bx + 5, by - 1), (bx + 5, by + 4)], fill=SKIN_D, width=1)
    # belly fur tuft
    d.point((bx + 1, by + 5), fill=SKIN_D)

    # --- ear ---
    d.polygon([(hx - 3, hy - 6), (hx, hy - 10), (hx + 3, hy - 5)], fill=BLUE, outline=OUT)
    d.polygon([(hx - 1, hy - 6), (hx, hy - 8), (hx + 1, hy - 6)], fill=SKIN)

    # --- head ---
    d_ellipse(d, [hx - 8, hy - 8, hx + 8, hy + 8], BLUE)
    d.arc([hx - 7, hy - 7, hx + 7, hy + 7], 190, 250, fill=BLUE_HI, width=1)

    # muzzle
    d_ellipse(d, [hx + 3, hy + 0, hx + 12, hy + 7], SKIN)
    # nose
    d_ellipse(d, [hx + 10, hy + 0, hx + 13, hy + 2], OUT, outline=OUT)
    # mouth
    if eye == "happy" or raised:
        d.arc([hx + 4, hy + 2, hx + 10, hy + 7], 20, 110, fill=OUT, width=1)
    else:
        d.line([(hx + 6, hy + 5), (hx + 9, hy + 5)], fill=OUT, width=1)

    # eye(s) - classic connected white area
    if eye == "open":
        d_ellipse(d, [hx, hy - 5, hx + 8, hy + 2], WHITE, outline=OUT)
        d.line([(hx + 4, hy - 4), (hx + 4, hy + 1)], fill=WHITE_S, width=1)
        # pupils looking right
        d.rectangle([hx + 2, hy - 2, hx + 3, hy + 1], fill=OUT)
        d.rectangle([hx + 6, hy - 2, hx + 7, hy + 1], fill=OUT)
        d.point((hx + 2, hy - 2), fill=WHITE)
        d.point((hx + 6, hy - 2), fill=WHITE)
        # confident brow
        d.polygon([(hx - 1, hy - 6), (hx + 8, hy - 5), (hx + 8, hy - 3), (hx - 1, hy - 4)], fill=BLUE, outline=OUT)
    elif eye == "squint":
        d_ellipse(d, [hx, hy - 5, hx + 8, hy + 1], WHITE, outline=OUT)
        d.line([(hx + 1, hy - 2), (hx + 4, hy)], fill=OUT, width=1)
        d.line([(hx + 4, hy), (hx + 1, hy + 1)], fill=OUT, width=1)
        d.line([(hx + 5, hy - 2), (hx + 8, hy)], fill=OUT, width=1)
        d.line([(hx + 8, hy), (hx + 5, hy + 1)], fill=OUT, width=1)
        d.polygon([(hx - 1, hy - 6), (hx + 8, hy - 5), (hx + 8, hy - 3), (hx - 1, hy - 4)], fill=BLUE, outline=OUT)
    elif eye == "hurt":
        d_ellipse(d, [hx, hy - 4, hx + 8, hy + 2], WHITE, outline=OUT)
        d.line([(hx + 1, hy - 2), (hx + 4, hy)], fill=OUT, width=1)
        d.line([(hx + 1, hy + 1), (hx + 4, hy)], fill=OUT, width=1)
        d.line([(hx + 5, hy - 2), (hx + 8, hy)], fill=OUT, width=1)
        d.line([(hx + 5, hy + 1), (hx + 8, hy)], fill=OUT, width=1)
    else:  # happy closed eyes
        d.arc([hx + 1, hy - 4, hx + 5, hy + 1], 200, 340, fill=OUT, width=1)
        d.arc([hx + 5, hy - 4, hx + 9, hy + 1], 200, 340, fill=OUT, width=1)
        d.polygon([(hx - 1, hy - 6), (hx + 8, hy - 5), (hx + 8, hy - 3), (hx - 1, hy - 4)], fill=BLUE, outline=OUT)

    # --- front arm ---
    sh = (bx + 3, by - 2)
    if raised:
        el = (bx + 6, by - 8)
        hand = (bx + 8, by - 12)
    elif arm == "run":
        el = (bx + 7, by + 2)
        hand = (bx + 9, by + 5)
    elif arm == "skid":
        el = (bx - 2, by + 2)
        hand = (bx - 5, by + 5)
    elif arm == "hurt":
        el = (bx + 2, by - 7)
        hand = (bx + 5, by - 11)
    else:
        el = (bx + 6, by + 2)
        hand = (bx + 8, by + 4)
    thick_line(d, sh, el, SKIN, 3)
    thick_line(d, el, hand, SKIN, 3)
    draw_glove(d, hand[0] + 1, hand[1] + 1, 3)

    # --- front leg + shoe ---
    thick_line(d, (bx + 1, by + 5), (fx, fy - 3), SKIN, 3)
    draw_shoe(d, fx, fy, bright=True, stretch=stretch)


def ball_frame(phase, radius=10, dashing=False):
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    px = img.load()
    cx = cy = 16
    # body circle with 1px dark outline
    for y in range(S):
        for x in range(S):
            dx, dy = x - cx, y - cy
            dist = math.hypot(dx, dy)
            if dist <= radius:
                if dist > radius - 1.2:
                    px[x, y] = OUT
                elif dx < -2 and dy < -1 and dist < radius - 3.2:
                    px[x, y] = BLUE_HI
                elif dx + dy > radius * 0.75:
                    px[x, y] = BLUE_D
                else:
                    px[x, y] = BLUE
    d = ImageDraw.Draw(img)
    deg = math.degrees(phase)
    # red shoe streaks rotating around the ball
    for off in (0, 180):
        box = [cx - radius + 4, cy - radius + 4, cx + radius - 4, cy + radius - 4]
        d.arc(box, deg + off, deg + off + 62, fill=RED, width=3)
        d.arc(box, deg + off + 8, deg + off + 34, fill=RED_HI, width=1)
    # white glove flash
    box = [cx - radius + 2, cy - radius + 2, cx + radius - 2, cy + radius - 2]
    d.arc(box, deg + 90, deg + 140, fill=WHITE, width=2)
    if dashing:
        box2 = [cx - radius + 6, cy - radius + 6, cx + radius - 6, cy + radius - 6]
        d.arc(box2, deg + 270, deg + 310, fill=GOLD_HI, width=2)
        d.arc(box, deg + 235, deg + 275, fill=BLUE_HI, width=2)
    return img


def build_player_sheet():
    cells = []

    # idle frames
    for i in range(2):
        img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        draw_sonic(ImageDraw.Draw(img), bob=i, arm="idle", eye="open")
        cells.append(img)

    # run cycle (8 frames, feet trace a loop)
    for i in range(8):
        p = 2 * math.pi * i / 8
        fx = int(round(17 + 9 * math.cos(p)))
        fy = int(round(28 + 2.2 * math.sin(p)))
        bx = int(round(17 - 9 * math.cos(p)))
        by = int(round(28 - 2.2 * math.sin(p)))
        bob = -1 if i in (1, 2, 5, 6) else 0
        img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        draw_sonic(ImageDraw.Draw(img), bob=bob, head_dx=1, body_dx=1, arm="run", eye="open",
                   feet=((fx, fy), (bx, by)))
        cells.append(img)

    # ball frames
    for i in range(4):
        cells.append(ball_frame(i * math.pi / 2))

    # spin dash frames
    for i in range(4):
        cells.append(ball_frame(i * math.pi / 2 + 0.4, radius=10, dashing=True))

    # skid
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw_sonic(ImageDraw.Draw(img), head_dx=-1, body_dx=-1, arm="skid", eye="squint",
               feet=((25, 30), (10, 29)))
    cells.append(img)

    # hurt
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw_sonic(ImageDraw.Draw(img), bob=1, arm="hurt", eye="hurt", feet=((23, 28), (8, 27)))
    cells.append(img)

    # victory (two frames, arm raised, happy eyes)
    for i in range(2):
        img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        draw_sonic(ImageDraw.Draw(img), bob=-i, arm="idle", eye="happy", raised=True)
        cells.append(img)

    assert len(cells) == 22, len(cells)
    sheet = Image.new("RGBA", (8 * S, 3 * S), (0, 0, 0, 0))
    for i, cell in enumerate(cells):
        sheet.paste(cell, ((i % 8) * S, (i // 8) * S))
    sheet.save(os.path.join(ASSETS, "player.png"))
    return sheet


# ----------------------------------------------------------------------------
# Enemies + explosions (8 columns x 2 rows of 32x32 cells)
#   0-1 crab, 2-3 bee, 4-7 explosion
# ----------------------------------------------------------------------------
def draw_crab(d, frame):
    orange = rgba("ff8a2a")
    orange_d = rgba("c9501b")
    orange_hi = rgba("ffc15a")
    # feet / treads
    for cx in (7, 12, 20, 25):
        d.rectangle([cx - 2, 25, cx + 2, 28], fill=rgba("7d8fa6"), outline=OUT)
        d.point((cx, 26), fill=rgba("c7d6e6"))
    # claws (alternating height)
    up = frame == 0
    for side, cx in ((-1, 6), (1, 26)):
        cy = 12 if up else 17
        if side == -1:
            cy = 17 if up else 12
        thick_line(d, (16 + side * 8, 19), (cx, cy + 1), orange_d, 3)
        d.ellipse([cx - 5, cy - 4, cx + 5, cy + 4], fill=orange, outline=OUT)
        # pincer notch
        d.polygon([(cx + side * 4, cy - 3), (cx + side * 1, cy), (cx + side * 4, cy + 3)], fill=OUT)
        d.point((cx - side, cy - 2), fill=orange_hi)
    # shell dome
    d.ellipse([5, 12, 27, 27], fill=orange, outline=OUT)
    d.rectangle([5, 20, 27, 27], fill=orange, outline=OUT)
    d.rectangle([5, 20, 27, 23], fill=orange)
    # stripe
    d.rectangle([5, 23, 27, 25], fill=orange_d, outline=OUT)
    for x in (9, 14, 18, 22):
        d.point((x, 24), fill=rgba("ffe08a"))
    # highlights
    d.arc([8, 14, 24, 28], 200, 260, fill=orange_hi, width=2)
    # eyes on stalks
    for cx in (11, 21):
        d.line([(cx, 14), (cx, 9)], fill=OUT, width=2)
        d.line([(cx, 14), (cx, 9)], fill=orange_d, width=1)
        d.ellipse([cx - 3, 5, cx + 3, 11], fill=WHITE, outline=OUT)
        d.rectangle([cx - 1, 7, cx + 1, 9], fill=OUT)
        d.point((cx - 1, 7), fill=WHITE)
    # angry brow
    d.line([(9, 6), (14, 8)], fill=OUT, width=1)
    d.line([(23, 6), (18, 8)], fill=OUT, width=1)


def draw_bee(d, frame):
    yellow = rgba("ffd23f")
    yellow_d = rgba("d99516")
    steel = rgba("b8c8da")
    # wings
    wy = 3 if frame == 0 else 8
    d.ellipse([13, wy, 24, wy + 8], fill=rgba("d9fbff", 235), outline=rgba("6db9d8"))
    d.line([(15, wy + 2), (21, wy + 5)], fill=WHITE, width=1)
    d.ellipse([19, wy - 1, 29, wy + 6], fill=rgba("eefdff", 220), outline=rgba("6db9d8"))
    # stinger
    d.polygon([(4, 18), (0, 21), (6, 22)], fill=steel, outline=OUT)
    # body
    d.ellipse([5, 12, 25, 26], fill=yellow, outline=OUT)
    # stripes
    for x0, x1 in ((10, 13), (17, 20)):
        d.rectangle([x0, 13, x1, 25], fill=OUT)
        d.line([(x0 + 1, 14), (x0 + 1, 23)], fill=rgba("4a3a22"), width=1)
    d.arc([7, 13, 23, 27], 190, 250, fill=rgba("fff3a1"), width=1)
    # head
    d.ellipse([21, 11, 31, 21], fill=OUT, outline=OUT)
    # eye
    d.ellipse([24, 13, 29, 18], fill=rgba("7df0ff"), outline=OUT)
    d.rectangle([26, 15, 28, 17], fill=OUT)
    d.point((25, 14), fill=WHITE)
    # little mandible
    d.line([(24, 21), (22, 23)], fill=OUT, width=1)


def draw_explosion(d, frame):
    cx = cy = 16
    outer_cols = [rgba("fff7c2"), rgba("ffd447"), rgba("ff8a2a"), rgba("e0432e")]
    inner_cols = [WHITE, rgba("fff7c2"), rgba("ffd447"), rgba("ff8a2a")]
    outer_r = [15, 15, 13, 10][frame]
    inner_r = [8, 10, 7, 3][frame]
    points = 10 - frame * 2
    outer = []
    inner = []
    for i in range(points * 2):
        ang = -math.pi / 2 + i * math.pi / points + frame * 0.4
        r = outer_r if i % 2 == 0 else outer_r * 0.56
        outer.append((cx + r * math.cos(ang), cy + r * math.sin(ang)))
    d.polygon(outer, fill=outer_cols[frame], outline=OUT)
    for i in range(points):
        ang = -math.pi / 2 + i * 2 * math.pi / points + frame * 0.4 + 0.3
        r = inner_r if i % 2 == 0 else inner_r * 0.5
        inner.append((cx + r * math.cos(ang), cy + r * math.sin(ang)))
    if len(inner) >= 3:
        d.polygon(inner, fill=inner_cols[frame])
    # stray sparks
    rng = random.Random(7 + frame)
    for _ in range(6 - frame):
        ang = rng.random() * math.tau
        r = outer_r + 1
        x = int(cx + r * math.cos(ang))
        y = int(cy + r * math.sin(ang))
        if 1 <= x < 31 and 1 <= y < 31:
            d.point((x, y), fill=outer_cols[frame])


def build_enemies():
    cells = []
    for f in range(2):
        img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        draw_crab(ImageDraw.Draw(img), f)
        cells.append(img)
    for f in range(2):
        img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        draw_bee(ImageDraw.Draw(img), f)
        cells.append(img)
    for f in range(4):
        img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        draw_explosion(ImageDraw.Draw(img), f)
        cells.append(img)
    sheet = Image.new("RGBA", (8 * S, 2 * S), (0, 0, 0, 0))
    for i, cell in enumerate(cells):
        sheet.paste(cell, ((i % 8) * S, (i // 8) * S))
    sheet.save(os.path.join(ASSETS, "enemies.png"))
    return sheet


# ----------------------------------------------------------------------------
# Items (8 columns x 2 rows of 24x24 cells)
#   0-7 ring, 8-10 spring, 11-14 sparkle, 15 shield? (blank)
# ----------------------------------------------------------------------------
def draw_ring_frame(rx):
    img = Image.new("RGBA", (24, 24), (0, 0, 0, 0))
    px = img.load()
    cx = cy = 12
    ry = 9.4
    thickness = 3.0
    if rx < 2.2:
        # edge-on ring
        for y in range(cy - 9, cy + 10):
            for x in (cx - 1, cx, cx + 1):
                if abs(y - cy) > 8 and x == cx - 1:
                    continue
                px[x, y] = GOLD_HI if x == cx - 1 else (GOLD_OUT if x == cx + 1 else GOLD)
        return img
    for y in range(24):
        for x in range(24):
            dx = (x - cx) / rx
            dy = (y - cy) / ry
            outer = dx * dx + dy * dy
            if outer > 1.0:
                continue
            irx = max(0.2, (rx - thickness) / rx)
            iry = (ry - thickness) / ry
            inner = (dx / irx) ** 2 + (dy / iry) ** 2
            if inner < 1.0:
                continue
            # outline pixels
            if outer > 0.92 or inner > 1.62 or inner < 1.12:
                col = GOLD_OUT
            elif y < cy - 1 and x < cx + 2:
                col = GOLD_HI
            elif y > cy + 2:
                col = GOLD_D
            else:
                col = GOLD
            px[x, y] = col
    # glint
    px[cx - max(1, int(rx * 0.45)), cy - 5] = WHITE
    return img


def draw_spring(frame):
    img = Image.new("RGBA", (24, 24), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    top_y = [6, 12, 2][frame]
    plate_h = 4
    # base plate
    d.rectangle([1, 20, 22, 23], fill=rgba("d99a1a"), outline=OUT)
    d.rectangle([3, 21, 20, 21], fill=GOLD_HI)
    d.rectangle([3, 22, 20, 22], fill=GOLD)
    # coil zig-zag
    coil_top = top_y + plate_h
    coil_bottom = 20
    segs = max(2, (coil_bottom - coil_top) // 3)
    pts = []
    for i in range(segs + 1):
        y = coil_bottom - (coil_bottom - coil_top) * i / segs
        x = 4 if i % 2 == 0 else 19
        pts.append((x, y))
    d.line(pts, fill=OUT, width=5, joint="curve")
    d.line(pts, fill=rgba("cfd8e4"), width=3, joint="curve")
    d.line([(p[0] - 1, p[1]) for p in pts], fill=WHITE, width=1)
    # top plate
    d.rectangle([1, top_y, 22, top_y + plate_h - 1], fill=RED, outline=OUT)
    d.rectangle([2, top_y + 1, 21, top_y + 1], fill=RED_HI)
    d.rectangle([2, top_y + 3, 21, top_y + 3], fill=RED_D)
    d.rectangle([7, top_y + 1, 16, top_y + 2], fill=GOLD_HI)
    return img


def draw_sparkle(frame):
    img = Image.new("RGBA", (24, 24), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx = cy = 12
    length = [10, 9, 7, 4][frame]
    diag = length // 2
    col = [WHITE, GOLD_HI, GOLD, GOLD_D][frame]
    # 4-point star
    pts = [(cx, cy - length), (cx + 2, cy - 2), (cx + length, cy), (cx + 2, cy + 2),
           (cx, cy + length), (cx - 2, cy + 2), (cx - length, cy), (cx - 2, cy - 2)]
    d.polygon(pts, fill=col, outline=GOLD_OUT)
    if diag:
        d.line([(cx - diag, cy - diag), (cx + diag, cy + diag)], fill=col, width=1)
        d.line([(cx + diag, cy - diag), (cx - diag, cy + diag)], fill=col, width=1)
    if frame < 2:
        d.ellipse([cx - 2, cy - 2, cx + 2, cy + 2], fill=WHITE)
    return img


def build_items():
    rx_values = [8.2, 6.4, 4.2, 2.0, 1.0, 2.0, 4.2, 6.4]
    cells = [draw_ring_frame(rx) for rx in rx_values]
    cells += [draw_spring(f) for f in range(3)]
    cells += [draw_sparkle(f) for f in range(4)]
    cells += [Image.new("RGBA", (24, 24), (0, 0, 0, 0))]
    sheet = Image.new("RGBA", (8 * 24, 2 * 24), (0, 0, 0, 0))
    for i, cell in enumerate(cells):
        sheet.paste(cell, ((i % 8) * 24, (i // 8) * 24))
    sheet.save(os.path.join(ASSETS, "items.png"))
    return sheet


if __name__ == "__main__":
    build_tiles()
    build_player_sheet()
    build_enemies()
    build_items()
    print("assets written to", ASSETS)
