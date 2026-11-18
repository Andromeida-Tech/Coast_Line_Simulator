#!/usr/bin/env python3
"""Render the wireframe-sea background once, as a still image per theme.

Matches elektrokid.be's hero: a fine triangulated terrain from 4-octave value
noise (their own height function), hidden lines removed, crests lit, fading
into fog. Drawn back-to-front so near ridges hide the mesh behind them, at 2x
then scaled down for smooth lines, and saved as WebP.
"""
import math, os, sys
import numpy as np
from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "bg")
W, H, SS = 2400, 1350, 2

THEMES = {
    # bg must equal --bg in styles.css, so the image edges are invisible
    "dark":  dict(bg="#030914", line=(0.72, 0.82, 1.00), base=0.13, top=0.95, near_dark=0.72),
    "light": dict(bg="#f7f8fa", line=(0.02, 0.06, 0.30), base=0.22, top=1.00, near_dark=1.00, fog=0.005),
}

# camera: their fov 40 deg, eye at (0, 1.2, 16); tilted up slightly so the
# horizon sits a little below the middle and headings stay on clear background
F = 1.0 / math.tan(math.radians(20))
CAM = np.array([0.0, 1.2, 16.0]); PITCH = 0.03
SEG = 130; HALF_X, HALF_Z, Z_OFF, Y_OFF = 75.0, 65.0, -26.0, -7.5
TIME = 14.0     # a moment in their animation; any value gives a valid shape
FOG = 0.0088


def hash2(x, y):
    n = 43758.5453 * np.sin(127.1 * x + 311.7 * y)
    return n - np.floor(n)


def vnoise(x, y):
    xi, yi = np.floor(x), np.floor(y); xf, yf = x - xi, y - yi
    a, b = hash2(xi, yi), hash2(xi + 1, yi)
    c, d = hash2(xi, yi + 1), hash2(xi + 1, yi + 1)
    u, v = xf * xf * (3 - 2 * xf), yf * yf * (3 - 2 * yf)
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v


def fbm(x, y):
    n, amp, f = 0.0, 0.5, 1.0
    for _ in range(4):
        n = n + amp * vnoise(x * f, y * f); f *= 2.03; amp *= 0.5
    return n


def terrain():
    xs = np.linspace(-HALF_X, HALF_X, SEG + 1)
    zs = np.linspace(-HALF_Z, HALF_Z, SEG + 1)
    X, Z = np.meshgrid(xs, zs)                       # local plane coords
    s = np.clip((-Z - 4) / 26, 0, 1); s = s * s * (3 - 2 * s)
    c = np.minimum(1, np.abs(X) / 58)
    l = np.minimum(1, s + c * c * 0.85)
    p = 17 * (fbm(0.045 * X + 0.03 * TIME, 0.045 * Z - 0.018 * TIME) - 0.4) * l
    p = np.where(p < 0, p * 0.3, p)
    crest = np.clip((p - 0.4) / 5.0, 0, 1) ** 0.8
    return X, Y_OFF + p, Z + Z_OFF, crest


def project(x, y, z, w, h):
    px, py, pz = x - CAM[0], y - CAM[1], z - CAM[2]
    c, s = math.cos(PITCH), math.sin(PITCH)
    yv = py * c - pz * s
    d = -py * s - pz * c
    return (px * F / (w / h) / d * 0.5 + 0.5) * w, (1 - (yv * F / d * 0.5 + 0.5)) * h, d


def render(theme):
    t = THEMES[theme]
    w, h = W * SS, H * SS
    bg = np.array([int(t["bg"][i:i + 2], 16) for i in (1, 3, 5)], float)
    line = np.array(t["line"]) * 255
    img = Image.new("RGB", (w, h), tuple(int(v) for v in bg))
    dr = ImageDraw.Draw(img)

    X, Y, Z, crest = terrain()
    SX, SY, D = project(X, Y, Z, w, h)
    vis = np.exp(-(t.get("fog", FOG) * D) ** 2)
                    # 1 near, 0 far

    def fill_at(dd):                                  # surface: a touch darker close by
        k = t["near_dark"] + (1 - t["near_dark"]) * (1 - math.exp(-(FOG * dd) ** 2))
        return bg * k

    def edge(i0, j0, i1, j1):
        dd = (D[i0, j0] + D[i1, j1]) / 2
        if dd < 1.5: return
        v = (vis[i0, j0] + vis[i1, j1]) / 2
        cr = (crest[i0, j0] + crest[i1, j1]) / 2
        a = (t["base"] + (t["top"] - t["base"]) * cr) * v * min(1, (dd - 1.5) / 6)
        if a < 0.004: return
        col = fill_at(dd) * (1 - a) + line * a
        dr.line([(SX[i0, j0], SY[i0, j0]), (SX[i1, j1], SY[i1, j1])],
                fill=tuple(int(c) for c in col), width=SS)

    # cells far -> near (painter's algorithm), each filled then outlined,
    # so ridges in front hide the wireframe behind them
    cells = [(D[i:i + 2, j:j + 2].mean(), i, j) for i in range(SEG) for j in range(SEG)]
    cells.sort(reverse=True)
    for dd, i, j in cells:
        if dd < 1.0: continue
        q = [(SX[i, j], SY[i, j]), (SX[i, j + 1], SY[i, j + 1]),
             (SX[i + 1, j + 1], SY[i + 1, j + 1]), (SX[i + 1, j], SY[i + 1, j])]
        dr.polygon(q, fill=tuple(int(c) for c in fill_at(dd)))
        edge(i, j, i, j + 1); edge(i, j, i + 1, j); edge(i, j + 1, i + 1, j)   # incl. the diagonal
        if i == SEG - 1: edge(i + 1, j, i + 1, j + 1)
        if j == SEG - 1: edge(i, j + 1, i + 1, j + 1)

    out = img.resize((W, H), Image.LANCZOS)
    os.makedirs(OUT, exist_ok=True)
    path = f"{OUT}/waves-{theme}.webp"
    out.save(path, "WEBP", quality=80, method=6)
    print(f"  {os.path.basename(path):<18} {W}x{H}  {os.path.getsize(path) / 1024:6.1f} KB")


for th in (sys.argv[1:] or THEMES):
    render(th)
