"""
Genera el arte pixel de la aldea de IronHash en frontend/public/assets/.

Todo se dibuja aquí, píxel a píxel, con Pillow. No se descarga ningún asset.
Uso:  python scripts/gen_sprites.py
"""

from __future__ import annotations

import math
import random
from pathlib import Path

from PIL import Image, ImageDraw

OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "assets"

# ---------------------------------------------------------------- paleta
INK = (27, 24, 40, 255)

G0 = (128, 190, 86, 255)
G1 = (104, 170, 72, 255)
G2 = (86, 148, 62, 255)
G3 = (66, 120, 52, 255)

D0 = (220, 190, 134, 255)
D1 = (198, 162, 106, 255)
D2 = (172, 136, 86, 255)
D3 = (140, 108, 70, 255)

S0 = (190, 190, 200, 255)
S1 = (156, 156, 168, 255)
S2 = (122, 122, 138, 255)
S3 = (92, 92, 110, 255)

W0 = (176, 122, 74, 255)
W1 = (140, 90, 54, 255)
W2 = (108, 66, 40, 255)
W3 = (74, 46, 30, 255)

P0 = (240, 224, 182, 255)
P1 = (222, 202, 156, 255)
P2 = (190, 166, 124, 255)

R0 = (222, 100, 76, 255)
R1 = (186, 62, 52, 255)
R2 = (140, 42, 40, 255)

L0 = (112, 124, 152, 255)
L1 = (84, 94, 122, 255)
L2 = (62, 70, 96, 255)

N0 = (92, 156, 114, 255)
N1 = (62, 122, 92, 255)
N2 = (44, 92, 72, 255)

B0 = (176, 220, 244, 255)
B1 = (92, 150, 210, 255)
B2 = (60, 104, 164, 255)

Y0 = (255, 240, 170, 255)
Y1 = (255, 204, 90, 255)
Y2 = (240, 146, 52, 255)

F0 = (255, 214, 90, 255)
F1 = (255, 128, 40, 255)
F2 = (200, 62, 30, 255)
DARK = (44, 30, 28, 255)

T0 = (140, 204, 98, 255)
T1 = (86, 162, 72, 255)
T2 = (54, 126, 58, 255)
T3 = (34, 90, 46, 255)

CLEAR = (0, 0, 0, 0)


# ---------------------------------------------------------------- utilidades
def new(w: int, h: int) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    img = Image.new("RGBA", (w, h), CLEAR)
    return img, ImageDraw.Draw(img)


def rect(d: ImageDraw.ImageDraw, x0: int, y0: int, x1: int, y1: int, c) -> None:
    d.rectangle([x0, y0, x1, y1], fill=c)


def px(img: Image.Image, x: int, y: int, c) -> None:
    if 0 <= x < img.width and 0 <= y < img.height:
        img.putpixel((x, y), c)


def outline(img: Image.Image, color=INK) -> Image.Image:
    """Contorno de 1 px alrededor de todo píxel opaco (vecindad de 4)."""
    w, h = img.size
    src = img.load()
    out = img.copy()
    dst = out.load()
    for y in range(h):
        for x in range(w):
            if src[x, y][3] != 0:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h and src[nx, ny][3] != 0 and src[nx, ny] != color:
                    dst[x, y] = color
                    break
    return out


def save(img: Image.Image, name: str) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    img.save(OUT_DIR / name)
    print(f"  {name:<14} {img.width}x{img.height}")


