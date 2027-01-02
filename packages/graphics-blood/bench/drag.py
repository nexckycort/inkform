"""Writes 20 positions of one of two lamps, for a gesture and for the settled preview. Usage: drag.py JOBS"""
import json, sys
from pathlib import Path

jobs, names = [], []
for target in ("scene", "layer"):
    for w, h, draft in ((307, 460, True), (720, 1080, False)):
        for i in range(20):
            lights = [{"x": -0.9 + 1.8 * i / 19, "y": -0.33, "z": 0.36, "power": 0.94, "color": [0.2, 0.9, 0.83]},
                      {"x": 0.91, "y": 0.16, "z": 0.38, "power": 0.92, "color": [1, 0.7, 0.33]}]
            layer = {"file": "aurora.png", "x": 0, "y": 0, "scale": 1, "rotation": 0, "opacity": 1, "visible": True,
                     **({"lights": lights} if target == "layer" else {})}
            scene = {"width": 1024, "height": 1536, "angle": [0, 0], "style": "original", "contrast": 0,
                     "lights": lights if target == "scene" else [], "layers": [layer]}
            jobs.append(f"draw\t{w}\t{h}\t{json.dumps({'scene': scene, 'w': w, 'h': h, 'draft': draft}, separators=(',', ':'))}\n")
            names.append(f"{target}-{'drag' if draft else 'settled'}-{i}")
Path(sys.argv[1]).write_text("".join(jobs))
Path(sys.argv[1]).with_suffix(".names").write_text("\n".join(names))
