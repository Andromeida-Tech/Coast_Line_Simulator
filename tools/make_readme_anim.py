#!/usr/bin/env python3
"""Render the README animation: an ROV moves along a survey line, its
multibeam sonar swath sweeps the seabed, and the soundings build up into a
point cloud coloured by depth.

Drawn at 2x and scaled down for smooth edges, quantised to one shared palette
so the background does not flicker, and saved as docs/images/mbes-survey.gif.

    python3 tools/make_readme_anim.py
"""
import math, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "docs", "images", "mbes-survey.gif")
W, H, SS = 760, 380, 2           # output size and supersampling
SURF = 48                         # sea surface (y)
ROV_Y = 122                       # vehicle depth (y)
OX, OY = 78, 44                   # oblique projection of the across-track axis
X0, X1 = 70, 640                  # survey line start and end (x)
TRAVEL, HOLD, FADE = 60, 22, 8    # frames
MS = 70                           # ms per frame
ACROSS = np.linspace(-1, 1, 19)   # beams across the swath

RAMP = [(0.0, (253, 224, 71)), (0.35, (249, 115, 22)), (0.7, (192, 38, 211)), (1.0, (67, 56, 202))]
rng = np.random.default_rng(7)


def font(size, bold=False):
    name = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    for d in ("/usr/share/fonts/truetype/dejavu", "/Library/Fonts", "C:/Windows/Fonts"):
        try:
            return ImageFont.truetype(os.path.join(d, name), size * SS)
        except OSError:
            pass
    return ImageFont.load_default()


F_LAB, F_SMALL = font(13, True), font(11)


def seabed(x, t):
    """Screen y of the seabed at along-track x, across-track t in [-1, 1]."""
    return (262 + 34 * math.sin(x / 105.0) + 14 * math.sin(x / 33.0 + 1.3)
            + 9 * math.sin(x / 19.0 + 3 * t) + 16 * t * math.cos(x / 140.0))


def proj(x, t, y):
    return (x + t * OX) * SS, (y - t * OY) * SS


def depth_colour(y):
    f = min(1.0, max(0.0, (y - 205) / 115.0))
    for (a, ca), (b, cb) in zip(RAMP, RAMP[1:]):
        if f <= b:
            k = (f - a) / (b - a)
            return tuple(int(ca[i] + (cb[i] - ca[i]) * k) for i in range(3))
    return RAMP[-1][1]


def background():
    img = Image.new("RGB", (W * SS, H * SS), (244, 248, 251))
    top, bot = np.array([178, 222, 240]), np.array([10, 38, 70])
    px = np.zeros((H * SS - SURF * SS, W * SS, 3), np.uint8)
    for i in range(px.shape[0]):
        px[i, :] = (top + (bot - top) * (i / px.shape[0]) ** 0.8).astype(np.uint8)
    img.paste(Image.fromarray(px), (0, SURF * SS))
    d = ImageDraw.Draw(img)
    wave = [(x * SS, (SURF + 2.2 * math.sin(x / 14.0)) * SS) for x in range(0, W + 1, 4)]
    d.line(wave, fill=(120, 190, 220), width=2 * SS)
    # unscanned seabed: faint wireframe, and solid ground under the near edge
    for t in np.linspace(-1, 1, 7):
        d.line([proj(x, t, seabed(x, t)) for x in range(-90, W + 10, 6)], fill=(70, 110, 140), width=SS)
    near = [proj(x, -1, seabed(x, -1)) for x in range(-90, W + 90, 6)]
    d.polygon(near + [(W * SS + 90 * SS, H * SS), (-90 * SS, H * SS)], fill=(46, 40, 32))
    d.line(near, fill=(98, 84, 62), width=2 * SS)
    # small depth key
    kx, ky = W - 170, H - 26
    for i in range(120):
        d.line([((kx + i) * SS, ky * SS), ((kx + i) * SS, (ky + 8) * SS)], fill=depth_colour(205 + 115 * i / 119), width=SS)
    d.text(((kx - 6) * SS, (ky + 4) * SS), "shallow", font=F_SMALL, fill=(230, 236, 240), anchor="rm")
    d.text(((kx + 126) * SS, (ky + 4) * SS), "deep", font=F_SMALL, fill=(230, 236, 240), anchor="lm")
    return img


