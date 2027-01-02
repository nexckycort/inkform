"""Compares what both drivers wrote. Usage: parity.py JOBS RUST_OUT BLOOD_OUT"""
import json, sys
from pathlib import Path

jobs, rust, blood = map(Path, sys.argv[1:4])
names = jobs.with_suffix(".names").read_text().split("\n")
for i, name in enumerate(names):
    a, b = ((d / f"{i}.json").read_text() for d in (rust, blood))
    raw = rust / f"{i}.raw"
    if not raw.exists():
        print(f"{name:24} {'same' if json.loads(a) == json.loads(b) else 'DIFFERENT'}")
        continue
    if a != b:
        print(f"{name:24} rust={a[:60]} blood={b[:90]}")
        continue
    x, y = raw.read_bytes(), (blood / f"{i}.raw").read_bytes()
    if x == y:
        print(f"{name:24} identical")
        continue
    gaps = [abs(p - q) for p, q in zip(x, y) if p != q]
    print(f"{name:24} {len(gaps) / len(x):9.4%} of bytes differ, max {max(gaps)}, over one {sum(g > 1 for g in gaps)}")
