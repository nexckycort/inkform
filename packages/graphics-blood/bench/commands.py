"""Writes command jobs on top of the artwork from fixtures.py. Needs Pillow. Usage: commands.py ROOT JOBS"""
import json, math, sys
from pathlib import Path
from PIL import Image

root, jobs = Path(sys.argv[1]).resolve(), Path(sys.argv[2])


def layer(file, **more):
    return {"file": file, "x": 0, "y": 0, "scale": 1, "rotation": 0, "opacity": 1, "visible": True, **more}


def scene(w, h, *layers, **more):
    return {"width": w, "height": h, "angle": [0, 0], "style": "original", "contrast": 0, "lights": [], "layers": list(layers), **more}


def photo(w, h):
    """A smooth scene with a round subject, so the networks have something to find."""
    im = Image.new("RGB", (w, h))
    px = im.load()
    for y in range(h):
        for x in range(w):
            u, v = x / w - 0.5, y / h - 0.52
            if u * u * 1.7 + v * v < 0.06:
                l = 1 - 2.2 * (u * u + v * v) - 0.25 * u
                px[x, y] = tuple(int(c * l) for c in (222, 167, 132))
            else:
                px[x, y] = int(60 + 90 * y / h), int(95 + 60 * math.sin(5 * x / w)), int(120 + 50 * v)
    return im


def limb(angle, offset, bend):
    sin, cos = math.sin(math.radians(angle)), math.cos(math.radians(angle))
    im = Image.new("RGBA", (420, 420))
    for y in range(420):
        for x in range(420):
            dx, dy = x - 210, y - 210
            v = dy * cos - dx * sin
            across = (dx * cos + dy * sin - offset - bend * v * v / 22500) / (76 - 0.17 * v)
            l = 0.62 + 0.38 * math.sqrt(max(0, 1 - across * across))
            im.putpixel((x, y), (29, 32, 38, 255) if abs(across) > 1 else (int(222 * l), int(167 * l), int(132 * l), 255))
    return im


for i, shape in enumerate(((0, 0, 0), (20, 8, 12), (65, 16, 18))):
    limb(*shape).save(root / f"{110 + i}.png")
big = photo(1400, 1000)
for turn in (1, 3, 6, 8):
    exif = Image.Exif()
    exif[0x112] = turn
    big.resize((700, 500)).save(root / f"photo-{turn}.jpg", quality=90, exif=exif, subsampling=0)
big.save(root / "photo-420.jpg", quality=85)
big.save(root / "photo.webp", lossless=True)
big.save(root / "101.png")
huge = Image.new("RGB", (5000, 3000))
huge.paste(big.resize((5000, 3000)))
huge.save(root / "huge.png", compress_level=1)
marks = Image.new("RGBA", (400, 300), (255, 255, 255, 255))
for cx, cy, r in ((80, 70, 30), (300, 80, 40), (200, 220, 25)):
    for y in range(cy - r, cy + r):
        for x in range(cx - r, cx + r):
            if (x - cx) ** 2 + (y - cy) ** 2 < r * r:
                marks.putpixel((x, y), (20, 24, 40, 255))