def draw_rov(d, x):
    s = SS
    y = ROV_Y
    d.rounded_rectangle([(x - 30) * s, (y - 13) * s, (x + 30) * s, (y + 11) * s], radius=6 * s,
                        fill=(242, 183, 5), outline=(40, 40, 46), width=2 * s)
    d.rectangle([(x - 22) * s, (y - 20) * s, (x + 14) * s, (y - 13) * s], fill=(60, 64, 72))   # float
    d.ellipse([(x + 20) * s, (y - 6) * s, (x + 30) * s, (y + 4) * s], fill=(210, 240, 255), outline=(40, 40, 46), width=s)
    for tx in (x - 36, x + 30):                                                                  # thrusters
        d.rounded_rectangle([tx * s, (y - 6) * s, (tx + 7) * s, (y + 5) * s], radius=2 * s, fill=(60, 64, 72))
    d.rectangle([(x - 6) * s, (y + 11) * s, (x + 6) * s, (y + 16) * s], fill=(25, 25, 30))     # sonar head


def frame(bg, cloud, x, ping, alpha=1.0, label=True):
    img = bg.copy()
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    r = 1.7 * SS
    for (px, py, c) in cloud:
        d.ellipse([px - r, py - r, px + r, py + r], fill=c + (int(255 * alpha),))
    if x is not None:
        src = (x * SS, (ROV_Y + 16) * SS)
        hits = [proj(x, t, seabed(x, t)) for t in ACROSS]
        d.polygon([src] + hits, fill=(120, 230, 255, 70))
        d.line([src, hits[0]], fill=(150, 235, 255, 160), width=SS)
        d.line([src, hits[-1]], fill=(150, 235, 255, 160), width=SS)
        f = (ping % 6) / 6.0                                   # outgoing ping front
        front = [(src[0] + (hx - src[0]) * f, src[1] + (hy - src[1]) * f) for hx, hy in hits]
        d.line(front, fill=(255, 255, 255, int(200 * (1 - f))), width=2 * SS)
        draw_rov(d, x)
        if label:
            d.text(((x + 44) * SS, (ROV_Y - 4) * SS), "ROV", font=F_LAB, fill=(20, 40, 60))
            hx, hy = hits[-1]
            d.text((hx + 8 * SS, hy - 22 * SS), "Sonar swath", font=F_LAB, fill=(225, 245, 255))
    if cloud and label:
        d.text((14 * SS, (H - 22) * SS), "Point cloud of the seabed", font=F_LAB, fill=(240, 244, 248), anchor="lm")
    img.paste(layer, (0, 0), layer)
    return img.resize((W, H), Image.LANCZOS)


def main():
    bg = background()
    cloud, frames = [], []
    for i in range(TRAVEL):
        x = X0 + (X1 - X0) * i / (TRAVEL - 1)
        for dx in (0.0, (X1 - X0) / (TRAVEL - 1) / 2):
            xs = x - dx
            for t in ACROSS:
                tj = t + rng.normal(0, 0.015)
                y = seabed(xs, tj) + rng.normal(0, 1.2)
                px, py = proj(xs, tj, y)
                cloud.append((px, py, depth_colour(y)))
        frames.append(frame(bg, cloud, x, i))
    for i in range(HOLD):
        frames.append(frame(bg, cloud, None, 0))
    for i in range(FADE):
        frames.append(frame(bg, cloud, None, 0, alpha=1 - (i + 1) / FADE, label=False))

    # one shared palette: 64 fixed depth colours, the rest from the frames
    ramp = [depth_colour(205 + 115 * i / 63) for i in range(64)]
    sample = Image.new("RGB", (W, H * 3))
    for k, f in enumerate((frames[0], frames[TRAVEL // 2], frames[TRAVEL + 2])):
        sample.paste(f, (0, H * k))
    rest = sample.quantize(colors=192, method=Image.Quantize.MEDIANCUT).getpalette()[:192 * 3]
    pal = Image.new("P", (1, 1))
    pal.putpalette([c for rgb in ramp for c in rgb] + rest)
    out = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in frames]
    durations = [MS] * TRAVEL + [MS] * HOLD + [MS] * FADE
    durations[TRAVEL + HOLD - 1] = 900
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    out[0].save(OUT, save_all=True, append_images=out[1:], duration=durations, loop=0, optimize=True, disposal=1)
    print(OUT, f"{os.path.getsize(OUT) / 1024:.0f} KB, {len(out)} frames")


if __name__ == "__main__":
    main()
