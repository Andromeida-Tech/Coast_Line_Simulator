#!/usr/bin/env python3
"""Make the preview picture for one video tutorial: one frame of the MP4,
with a play button and the clip length on it, saved as a small JPEG.

GitHub does not play repository MP4 files inside a Markdown page, so the
guides show this picture and link it to the MP4.

    python3 dev/docs-video-thumb.py docs/videos/v2-setup.mp4 docs/videos/v2-setup.jpg 0.7 960
      (input MP4, output JPEG, position in the clip 0-1, output width in px)
"""
import os, subprocess, sys, tempfile
from PIL import Image, ImageDraw, ImageFont


def font(size):
    for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/Library/Fonts/Arial Bold.ttf", "C:/Windows/Fonts/arialbd.ttf"):
        try:
            return ImageFont.truetype(p, size)
        except OSError:
            pass
    return ImageFont.load_default()


def main(src, out, pos, width):
    dur = float(subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", src]).decode().strip())
    with tempfile.TemporaryDirectory() as tmp:
        frame = os.path.join(tmp, "f.png")
        subprocess.check_call(["ffmpeg", "-v", "error", "-y", "-ss", f"{dur * pos:.2f}", "-i", src, "-frames:v", "1", frame])
        img = Image.open(frame).convert("RGB")
    img = img.resize((width, round(img.height * width / img.width)), Image.LANCZOS)

    # darken a little, so the play button reads on light screens
    img = Image.blend(img, Image.new("RGB", img.size, (8, 20, 40)), 0.18)
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    w, h = img.size
    r = max(28, round(min(w, h) * 0.085))
    cx, cy = w // 2, h // 2
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(10, 25, 60, 205), outline=(255, 255, 255, 235), width=max(2, r // 12))
    t = r * 0.42
    d.polygon([(cx - t * 0.75, cy - t), (cx - t * 0.75, cy + t), (cx + t * 1.05, cy)], fill=(255, 255, 255, 250))

    label = f"\u25B6 {int(dur // 60)}:{int(round(dur % 60)):02d}"
    f = font(max(12, round(r * 0.42)))
    tw = d.textlength(label, font=f)
    pad = round(r * 0.22)
    bx1, by1 = w - pad, h - pad
    bx0, by0 = bx1 - tw - 2 * pad, by1 - f.size - 2 * pad
    d.rounded_rectangle([bx0, by0, bx1, by1], radius=pad, fill=(10, 25, 60, 215))
    d.text((bx0 + pad, by0 + pad), label, font=f, fill=(255, 255, 255, 255))

    img.paste(layer, (0, 0), layer)
    img.save(out, "JPEG", quality=80, optimize=True, progressive=True)
    print(f"{out}  {os.path.getsize(out) // 1024} KB")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], float(sys.argv[3]), int(sys.argv[4]))
