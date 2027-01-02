"""Runs the drivers in turns on one job file and prints one JSON report.
Usage: compare.py ROOT JOBS ROUNDS REPS CPUS OUT NAME=DRIVER..."""
import json, os, shutil, statistics, subprocess, sys
from pathlib import Path

root, jobs, rounds, reps, cpus, out = sys.argv[1:7]
drivers = dict(d.split("=", 1) for d in sys.argv[7:])
names = Path(jobs).with_suffix(".names").read_text().split("\n")
times = {d: {n: [] for n in names} for d in drivers}
memory = {d: 0 for d in drivers}


def spread(values):
    values = sorted(values)
    return {"median": statistics.median(values), "p95": values[min(len(values) - 1, int(0.95 * len(values)))], "samples": len(values)}


order = list(drivers)
for turn in range(int(rounds)):
    for name in order[turn % len(order):] + order[:turn % len(order)]:
        # Commands write files, so every run starts from a fresh copy of the project folder.
        work = Path(out).with_suffix(".root")
        shutil.rmtree(work, ignore_errors=True)
        shutil.copytree(root, work)
        text = Path(jobs).read_text().replace(str(Path(root).resolve()), str(work.resolve()))
        Path(out).with_suffix(".tsv").write_text(text)
        done = subprocess.run(["taskset", "-c", cpus, drivers[name], "bench", work, Path(out).with_suffix(".tsv"), str(int(reps) + 1)],
                              check=True, capture_output=True, text=True, env=os.environ)
        for line in done.stdout.splitlines():
            part = line.split()
            if part[0] == "rss":
                memory[name] = max(memory[name], int(part[1]))
            elif part[0] != "0":  # the first repetition warms the caches
                times[name][names[int(part[1])]].append(int(part[2]) / 1e6)
        shutil.rmtree(work)
report = {d: {"peak_mb": memory[d] / 1e6, "jobs": {n: spread(v) for n, v in times[d].items()}} for d in drivers}
Path(out).write_text(json.dumps(report, indent=1))
base = order[0]
for d in order:
    ratio = statistics.geometric_mean(report[d]["jobs"][n]["median"] / report[base]["jobs"][n]["median"] for n in names)
    total = sum(j["median"] for j in report[d]["jobs"].values())
    print(f"{d:14} sum of medians {total:9.1f} ms  geometric mean vs {base} {ratio:5.2f}  peak {memory[d] / 1e6:6.1f} MB")
