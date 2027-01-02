"""Compares the answers and files of two command runs. Needs Pillow. Usage: command_parity.py JOBS RUST_OUT RUST_ROOT BLOOD_OUT BLOOD_ROOT"""
import json, re, sys, zlib
from pathlib import Path
from PIL import Image, ImageSequence

Image.MAX_IMAGE_PIXELS = None
jobs, rust_out, rust_root, blood_out, blood_root = map(Path, sys.argv[1:6])
FILE = re.compile(r"\.(png|pdf|svg|psd|inkform)$")


def pixels(a, b):
    ia, ib = Image.open(a), Image.open(b)
    if ia.size != ib.size:
        return f"{ia.size} vs {ib.size}"
    # Blood's encoder drops an opaque alpha channel. The decoded image is the same.
    notes = []
    for fa, fb in zip(ImageSequence.Iterator(ia), ImageSequence.Iterator(ib)):
        x, y = fa.convert("RGBA").tobytes(), fb.convert("RGBA").tobytes()
        gaps = [abs(p - q) for p, q in zip(x, y) if p != q]
        if gaps:
            notes.append(f"{len(gaps) / len(x):.4%} max {max(gaps)}")
    return "; ".join(notes)


def pdf(path):
    data = path.read_bytes()
    streams = []
    for m in re.finditer(rb"stream\r?\n", data):
        if data[m.start() - 3:m.start()] == b"end":
            continue
        head = data[data.rfind(b"obj", 0, m.start()):m.start()]
        size = int(re.search(rb"/Length (\d+)", head)[1])
        body = data[m.end():m.end() + size]
        streams.append(zlib.decompress(body) if b"FlateDecode" in head else
                       [round(float(t), 3) if re.fullmatch(rb"-?[\d.]+", t) else t for t in body.split()])
    return streams, re.findall(rb"/MediaBox ?\[([^\]]*)\]", data)


def files(a, b):
    kind = a.suffix
    if kind == ".png":
        return pixels(a, b)
    if kind == ".pdf":
        x, y = pdf(a), pdf(b)
        if len(x[0]) != len(y[0]):
            return f"{len(x[0])} vs {len(y[0])} streams"
        return ", ".join(f"stream {i}" for i, (p, q) in enumerate(zip(x[0], y[0])) if p != q)
    if a.read_bytes() == b.read_bytes():
        return ""
    x, y = a.read_bytes(), b.read_bytes()
    return f"bytes differ: {len(x)} vs {len(y)}, {sum(p != q for p, q in zip(x, y))} changed"


def walk(a, b, where=""):
    if isinstance(a, dict) and isinstance(b, dict):
        if a.keys() != b.keys():
            return [f"{where} keys {sorted(a)} vs {sorted(b)}"]
        return [n for k in a for n in walk(a[k], b[k], f"{where}.{k}")]
    if isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            return [f"{where} {len(a)} vs {len(b)} items"]
        return [n for i, (x, y) in enumerate(zip(a, b)) for n in walk(x, y, f"{where}[{i}]")]
    if isinstance(a, str) and isinstance(b, str) and FILE.search(a) and FILE.search(b):
        pa, pb = rust_root / Path(a).name, blood_root / Path(b).name
        note = files(pa, pb)
        small = [p.with_name(p.stem + ".preview.png") for p in (pa, pb)]
        if small[0].exists() != small[1].exists():
            note += " preview missing"
        elif small[0].exists():
            note += pixels(*small)
        return [f"{where} {note}"] if note else []
    if isinstance(a, float) and isinstance(b, (int, float)) and abs(a - b) <= 1e-5 * max(1, abs(a)):
        return []
    return [] if a == b or where == ".root" else [f"{where} {a!r} vs {b!r}"]


for i, name in enumerate(jobs.with_suffix(".names").read_text().split("\n")):
    a, b = (json.loads((d / f"{i}.json").read_text()) for d in (rust_out, blood_out))
    if isinstance(a, dict) and "error" in a:
        same = isinstance(b, dict) and "error" in b
        print(f"{name:22} {'both fail: ' + a['error'][:60] if same else 'DIFFERENT ' + str(b)[:80]}" + (f" | {b['error'][:60]}" if same and a != b else ""))
        continue
    notes = walk(a, b)
    print(f"{name:22} {'same' if not notes else ' | '.join(notes)[:230]}")
