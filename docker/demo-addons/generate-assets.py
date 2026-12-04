"""Render the original demo artwork with Pillow and the demo MP4 with FFmpeg."""

import json
import math
from pathlib import Path
import random
import subprocess
import tempfile

from PIL import Image, ImageColor, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "assets"
PALETTES = [
    ("102537", "267679", "e6ba63"), ("301939", "a44155", "f4a278"),
    ("121e3e", "465eaa", "f0cf88"), ("222b2e", "7a604a", "efd29c"),
    ("282544", "7175ac", "f9b4bd"), ("29352e", "59764d", "e8bb76"),
    ("1b233d", "5c4c8b", "b6d9ff"), ("263354", "2c75a0", "9ee4d9"),
    ("311d28", "8c3843", "f2ca73"), ("2c303d", "b96446", "ffd1a1"),
    ("2a3147", "825cb0", "e0e1a6"), ("292b30", "777780", "f7a78a"),
]


def color(hex_value):
    return ImageColor.getrgb(f"#{hex_value}")


def mix(first, second, amount):
    return tuple(round(a + (b - a) * amount) for a, b in zip(first, second))


def font(size):
    for name in ("DejaVuSans-Bold.ttf", "arialbd.ttf", "Arial Bold.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    raise RuntimeError("Install DejaVu Sans or Arial to regenerate demo artwork")


def gradient(width, height, dark, middle):
    tile = Image.new("RGB", (64, 64))
    tile.putdata([
        mix(dark, middle, max(0, 1 - math.hypot((x - 42) / 56, (y - 22) / 54)))
        for y in range(64) for x in range(64)
    ])
    return tile.resize((width, height), Image.Resampling.BICUBIC)


def landscape(draw, width, height, focus_x, rng, dark, middle, highlight):
    for layer in range(5):
        floor = height * (0.54 + layer * 0.067)
        land = [(0, height), (0, floor)]
        land += [(width * step / 11, floor - rng.uniform(0.01, 0.16) * height) for step in range(1, 11)]
        land += [(width, floor), (width, height)]
        draw.polygon(land, fill=mix(middle, dark, 0.38 + layer * 0.13))

    for step in range(7):
        y = height * (0.55 + step * 0.027)
        span = width * (0.05 + step * 0.025)
        draw.line((focus_x - span, y, focus_x + span, y), fill=mix(dark, highlight, 0.46 - step * 0.037), width=2)


def artwork(title, category, index, poster):
    width, height = (360, 540) if poster else (1024, 576)
    dark, middle, light = map(color, PALETTES[(index + category * 4) % len(PALETTES)])
    rng = random.Random(title["slug"])
    image = gradient(width, height, dark, middle)
    draw = ImageDraw.Draw(image)
    focus_x = width * (0.52 + rng.uniform(-0.16, 0.19)) if poster else width * 0.69
    focus_y = height * (0.32 if poster else 0.38)
    scale = min(width, height)
    radius = scale * rng.uniform(0.14, 0.22)

    for _ in range(155):
        x = rng.randrange(width)
        y = rng.randrange(round(height * 0.65))
        sparkle = rng.choices((1, 2, 4), (80, 17, 3))[0]
        draw.ellipse((x, y, x + sparkle, y + sparkle), fill=mix(middle, light, rng.uniform(0.18, 0.72)))

    for ring in range(4, 0, -1):
        halo = radius * (1 + ring * 0.23)
        draw.ellipse((focus_x - halo, focus_y - halo, focus_x + halo, focus_y + halo), outline=mix(middle, light, 0.43), width=1)

    motif = (index + category) % 4
    if motif == 0:
        draw.ellipse((focus_x - radius, focus_y - radius, focus_x + radius, focus_y + radius), fill=light)
        for stripe in range(5):
            y = focus_y + radius * (0.19 + stripe * 0.15)
            half_width = math.sqrt(max(0, radius**2 - (y - focus_y) ** 2))
            draw.line((focus_x - half_width, y, focus_x + half_width, y), fill=mix(middle, light, 0.3), width=3)
    elif motif == 1:
        for angle in range(0, 360, 45):
            theta = math.radians(angle + 23)
            x = focus_x + radius * math.cos(theta)
            y = focus_y + radius * math.sin(theta)
            draw.line((focus_x, focus_y, x, y), fill=light, width=3)
        draw.ellipse((focus_x - radius / 3, focus_y - radius / 3, focus_x + radius / 3, focus_y + radius / 3), fill=light)
    elif motif == 2:
        for offset in (1, 0.72, 0.43):
            r = radius * offset
            draw.polygon([(focus_x, focus_y - r), (focus_x + r, focus_y), (focus_x, focus_y + r), (focus_x - r, focus_y)],
                         fill=mix(middle, light, 0.88 - offset * 0.47), outline=light, width=2)
    else:
        for column in range(7):
            x = focus_x + (column - 3) * radius * 0.25
            half_height = radius * (1 - abs(column - 3) * 0.15)
            draw.rounded_rectangle((x - 4, focus_y - half_height, x + 4, focus_y + half_height), radius=4, fill=light)

    landscape(draw, width, height, focus_x, rng, dark, middle, light)
    if poster:
        poster_title(draw, title["name"], width, height, light)
    return image


def poster_title(draw, text, width, height, accent):
    title_font = font(34)
    lines = []
    line = ""
    for word in text.split():
        candidate = f"{line} {word}".strip()
        if line and draw.textlength(candidate, font=title_font) > width - 48:
            lines.append(line)
            line = word
        else:
            line = candidate
    lines.append(line)
    top = height - 40 - 37 * len(lines)
    draw.line((24, top - 15, 59, top - 15), fill=accent, width=3)
    for index, line in enumerate(lines):
        draw.text((24, top + index * 37), line, font=title_font, fill="#fff5e6", anchor="lt")


def render_clip(title):
    image = artwork(title, 0, 0, False).resize((1600, 900), Image.Resampling.LANCZOS)
    draw = ImageDraw.Draw(image)
    draw.text((110, 630), "Demo Studio", font=font(86), fill="#fff5e6", anchor="lt")
    draw.text((114, 730), "Original dmdl test clip", font=font(36), fill="#e6ba63", anchor="lt")
    with tempfile.TemporaryDirectory() as folder:
        still = Path(folder) / "frame.png"
        image.save(still)
        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(still),
            "-vf", "zoompan=z=1+on/3300:x=iw/2-iw/zoom/2:y=ih/2-ih/zoom/2:d=480:s=1280x720:fps=24,fade=t=in:d=1,fade=t=out:st=19:d=1",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-b:v", "1300k", "-minrate", "1300k",
            "-maxrate", "1300k", "-bufsize", "2600k", "-x264-params", "nal-hrd=cbr",
            "-movflags", "+faststart", "-an", str(ASSETS / "demo-clip.mp4"),
        ], check=True)


def main():
    catalog = json.loads((ROOT / "catalog.json").read_text(encoding="utf-8"))
    directory = ASSETS / "artwork"
    directory.mkdir(parents=True, exist_ok=True)
    for category, entries in enumerate(catalog.values()):
        for index, title in enumerate(entries):
            for suffix, poster in (("poster", True), ("background", False)):
                output = directory / f"{title['slug']}-{suffix}.webp"
                artwork(title, category, index, poster).save(output, quality=84, method=6)
    render_clip(catalog["movie"][0])


if __name__ == "__main__":
    main()
