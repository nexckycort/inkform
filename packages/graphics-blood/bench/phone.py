"""Runs arm64 drivers in turns on a connected Android phone. Everything stays in one temporary folder there.
The folder holds the drivers, `models`, `base` with the project files, and the job files.
Usage: phone.py SERIAL FOLDER JOBS ROUNDS REPS CPU_MASK OUT DRIVER..."""
import json, statistics, subprocess, sys
from pathlib import Path

serial, folder, jobs, rounds, reps, mask, out = sys.argv[1:8]
drivers = sys.argv[8:]
names = Path(jobs).with_suffix(".names").read_text().split("\n")
times = {d: {n: [] for n in names} for d in drivers}
memory, heat = {d: 0 for d in drivers}, []


def shell(command):
    return subprocess.run(["adb", "-s", serial, "shell", command], check=True, capture_output=True, text=True).stdout


def warmth():
    return int(shell("dumpsys battery | grep temperature").split()[-1]) / 10


for turn in range(int(rounds)):
    for d in drivers[:: -1 if turn % 2 else 1]:
        heat.append(warmth())
        text = shell(f"cd {folder} && rm -rf work && cp -r base work && sleep 2 && INK_MODELS=models BLOOD_THREADS=3 "
                     f"taskset {mask} ./{d} bench work {Path(jobs).name} {int(reps) + 1}; rm -rf work")
        rows = [line.split() for line in text.splitlines()]
        memory[d] = max(memory[d], *(int(p[1]) / 1e6 for p in rows if p[0] == "rss"))
        for p in rows:
            if p[0] not in ("rss", "0"):  # the first repetition warms the caches
                times[d][names[int(p[1])]].append(int(p[2]) / 1e6)
heat.append(warmth())
report = {d: {"peak_mb": memory[d], "jobs": {n: {"median": statistics.median(v), "p95": sorted(v)[int(0.95 * len(v))], "samples": len(v)}
                                            for n, v in times[d].items()}} for d in drivers}
Path(out).write_text(json.dumps(report, indent=1))
for d in drivers:
    rows = report[d]["jobs"]
    ratio = statistics.geometric_mean(rows[n]["median"] / report[drivers[0]]["jobs"][n]["median"] for n in names)
    print(f"{d:10} sum {sum(j['median'] for j in rows.values()):8.1f} ms  p95 {sum(j['p95'] for j in rows.values()):8.1f}  geometric mean {ratio:.2f}  peak {memory[d]:.0f} MB")
print("battery °C", heat)
