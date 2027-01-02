"""Writes the artwork and the job file both drivers read. Usage: fixtures.py REPO ROOT JOBS"""
import json, math, random, shutil, struct, sys, zlib
from pathlib import Path

repo, root, jobs = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
root.mkdir(parents=True, exist_ok=True)


def png(name, w, h, pixel):
    rows = b"".join(b"\0" + b"".join(bytes(pixel(x, y)) for x in range(w)) for y in range(h))
    chunk = lambda k, d: struct.pack(">I", len(d)) + k + d + struct.pack(">I", zlib.crc32(k + d))
    head = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", zlib.compress(rows, 1)) + chunk(b"IEND", b"")
    (root / name).write_bytes(data)


def limb(x, y):
    c, s = math.cos(math.radians(20)), math.sin(math.radians(20))
    dx, dy = x - 210, y - 210
    u, v = dx * c + dy * s - 8, -dx * s + dy * c
    a = (u - 12 * v * v / 22500) / (76 - 0.17 * v)
    if abs(a) > 1:
        return 29, 32, 38, 255
    l = 0.62 + 0.38 * math.sqrt(1 - a * a)
    if abs(u) < 14 and abs(v) < 40:
        return 30, 28, 33, 255
    return int(222 * l), int(167 * l), int(132 * l), 255


def drawing(x, y):
    ring = abs(math.hypot(x - 150, y - 100) - 60) < 4
    return (0, 0, 0, 255) if ring else (255, 255, 255, 0 if y < 20 else 255)


rng = random.Random(7)
noise = [[rng.randrange(256) for _ in range(4)] for _ in range(97)]
shutil.copy(repo / "apps/mobile/assets/aurora.png", root / "aurora.png")
png("limb.png", 420, 420, limb)
png("ring.png", 300, 200, drawing)
png("noise.png", 211, 137, lambda x, y: noise[(x * 31 + y * 17) % 97])
png("mask.png", 150, 100, lambda x, y: [min(255, x * 2)] * 3 + [255])
png("grey.png", 120, 120, lambda x, y: (128, 128, 128, 255))


def layer(file, **more):
    return {"file": file, "x": 0, "y": 0, "scale": 1, "rotation": 0, "opacity": 1, "visible": True, **more}


def scene(w, h, *layers, **more):
    return {"width": w, "height": h, "angle": [0, 0], "style": "original", "contrast": 0, "lights": [], "layers": list(layers), **more}


grade = {"temperature": 0.9, "tint": 0.1, "saturation": 0.4, "hue": 0.2, "exposure": 0.3, "contrast": 0.2,
         "master": [0.2, 0.5, 0.8], "red": [0.25, 0.7, 0.75], "green": [0.25, 0.5, 0.75], "blue": [0.3, 0.5, 0.75]}
wrap = {"curve": 0.7, "taper": 0.3, "bend": 0.4, "dome": 0.3, "joint": 0.3, "pivot": 0.2, "texture": 0.5, "age": 0.4,
        "occlusion": 0.6, "skin": 0.8, "cover": 0.7, "mesh": [[0.1, 0], [0, 0.2], [0, 0], [0, 0], [0.3, -0.2], [0, 0], [0, 0], [-0.2, 0], [0, 0.1]]}
lamps = [{"x": -0.5, "y": 0.2, "z": 0.3, "power": 0.9, "color": [0.4, 1, 0.8]}, {"x": 0.8, "y": -0.3, "power": 0.5, "color": [1, 0.6, 0.3]}]
aurora = layer("aurora.png")
skin = layer("limb.png")
cases = {}


def draw(name, s, w, h, draft=False):
    cases[name] = ("draw", w, h, {"scene": s, "w": w, "h": h, "draft": draft})


draw("plain-full", scene(1024, 1536, aurora), 1024, 1536)
draw("plain-draft", scene(1024, 1536, aurora), 307, 460, True)
draw("plain-small", scene(1024, 1536, aurora), 307, 460)
draw("grade-mask", scene(600, 400, layer("ring.png", grade=grade, mask="mask.png", opacity=0.7)), 600, 400)
draw("tilt", scene(1024, 1536, layer("aurora.png", rotation=18, flip=True, scale=0.8, x=0.1), angle=[0.3, -0.35]), 512, 768)
draw("noise-alpha", scene(422, 274, aurora, layer("noise.png", rotation=7)), 422, 274)
draw("noise-overlay", scene(211, 137, layer("noise.png"), layer("noise.png")), 211, 137)
for mode in ["Multiply", "Screen", "Overlay", "Soft light", "Darken", "Lighten"]:
    draw(f"blend-{mode}", scene(300, 300, aurora, layer("noise.png", blend=mode, opacity=0.8)), 300, 300)
for name, keys in {"curve": ["curve"], "shape": ["curve", "taper", "bend", "dome", "joint", "pivot"], "mesh": ["mesh", "curve"],
                   "tint": ["texture", "age", "occlusion"], "cover": ["skin", "cover"], "all": list(wrap)}.items():
    w = {"curve": 0, "taper": 0, "bend": 0, "dome": 0, **{k: wrap[k] for k in keys}}
    draw(f"wrap-{name}", scene(420, 420, skin, layer("ring.png", ink=True, wrap=w, scale=0.6, rotation=20)), 420, 420)
for style in ["graphite", "noir", "stencil"]:
    draw(f"style-{style}", scene(1024, 1536, aurora, style=style, contrast=0.2), 512, 768)
for subject in ["General", "Portrait", "Flower", "Animal", "Sculpture", "Drawing"]:
    st = {"detail": 0.6, "weight": 0.5, "shade": 0.6, "preserve": 0.4, "subject": subject, "pattern": "Solid"}
    draw(f"transfer-{subject}", scene(1024, 1536, aurora, style="transfer", stencil=st), 1024, 1536)
for pattern in ["Dash", "Dot"]:
    st = {"detail": 0.6, "weight": 0.3, "shade": 0, "pattern": pattern, "spacing": 0.5}
    draw(f"transfer-{pattern}", scene(1024, 1536, aurora, style="transfer", stencil=st), 512, 768)
draw("light-flat", scene(120, 120, layer("grey.png"), lights=lamps), 120, 120, True)
draw("light-layer-flat", scene(120, 120, layer("grey.png", lights=lamps, scale=0.8, rotation=30)), 120, 120)
draw("light-draft", scene(1024, 1536, aurora, lights=lamps), 307, 460, True)
draw("light-full", scene(1024, 1536, aurora, lights=lamps, contrast=0.1), 1024, 1536)
draw("light-layer", scene(1024, 1536, layer("aurora.png", lights=lamps), backdrop=False), 512, 768)
body = {"rings": [[0, 0.12, 0.12, 0], [0.25, 0.16, 0.14, 0], [0.5, 0.3, 0.2, 0.02], [0.75, 0.26, 0.2, 0], [1, 0.3, 0.2, 0]],
        "image": "ring.png", "rotation": 33, "around": 10, "coverage": 0.4, "height": 0.5, "vertical": 0.5, "opacity": 0.9,
        "skin": [200, 150, 120], "backdrop": [9, 9, 9]}
cases["body"] = ("draw", 400, 400, {"w": 400, "h": 400, "body": body})

jobs.write_text("".join(f"{k}\t{w}\t{h}\t{json.dumps(r, separators=(',', ':'))}\n" for k, w, h, r in cases.values()))
jobs.with_suffix(".names").write_text("\n".join(cases))