marks.save(root / "102.png")
text = Image.new("RGBA", (300, 80))
for x in range(20, 280):
    for y in range(25, 55):
        if (x // 20) % 2:
            text.putpixel((x, y), (10, 20, 30, 255 if y % 9 else 120))
text.save(root / "text.png")

cases = {}


def run(name, op, **more):
    cases[name] = {"op": op, **more}


flash = scene(400, 300, layer("102.png"))
pic = scene(700, 500, layer("101.png"))
aurora = scene(1024, 1536, layer("aurora.png"))
line = [{"size": 0.05, "points": [[0.2, 0.3], [0.5, 0.45], [0.8, 0.35]], "pressures": [0.4, 1, 0.7], "restore": False}]
dot = [{"size": 0.2, "points": [[0.5, 0.5]], "restore": False}]
run("open", "open")
for name in ("photo-1.jpg", "photo-3.jpg", "photo-6.jpg", "photo-8.jpg", "photo-420.jpg", "photo.webp", "aurora.png", "huge.png"):
    run(f"import-{name}", "import", path=str(root / name))
run("import-missing", "import", path=str(root / "none.png"))
for name, curve, warp in (("flat", 0, 0), ("arch", 0.6, -0.4), ("bulge", -0.5, 0.9)):
    run(f"lettering-{name}", "lettering", path=str(root / "text.png"), curve=curve, warp=warp, preview=False)
for tip in ("Pen", "Pencil", "Shade"):
    run(f"paint-{tip}", "brush", scene=aurora, action="paint", strokes=line, color="#1A2b3C", tip=tip, opacity=0.8)
run("paint-tilt", "brush", scene={**aurora, "angle": [0.3, 0.2]}, action="paint", strokes=line, color="#000000", tip="Pen")
placed = scene(1024, 1536, layer("aurora.png", x=0.1, rotation=15, scale=0.8, flip=True, wrap={"curve": 0.6, "taper": 0.2, "bend": 0.1, "dome": 0}))
run("mask", "brush", scene=aurora, action="mask", index=0, strokes=line)
run("mask-placed", "brush", scene=placed, action="mask", index=0, strokes=line)
run("keep", "brush", scene=flash, action="keep", index=0, strokes=[{"size": 0.05, "points": [[0.2, 0.23]], "restore": False}], tolerance=0.4)
run("background", "brush", scene=flash, action="background", index=0, strokes=[], tolerance=0.3)
run("fill-photo", "brush", scene=pic, action="fill", index=0, strokes=[{"size": 0.06, "points": [[0.2, 0.2], [0.3, 0.3]], "restore": False}])
run("fill-aurora", "brush", scene=aurora, action="fill", index=0, strokes=dot)
run("subject", "brush", scene=pic, action="subject", index=0, strokes=[])
run("isolate", "isolate", scene=pic, index=0)
run("isolate-fill", "isolate", scene=pic, index=0, fill=True)
run("elements", "elements", scene=flash, index=0)
run("skin-mask", "skinMask", scene=scene(700, 500, layer("101.png"), layer("ring.png")), index=1)
run("fit-blank", "fitWrap", scene=scene(420, 420, layer("limb.png"), layer("ring.png", scale=0.4)), index=1)
for i in range(3):
    run(f"fit-{i}", "fitWrap", scene=scene(420, 420, layer(f"{110 + i}.png"), layer("ring.png", scale=0.4)), index=1)
run("presets", "brushPresets")
run("upscale", "upscale", scene=flash)
run("split", "split", scene=aurora)
run("cut", "cut", scene=aurora, strokes=line)
run("erase", "erase", scene=aurora, strokes=dot)
run("bounds", "bounds", scene=flash)
run("snapshot", "snapshot", scene=aurora)
run("export", "export", scene=aurora)
run("export-ink", "export", scene=flash, transparent=True, inkOnly=True)
run("export-body", "export", scene=flash, bodyPreview=True)
run("turntable", "turntable", scene=flash)
page = {"paper": "A4", "axis": "width", "millimeters": 150, "mirror": False}
stencil = {"detail": 0.6, "weight": 0.5, "shade": 0.6, "preserve": 0.4, "subject": "General", "pattern": "Solid"}
traced = {**aurora, "style": "transfer", "stencil": stencil}
for name, spec in {"small": page, "tiles": {**page, "millimeters": 480, "mirror": True}, "proofs": {**page, "millimeters": 60, "proofs": True},
                   "crop": {**page, "crop": {"x": 100, "y": 200, "width": 300, "height": 500}, "paper": "Letter"}}.items():
    run(f"layout-{name}", "layout", scene=aurora, print=spec)
    run(f"pdf-{name}", "export", scene=aurora, print=spec)
run("pdf-thermal", "export", scene=traced, print={**page, "thermal": 203})
run("pdf-separate", "export", scene=traced, print={**page, "separate": True, "strokeMm": 0.5})
run("svg", "export", scene={**traced, "stencil": {**stencil, "shade": 0}}, print={**page, "format": "svg", "mirror": True})
run("psd", "exportPsd", scene=scene(400, 300, layer("102.png", name="Círculos"), layer("ring.png", name="Ring", opacity=0.5, visible=False)))
run("timelapse", "timelapse", frames=[flash, scene(300, 400, layer("ring.png")), aurora])
run("unknown", "nope", scene=flash)
run("reference", "export", scene=scene(400, 300, layer("102.png", reference=True)))

jobs.write_text("".join(f"command\t0\t0\t{json.dumps(r, separators=(',', ':'), ensure_ascii=False)}\n" for r in cases.values()))
jobs.with_suffix(".names").write_text("\n".join(cases))
