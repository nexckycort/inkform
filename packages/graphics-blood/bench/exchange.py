"""Each engine opens projects, PSD files and library records written by the other.
Usage: exchange.py RUST_DRIVER BLOOD_DRIVER FIXTURES WORK"""
import json, re, shutil, subprocess, sys
from pathlib import Path

from PIL import Image

drivers = dict(zip(("rust", "blood"), sys.argv[1:3]))
fixtures, work = map(Path, sys.argv[3:5])
turn = 0


def call(engine, root, op, **more):
    global turn
    turn += 1
    jobs, out = work / f"{turn}.tsv", work / f"{turn}"
    out.mkdir(parents=True)
    jobs.write_text(f"command\t0\t0\t{json.dumps({'op': op, **more}, ensure_ascii=False)}\n")
    subprocess.run([drivers[engine], "run", root, jobs, out], check=True, stdout=subprocess.DEVNULL)
    return json.loads((out / "0.json").read_text())


def layer(file, **more):
    return {"file": file, "x": 0, "y": 0, "scale": 1, "rotation": 0, "opacity": 1, "visible": True, **more}


def scene(*layers):
    return {"width": 1024, "height": 1536, "angle": [0, 0], "style": "original", "contrast": 0, "lights": [], "layers": list(layers)}


def pixels(path):
    return Image.open(path).convert("RGBA").tobytes()


def check(name, ok):
    print(f"{'ok  ' if ok else 'FAIL'} {name}")


shutil.rmtree(work, ignore_errors=True)
work.mkdir(parents=True)
psds = {}
for writer, reader in (("rust", "blood"), ("blood", "rust"), ("blood", "blood"), ("rust", "rust")):
    a, b = (work / f"{writer}-{reader}-{side}" for side in "ab")
    a.mkdir(), b.mkdir()
    for name, old in (("1.png", "aurora.png"), ("2.png", "ring.png"), ("3.png", "mask.png")):
        shutil.copy(fixtures / old, a / name)
    pair = f"{writer} -> {reader}"
    art = [scene(layer("1.png", name="Árbol 🌲"), layer("2.png", mask="3.png")), scene(layer("2.png", visible=False, opacity=0.4))]
    project = {"version": 5, "index": 1, "entries": [{"title": "Edit", "scene": s} for s in art]}
    packed = call(writer, a, "pack", data=project)
    shutil.copy(a / packed["name"], b / "incoming.inkform")
    manifest = call(reader, b, "inspect")
    check(f"{pair}: project manifest", manifest == project)
    copy = call(reader, b, "unpack", manifest=manifest)
    got = [l for e in copy["entries"] for l in e["scene"]["layers"]]
    want = [l for s in art for l in s["layers"]]
    check(f"{pair}: project images", all(pixels(b / g[k]) == pixels(a / w[k]) for g, w in zip(got, want) for k in ("file", "mask") if k in w))
    psd = call(writer, a, "exportPsd", scene=scene(layer("1.png", name="Árbol 🌲"), layer("2.png", name="Ring", visible=False, opacity=0.4)))
    psds[writer] = Path(psd["path"]).read_bytes()
    shutil.copy(psd["path"], b / "incoming.inkform")
    layers = call(reader, b, "importPsd")["layers"]
    check(f"{pair}: PSD layers", [(l["name"], l["visible"], round(l["opacity"], 2)) for l in layers] == [("Árbol 🌲", True, 1), ("Ring", False, 0.4)])
    details = {k: "" for k in ("contact", "notes", "flash", "appointment", "budget")} | {
        "name": "Rose", "client": "Test", "placement": "Back", "currency": "USD", "quote": "20.25", "deposit": "10"}
    saved = call(writer, a, "library", action="save", data=project, details=details)["item"]
    listed = call(reader, a, "library", action="list")
    check(f"{pair}: library list", listed["items"] == [saved] and listed["skipped"] == 0)
    signed = call(reader, a, "library", action="approve", id=saved["id"], signer="Test")["item"]
    opened = call(writer, a, "library", action="open", id=saved["id"])
    check(f"{pair}: library approval", opened["item"] == signed and opened["data"] == project)
    call(writer, a, "save", data=project)
    call(writer, a, "language", language="es")
    state = call(reader, a, "open")
    check(f"{pair}: autosave", state["data"] == project and state["language"] == "es")
check("PSD files are byte-identical", psds["rust"] == psds["blood"])