def shingles(d, x0, y0, x1, y1, base, dark, light, tile_w=6, row_h=4) -> None:
    """Tejado de tejas en filas desplazadas."""
    rect(d, x0, y0, x1, y1, base)
    row = 0
    for y in range(y0, y1 + 1, row_h):
        off = (tile_w // 2) * (row % 2)
        d.line([x0, y + row_h - 1, x1, y + row_h - 1], fill=dark)
        d.line([x0, y, x1, y], fill=light)
        for x in range(x0 + off, x1 + 1, tile_w):
            d.line([x, y, x, y + row_h - 1], fill=dark)
        row += 1


def stone_blocks(d, x0, y0, x1, y1, seed=1) -> None:
    rnd = random.Random(seed)
    rect(d, x0, y0, x1, y1, S3)
    row = 0
    for y in range(y0, y1 + 1, 5):
        off = 4 * (row % 2)
        x = x0 - off
        while x <= x1:
            bw = rnd.choice((7, 8, 9))
            bx0, bx1 = max(x, x0), min(x + bw - 2, x1)
            by1 = min(y + 3, y1)
            if bx1 >= bx0:
                face = rnd.choice((S1, S1, S2))
                rect(d, bx0, y, bx1, by1, face)
                d.line([bx0, y, bx1, y], fill=S0)
            x += bw
        row += 1


def window(d, x0, y0, x1, y1, glass=B1, light=B0, frame=W2, sill=W0) -> None:
    rect(d, x0, y0, x1, y1, frame)
    rect(d, x0 + 1, y0 + 1, x1 - 1, y1 - 1, glass)
    # reflejo diagonal
    for i in range(0, min(x1 - x0, y1 - y0) - 2):
        px_ = x0 + 2 + i
        py_ = y1 - 2 - i
        if px_ < x1 - 1 and py_ > y0:
            d.point((px_, py_), fill=light)
    mx = (x0 + x1) // 2
    my = (y0 + y1) // 2
    d.line([mx, y0, mx, y1], fill=frame)
    d.line([x0, my, x1, my], fill=frame)
    d.line([x0 - 1, y1 + 1, x1 + 1, y1 + 1], fill=sill)


# ---------------------------------------------------------------- suelo
def tiles() -> None:
    """Tileset de 16x16: césped x2, flores x2, tierra x2, plaza de piedra, bosque."""
    n = 8
    img, d = new(16 * n, 16)

    def grass(ox, seed, tufts=6):
        rnd = random.Random(seed)
        rect(d, ox, 0, ox + 15, 15, G1)
        for _ in range(26):
            px(img, ox + rnd.randrange(16), rnd.randrange(16), G2)
        for _ in range(8):
            px(img, ox + rnd.randrange(16), rnd.randrange(16), G0)
        for _ in range(tufts):
            x, y = ox + rnd.randrange(2, 14), rnd.randrange(3, 14)
            px(img, x, y, G3)
            px(img, x - 1, y - 1, G2)
            px(img, x + 1, y - 1, G2)
            px(img, x, y - 1, G0)

    grass(0, 11, 3)
    grass(16, 23, 7)

    # flores
    for ox, seed, cols in ((32, 5, (R0, Y1, P0)), (48, 9, (B0, P0, (226, 140, 200, 255)))):
        grass(ox, seed + 100, 2)
        rnd = random.Random(seed)
        for _ in range(4):
            x, y = ox + rnd.randrange(2, 14), rnd.randrange(2, 14)
            c = rnd.choice(cols)
            px(img, x, y - 1, c)
            px(img, x - 1, y, c)
            px(img, x + 1, y, c)
            px(img, x, y + 1, c)
            px(img, x, y, Y0 if c != Y1 else R1)

    # tierra
    for ox, seed in ((64, 3), (80, 17)):
        rnd = random.Random(seed)
        rect(d, ox, 0, ox + 15, 15, D1)
        for _ in range(30):
            px(img, ox + rnd.randrange(16), rnd.randrange(16), D2)
        for _ in range(14):
            px(img, ox + rnd.randrange(16), rnd.randrange(16), D0)
        for _ in range(3 if seed == 3 else 6):
            x, y = ox + rnd.randrange(1, 14), rnd.randrange(1, 14)
            px(img, x, y, S1)
            px(img, x + 1, y, S2)

    # plaza adoquinada
    ox = 96
    rect(d, ox, 0, ox + 15, 15, S3)
    for row in range(2):
        for col in range(3):
            off = 4 * row
            x0 = ox + col * 8 - off
            y0 = row * 8
            for (a, b) in ((x0, x0 + 6),):
                a, b = max(a, ox), min(b, ox + 15)
                if b <= a:
                    continue
                rect(d, a, y0, b, y0 + 6, S1)
                d.line([a, y0, b, y0], fill=S0)
                d.line([a, y0, a, y0 + 6], fill=S0)
                d.line([a, y0 + 6, b, y0 + 6], fill=S2)

    # bosque denso (fuera del mapa)
    ox = 112
    rect(d, ox, 0, ox + 15, 15, T3)
    rnd = random.Random(42)
    for cx, cy, r in ((4, 4, 5), (12, 6, 5), (6, 12, 5), (14, 14, 4), (0, 10, 3), (16, 2, 3)):
        for y in range(-r, r + 1):
            for x in range(-r, r + 1):
                if x * x + y * y <= r * r:
                    c = T2 if (x + y) > -r // 2 else T1
                    if x * x + y * y >= (r - 1) * (r - 1) and y > 0:
                        c = T3
                    tx, ty = cx + x, cy + y
                    if 0 <= tx < 16 and 0 <= ty < 16:
                        px(img, ox + tx, ty, c)
    for _ in range(10):
        px(img, ox + rnd.randrange(16), rnd.randrange(16), T1)
    save(img, "tiles.png")


# ---------------------------------------------------------------- edificios
def house() -> None:
    img, d = new(64, 64)
    # chimenea
    rect(d, 44, 1, 51, 14, R2)
    for y in range(3, 14, 3):
        d.line([44, y, 51, y], fill=(110, 36, 34, 255))
    rect(d, 43, 1, 52, 3, S2)
    d.line([43, 1, 52, 1], fill=S1)
    # tejado
    shingles(d, 1, 8, 62, 29, R1, R2, R0)
    rect(d, 1, 6, 62, 8, R2)
    d.line([1, 6, 62, 6], fill=R0)
    rect(d, 1, 30, 62, 31, R2)
    # paredes
    rect(d, 5, 32, 58, 62, P0)
    rect(d, 5, 32, 58, 34, P2)  # sombra del alero
    for x in (5, 6, 57, 58, 31, 32):
        d.line([x, 32, x, 58], fill=W2)
    d.line([5, 44, 58, 44], fill=W2)
    # cimientos
    rect(d, 4, 59, 59, 62, S1)
    for x in range(6, 59, 6):
        d.line([x, 59, x, 62], fill=S2)
    d.line([4, 59, 59, 59], fill=S0)
    # ventanas
    window(d, 11, 37, 22, 47)
    window(d, 41, 37, 52, 47)
    # jardinera
    rect(d, 10, 49, 23, 51, W1)
    for x in range(11, 23, 3):
        px(img, x, 48, R0)
        px(img, x + 1, 48, Y1)
    # puerta
    rect(d, 25, 41, 38, 62, W3)
    rect(d, 26, 42, 37, 62, W1)
    for x in (29, 32, 35):
        d.line([x, 42, x, 62], fill=W2)
    d.line([26, 42, 37, 42], fill=W0)
    px(img, 26, 42, W3)
    px(img, 37, 42, W3)
    rect(d, 34, 52, 35, 53, Y1)
    save(outline(img), "house.png")


def forge() -> None:
    img, d = new(64, 64)
    # chimenea grande
    stone_blocks(d, 45, 0, 56, 20, seed=4)
    rect(d, 44, 0, 57, 2, S3)
    rect(d, 47, 0, 54, 1, F2)
    d.line([48, 0, 53, 0], fill=F1)
    # tejado de pizarra
    shingles(d, 1, 9, 62, 28, L1, L2, L0, tile_w=4, row_h=3)
    rect(d, 1, 7, 62, 9, L2)
    d.line([1, 7, 62, 7], fill=L0)
    rect(d, 1, 29, 62, 30, L2)
    # muros de piedra
    stone_blocks(d, 4, 31, 59, 62, seed=8)
    rect(d, 4, 31, 59, 32, S3)
    # portón abierto con fuego
    rect(d, 21, 39, 42, 62, S3)
    rect(d, 23, 41, 40, 62, DARK)
    for i, c in enumerate((F2, F2, F1, F1, F0)):
        d.line([24, 62 - i, 39, 62 - i], fill=c)
    for x in range(24, 40, 3):
        px(img, x, 56, F2)
        px(img, x + 1, 55, F2)
    # yunque dentro
    rect(d, 27, 51, 36, 52, S2)
    rect(d, 25, 50, 32, 50, S1)
    rect(d, 30, 53, 33, 56, S3)
    d.line([23, 41, 40, 41], fill=W3)
    rect(d, 21, 38, 42, 39, W2)
    # ventana con brillo de fragua
    window(d, 8, 38, 17, 47, glass=Y2, light=Y0, frame=W3, sill=S1)
    # letrero con yunque
    d.line([49, 34, 56, 34], fill=W3)
    d.line([50, 35, 50, 36], fill=W3)
    d.line([55, 35, 55, 36], fill=W3)
    rect(d, 47, 37, 58, 46, W0)
    d.rectangle([47, 37, 58, 46], outline=W3)
    rect(d, 49, 40, 56, 41, S3)
    rect(d, 51, 42, 54, 43, S3)
    rect(d, 50, 44, 55, 44, S3)
    save(outline(img), "forge.png")


def market() -> None:
    img, d = new(80, 64)
    # letrero con moneda
    rect(d, 28, 0, 51, 9, W1)
    d.rectangle([28, 0, 51, 9], outline=W3)
    d.line([29, 1, 50, 1], fill=W0)
    for y in range(3, 8):
        for x in range(36, 44):
            if (x - 39.5) ** 2 + (y - 5) ** 2 <= 9:
                px(img, x, y, Y1)
    px(img, 38, 4, Y0)
    d.line([39, 4, 39, 6], fill=Y2)
    d.line([40, 4, 40, 6], fill=Y2)
    # postes
    for x0 in (3, 74):
        rect(d, x0, 20, x0 + 2, 62, W2)
        d.line([x0, 20, x0, 62], fill=W1)
    # toldo rayado
    rect(d, 1, 10, 78, 12, W2)
    for x in range(1, 79):
        c = R1 if (x // 8) % 2 == 0 else P0
        cs = R2 if c == R1 else P2
        d.line([x, 13, x, 27], fill=c)
        px(img, x, 27, cs)
    # festón
    for x in range(1, 79):
        k = (x - 1) % 8
        depth = 3 if 2 <= k <= 5 else (2 if k in (1, 6) else 1)
        c = R1 if (x // 8) % 2 == 0 else P0
        for y in range(28, 28 + depth):
            px(img, x, y, c)
    # interior en sombra con estantes
    rect(d, 6, 31, 73, 46, W3)
    for y in (36, 42):
        d.line([7, y, 72, y], fill=W1)
    rnd = random.Random(7)
    goods = (R0, Y1, B1, (160, 96, 200, 255), N0, D0)
    for y in (33, 39):
        x = 9
        while x < 70:
            c = rnd.choice(goods)
            rect(d, x, y + 1, x + 1, y + 2, c)
            px(img, x, y, c if c not in (B1, (160, 96, 200, 255)) else S0)
            x += rnd.choice((3, 4, 5))
    # mostradores a los lados con hueco central (la entrada)
    for x0, x1 in ((6, 31), (48, 73)):
        rect(d, x0, 47, x1, 62, W1)
        d.line([x0, 47, x1, 47], fill=W0)
        d.line([x0, 48, x1, 48], fill=W0)
        for x in range(x0 + 4, x1, 5):
            d.line([x, 50, x, 62], fill=W2)
        # fruta encima
        for x in range(x0 + 2, x1 - 1, 3):
            c = (R0, Y1, N0)[(x // 3) % 3]
            px(img, x, 46, c)
            px(img, x + 1, 46, c)
            px(img, x, 45, c)
    rect(d, 32, 47, 47, 62, D2)
    d.line([32, 47, 47, 47], fill=D3)
    save(outline(img), "market.png")


def tavern() -> None:
    img, d = new(64, 64)
    # tejado verde con buhardilla
    shingles(d, 1, 8, 62, 29, N1, N2, N0, tile_w=5, row_h=4)
    rect(d, 1, 6, 62, 8, N2)
    d.line([1, 6, 62, 6], fill=N0)
    rect(d, 1, 30, 62, 31, N2)
    rect(d, 24, 10, 39, 22, W2)
    window(d, 27, 13, 36, 21, glass=Y1, light=Y0, frame=W3, sill=W2)
    # paredes de tablones
    rect(d, 4, 32, 59, 62, W0)
    for y in range(32, 63, 4):
        d.line([4, y, 59, y], fill=W1)
    rect(d, 4, 32, 59, 33, W2)
    for x in (4, 5, 58, 59):
        d.line([x, 32, x, 62], fill=W3)
    # ventanas cálidas
    window(d, 9, 38, 19, 47, glass=Y1, light=Y0, frame=W3, sill=W2)
    window(d, 44, 38, 54, 47, glass=Y1, light=Y0, frame=W3, sill=W2)
    # letrero con jarra
    rect(d, 24, 34, 39, 41, W2)
    d.rectangle([24, 34, 39, 41], outline=W3)
    rect(d, 29, 36, 33, 40, Y1)
    d.line([29, 36, 33, 36], fill=P0)
    px(img, 34, 37, Y2)
    px(img, 35, 38, Y2)
    px(img, 34, 39, Y2)
    # puerta doble
    rect(d, 25, 43, 38, 62, W3)
    rect(d, 26, 44, 31, 62, W1)
    rect(d, 32, 44, 37, 62, W1)
    for x in (28, 35):
        d.line([x, 44, x, 62], fill=W2)
    px(img, 30, 53, Y1)
    px(img, 33, 53, Y1)
    save(outline(img), "tavern.png")


def board() -> None:
    """Tablón de anuncios."""
    img, d = new(32, 32)
    for x0 in (4, 25):
        rect(d, x0, 10, x0 + 2, 30, W2)
    rect(d, 1, 2, 30, 4, N2)
    d.line([1, 2, 30, 2], fill=N0)
    rect(d, 2, 5, 29, 22, W1)
    d.rectangle([2, 5, 29, 22], outline=W3)
    papers = ((5, 8, 12, 15), (14, 7, 21, 13), (22, 9, 27, 18), (9, 15, 16, 20))
    for x0, y0, x1, y1 in papers:
        rect(d, x0, y0, x1, y1, P0)
        for y in range(y0 + 2, y1, 2):
            d.line([x0 + 1, y, x1 - 1, y], fill=P2)
        px(img, (x0 + x1) // 2, y0, R1)
    save(outline(img), "board.png")


# ---------------------------------------------------------------- naturaleza y objetos
def canopy(img, blobs, light=(-0.6, -0.8)) -> None:
    lx, ly = light
    rnd = random.Random(len(blobs))
    w, h = img.size
    for y in range(h):
        for x in range(w):
            best = None
            for cx, cy, r in blobs:
                dist = math.hypot(x - cx, y - cy)
                if dist <= r:
                    nx, ny = (x - cx) / r, (y - cy) / r
                    shade = nx * lx + ny * ly
                    if best is None or shade > best:
                        best = shade
            if best is None:
                continue
            best += rnd.uniform(-0.12, 0.12)
            c = T3 if best < -0.35 else T2 if best < 0.15 else T1 if best < 0.55 else T0
            img.putpixel((x, y), c)


def tree() -> None:
    img, d = new(32, 40)
    rect(d, 13, 24, 18, 37, W1)
    d.line([17, 24, 17, 37], fill=W2)
    d.line([18, 24, 18, 37], fill=W3)
    px(img, 12, 37, W1)
    px(img, 19, 37, W2)
    top = Image.new("RGBA", (32, 40), CLEAR)
    canopy(top, [(16, 13, 12), (8, 18, 7.5), (24, 18, 7.5), (16, 21, 8)])
    img.alpha_composite(top)
    save(outline(img), "tree.png")


def pine() -> None:
    img, d = new(24, 40)
    rect(d, 10, 30, 13, 37, W1)
    d.line([13, 30, 13, 37], fill=W3)
    rnd = random.Random(3)
    for layer, (top, bottom, half) in enumerate(((1, 14, 6), (8, 23, 9), (15, 32, 11))):
        for y in range(top, bottom + 1):
            t = (y - top) / max(1, bottom - top)
            hw = int(round(1 + t * half))
            for x in range(12 - hw, 12 + hw):
                rel = (x - 12) / max(1, hw)
                c = T1 if rel < -0.3 else T2
                if y >= bottom - 1:
                    c = T3
                if rnd.random() < 0.08:
                    c = T0 if c == T1 else T3
                px(img, x, y, c)
    save(outline(img), "pine.png")


def bush() -> None:
    img = Image.new("RGBA", (16, 16), CLEAR)
    canopy(img, [(8, 9, 6), (4, 11, 3.5), (12, 11, 3.5)])
    for x, y in ((5, 8), (10, 10), (8, 12)):
        img.putpixel((x, y), R0)
    save(outline(img), "bush.png")


def rock() -> None:
    img, d = new(16, 16)
    for y in range(5, 15):
        for x in range(1, 15):
            if ((x - 7.5) / 6.5) ** 2 + ((y - 10) / 5) ** 2 <= 1:
                c = S1 if x + y < 17 else S2
                if y > 12:
                    c = S3
                px(img, x, y, c)
    px(img, 5, 7, S0)
    px(img, 6, 7, S0)
    px(img, 4, 8, S0)
    save(outline(img), "rock.png")


def well() -> None:
    img, d = new(32, 40)
    # tejadillo
    for x0 in (4, 25):
        rect(d, x0, 8, x0 + 2, 26, W2)
    shingles(d, 1, 2, 30, 10, R1, R2, R0, tile_w=4, row_h=3)
    rect(d, 1, 11, 30, 11, R2)
    d.line([7, 13, 24, 13], fill=W3)
    d.line([15, 14, 15, 19], fill=S3)
    rect(d, 14, 20, 17, 22, W1)
    # brocal de piedra
    for y in range(22, 38):
        for x in range(2, 30):
            if ((x - 15.5) / 14) ** 2 + ((y - 30) / 8) ** 2 <= 1:
                px(img, x, y, S1 if (x // 4 + (y // 3) % 2) % 2 else S2)
    for y in range(23, 30):
        for x in range(4, 28):
            if ((x - 15.5) / 11) ** 2 + ((y - 26) / 3.5) ** 2 <= 1:
                px(img, x, y, B2 if y > 25 else DARK)
    save(outline(img), "well.png")


def barrel() -> None:
    img, d = new(16, 16)
    rect(d, 3, 2, 12, 14, W1)
    d.line([3, 2, 3, 14], fill=W2)
    d.line([12, 2, 12, 14], fill=W2)
    d.line([6, 2, 6, 14], fill=W0)
    for y in (4, 11):
        d.line([2, y, 13, y], fill=S3)
    rect(d, 4, 1, 11, 2, W0)
    save(outline(img), "barrel.png")


def crate() -> None:
    img, d = new(16, 16)
    rect(d, 1, 3, 14, 14, W0)
    d.rectangle([1, 3, 14, 14], outline=W2)
    d.line([2, 4, 13, 13], fill=W1)
    d.line([1, 6, 14, 6], fill=W2)
    save(outline(img), "crate.png")


def fence() -> None:
    img, d = new(16, 16)
    for y in (6, 11):
        rect(d, 0, y, 15, y + 1, W1)
        d.line([0, y, 15, y], fill=W0)
    for x0 in (2, 11):
        rect(d, x0, 3, x0 + 2, 14, W2)
        px(img, x0 + 1, 3, W0)
    save(outline(img), "fence.png")


def anvil() -> None:
    img, d = new(32, 24)
    rect(d, 4, 4, 25, 8, S2)
    d.line([4, 4, 25, 4], fill=S0)
    rect(d, 0, 4, 4, 6, S2)
    px(img, 0, 4, S1)
    rect(d, 25, 4, 30, 6, S2)
    rect(d, 11, 9, 20, 14, S3)
    rect(d, 7, 15, 24, 18, S2)
    d.line([7, 15, 24, 15], fill=S1)
    rect(d, 5, 19, 26, 21, W2)
    # pieza al rojo
    rect(d, 12, 2, 19, 3, F1)
    d.line([13, 2, 18, 2], fill=F0)
    save(outline(img), "anvil.png")


def hammer() -> None:
    """3 fotogramas de 40x40: alzado, medio, golpe. Rotación por vecino más próximo."""
    n = 40
    base = Image.new("RGBA", (n, n), CLEAR)
    d = ImageDraw.Draw(base)
    rect(d, 19, 14, 21, 34, W1)
    d.line([21, 14, 21, 34], fill=W2)
    rect(d, 13, 9, 27, 15, S2)
    d.line([13, 9, 27, 9], fill=S0)
    d.line([13, 15, 27, 15], fill=S3)
    pivot = (20, 34)
    frames = Image.new("RGBA", (n * 3, n), CLEAR)
    for i, ang in enumerate((40, 15, -25)):
        f = Image.new("RGBA", (n, n), CLEAR)
        a = math.radians(ang)
        ca, sa = math.cos(a), math.sin(a)
        for y in range(n):
            for x in range(n):
                dx, dy = x - pivot[0], y - pivot[1]
                sx = ca * dx + sa * dy + pivot[0]
                sy = -sa * dx + ca * dy + pivot[1]
                ix, iy = int(round(sx)), int(round(sy))
                if 0 <= ix < n and 0 <= iy < n:
                    c = base.getpixel((ix, iy))
                    if c[3]:
                        f.putpixel((x, y), c)
        frames.alpha_composite(outline(f), (i * n, 0))
    save(frames, "hammer.png")


def coin() -> None:
    img, d = new(16, 16)
    for y in range(16):
        for x in range(16):
            r = math.hypot(x - 7.5, y - 7.5)
            if r <= 6.6:
                c = Y1 if r < 5 else Y2
                if r < 5 and x + y < 12:
                    c = Y0
                px(img, x, y, c)
    # runa
    d.line([6, 4, 6, 11], fill=Y2)
    d.line([6, 4, 9, 6], fill=Y2)
    d.line([9, 6, 6, 8], fill=Y2)
    d.line([6, 8, 10, 11], fill=Y2)
    save(outline(img), "coin.png")


# ---------------------------------------------------------------- personaje
PAL = {
    ".": CLEAR,
    "k": INK,
    "h": (120, 70, 42, 255),
    "H": (156, 98, 58, 255),
    "s": (242, 196, 155, 255),
    "S": (214, 152, 110, 255),
    "t": (58, 110, 165, 255),
    "T": (40, 78, 122, 255),
    "b": (90, 58, 26, 255),
    "y": (232, 197, 71, 255),
    "p": (74, 59, 44, 255),
    "o": (46, 32, 24, 255),
    "r": (196, 64, 52, 255),
}

DOWN = [
    "......kkkk......",
    "....kkhhhhkk....",
    "...khhhHHhhhk...",
    "..khhHhhhhhhhk..",
    "..krrrrrrrrrrk..",
    "..khsshhhhsshk..",
    "..kssssssssssk..",
    "..ksskssssksk...",
    "..kSssssssssSk..",
    "...kSssSSssSk...",
    "...kkttttttkk...",
    "..kstTttttTtsk..",
    "..kSktbybbtkSk..",
]
UP = [
    "......kkkk......",
    "....kkhhhhkk....",
    "...khhhhhhhhk...",
    "..khhhHhhhhhhk..",
    "..krrrrrrrrrrk..",
    "..khhhhhhhhHhk..",
    "..khhhhhhhhhhk..",
    "..khhhhhhhhhhk..",
    "..kShhhhhhhhSk..",
    "...kShhhhhhSk...",
    "...kkttttttkk...",
    "..kstTttttTtsk..",
    "..kSktbbbbtkSk..",
]
LEFT = [
    "......kkkk......",
    "....kkhhhhkk....",
    "...khhhhHhhhk...",
    "..khhhhhhhhhhk..",
    "..krrrrrrrrrrk..",
    "..ksshhhhhhhhk..",
    "..ksssssshhhhk..",
    "..kskssssshhhk..",
    "..kSssssssshk...",
    "...kSSssssShk...",
    "....kkttttkk....",
    "....kttTsttk....",
    "....ktbbbybk....",
]
LEGS_FRONT = [
    ["....kppkkppk....", "....kppkkppk....", "....kookkook...."],
    ["....kppkkppk....", "....kookkppk....", "........kook...."],
    ["....kppkkppk....", "....kppkkook....", "....kook........"],
]
LEGS_SIDE = [
    [".....kppppk.....", ".....kppppk.....", ".....koooook...."],
    ["....kppkkppk....", "...kook..kppk...", ".........kook..."],
    ["....kppkkppk....", "...kppk..kook...", "...kook........."],
]


def draw_rows(img, ox, oy, rows, flip=False):
    for y, row in enumerate(rows):
        row = row.ljust(16, ".")[:16]
        if flip:
            row = row[::-1]
        for x, ch in enumerate(row):
            c = PAL[ch]
            if c[3]:
                img.putpixel((ox + x, oy + y), c)


def player() -> None:
    """Hoja 48x64: filas abajo, arriba, izquierda, derecha; columnas quieto, paso A, paso B."""
    img = Image.new("RGBA", (48, 64), CLEAR)
    for row, (body, legs, flip) in enumerate(
        ((DOWN, LEGS_FRONT, False), (UP, LEGS_FRONT, False), (LEFT, LEGS_SIDE, False), (LEFT, LEGS_SIDE, True))
    ):
        for col in range(3):
            draw_rows(img, col * 16, row * 16, body + legs[col], flip)
    save(img, "player.png")


def main() -> None:
    print(f"Generando sprites en {OUT_DIR}")
    tiles()
    house()
    forge()
    market()
    tavern()
    board()
    tree()
    pine()
    bush()
    rock()
    well()
    barrel()
    crate()
    fence()
    anvil()
    hammer()
    coin()
    player()


if __name__ == "__main__":
    main()
