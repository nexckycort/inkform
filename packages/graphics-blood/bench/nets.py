"""Times each network alone and compares its output. Usage: nets.py MODELS WORK CPUS NAME=DRIVER..."""
import array, json, math, random, statistics, subprocess, sys
from pathlib import Path

models, work, cpus = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
drivers = dict(d.split("=", 1) for d in sys.argv[4:])
work.mkdir(parents=True, exist_ok=True)
random.seed(3)
MEAN, SCALE = (0.485, 0.456, 0.406), (0.229, 0.224, 0.225)


def pixel(c, y, x, h, w):
    if (x / w - 0.5) ** 2 + (y / h - 0.55) ** 2 < 0.08:
        return (0.85, 0.62, 0.5)[c] + 0.04 * math.sin(20 * x / w)
    return 0.5 + 0.3 * math.sin(6 * x / w + c) + 0.15 * math.cos(9 * y / h - c) + 0.05 * random.random()


def planes(h, w):
    return [(pixel(c, y, x, h, w) - MEAN[c]) / SCALE[c] for c in range(3) for y in range(h) for x in range(w)]


nets = {
    "skin": ("1,256,256,3", [pixel(c, y, x, 256, 256) * 2 - 1 for y in range(256) for x in range(256) for c in range(3)]),
    "u2netp": ("1,3,192,192", planes(192, 192)),
    "depth-anything-v2-small": ("1,3,294,392", planes(294, 392)),
}
report = {n: {d: {"load": [], "run": [], "peak_mb": 0} for d in drivers} for n in nets}
for name, (_, data) in nets.items():
    (work / f"{name}.f32").write_bytes(array.array("f", data).tobytes())
for turn in range(3):
    for d in list(drivers)[:: -1 if turn % 2 else 1]:
        for name, (shape, _) in nets.items():
            done = subprocess.run(["taskset", "-c", cpus, drivers[d], "net", models / f"{name}.onnx", shape, work / f"{name}.f32", "7", work / f"{name}.{d}"],
                                  check=True, capture_output=True, text=True)
            lines = [line.split() for line in done.stdout.splitlines()]
            row = report[name][d]
            row["load"] += [int(p[1]) / 1e6 for p in lines if p[0] == "load"][1:]
            row["run"] += [int(p[3]) / 1e6 for p in lines if p[0] == "load"][1:]
            row["peak_mb"] = max(row["peak_mb"], *(int(p[1]) / 1e6 for p in lines if p[0] == "rss"))
first = next(iter(drivers))
for name in nets:
    base = array.array("f", (work / f"{name}.{first}").read_bytes())
    for d in drivers:
        row = report[name][d]
        run = sorted(row["run"])
        out = array.array("f", (work / f"{name}.{d}").read_bytes())
        print(f"{name:26} {d:8} load {statistics.median(row['load']):6.1f}  run {statistics.median(run):6.1f}  p95 {run[int(0.95 * len(run))]:6.1f} ms"
              f"  peak {row['peak_mb']:6.1f} MB  max difference {max(abs(a - b) for a, b in zip(base, out)):.1e}")
(work / "nets.json").write_text(json.dumps(report))
