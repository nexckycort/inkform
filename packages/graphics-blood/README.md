# Inkform engine in Blood

> **Experiment only. Ignore this folder when you work on Inkform.**
> No app, build or CI job uses this code. The engine is [`packages/graphics-rs`](../graphics-rs). Do not fix bugs here, copy changes here or keep both in sync, unless the task names Blood.

This is a port of `packages/graphics-rs` to [Blood](https://blood-lang.org) 0.0.30, made on January 2, 2027 to compare both languages. It matches the Rust engine as of commit `bea245b` and will fall behind.

## Result

The apps stay on Rust. Both engines draw almost the same pixels, but Rust was faster on a Xiaomi 11T Pro (Snapdragon 888, Android 14). The table shows medians on one Cortex-A78 core, and on three for the network.

| Work | Rust | Blood |
| --- | ---: | ---: |
| 36 scenes, total | 1,135 ms | 1,361 ms |
| Lamp gesture on the scene, per frame | 14.8 ms | 19.0 ms |
| Lamp gesture on a layer, per frame | 21.0 ms | 24.6 ms |
| Depth network | 668 ms | 1,347 ms |
| Peak memory, scenes | 251 MB | 182 MB |

Blood 0.0.30 also needs Android API 28 and iOS 17.4, and has no Android x86_64 target. Inkform supports API 24, iOS 15.1 and x86_64. The iOS build is untested.

## Layout

- `src` holds the engine. `src/nn` is an ONNX runtime with the operators the three networks need, because Blood has no equivalent of `rten`.
- `src/abi` exposes the library through C and JNI. Hosts keep a handle, since Blood has no mutable globals.
- `src/tests` has the 84 Rust tests. They use files in memory unless they need the bundled artwork or models.
- `bench` has one driver per language, the fixtures and the scripts that compare results and times.

The networks load from a folder. Blood cannot embed files in a binary.

## Use

Run from this folder. Scripts that open images need Pillow.

```sh
blood test
blood build ink.driver.main -o /tmp/ink/blood
cargo build --release --manifest-path bench/rust/Cargo.toml --target-dir /tmp/ink/rust
export INK_MODELS=../graphics-rs/models BLOOD_THREADS=3

python bench/fixtures.py ../.. /tmp/ink/root /tmp/ink/jobs.tsv
mkdir -p /tmp/ink/rs /tmp/ink/bl
/tmp/ink/rust/release/inkform-driver run /tmp/ink/root /tmp/ink/jobs.tsv /tmp/ink/rs
/tmp/ink/blood run /tmp/ink/root /tmp/ink/jobs.tsv /tmp/ink/bl
python bench/parity.py /tmp/ink/jobs.tsv /tmp/ink/rs /tmp/ink/bl
python bench/compare.py /tmp/ink/root /tmp/ink/jobs.tsv 3 6 2 /tmp/ink/scenes.json rs=/tmp/ink/rust/release/inkform-driver bl=/tmp/ink/blood
```

`commands.py` and `command_parity.py` do the same for commands that write files. `exchange.py` has each engine open files written by the other. `drag.py` writes lamp gestures for `compare.py`, and `nets.py` times the networks alone.

`phone.py` runs arm64 drivers on a connected Android phone. Build the Blood one with `--target android-arm64`. The Android build of the Rust library only exports JNI, so its driver needs a copy of `graphics-rs` that also exports the C functions in `bridge.rs`.

## Differences from Rust

- Lit scenes differ by at most 2 levels in under 0.01 % of bytes, because the depth network rounds differently. Two network masks differ by 1 level in under 0.001 %.
- Opaque images are saved as RGB instead of RGBA. They decode to the same pixels.
- Project, library and PSD files are read whole instead of streamed.
- Messages for missing or damaged files have different wording.
- `nexo_panic.rs` is not ported. Blood has no panic hook. A host can read `blood_last_trap_code` and `blood_last_trap_msg` after a failed call.
