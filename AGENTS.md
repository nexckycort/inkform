# Inkform

Tattoo editor for iOS and Android. Prioritize canvas responsiveness on mid-range and low-end devices. Compare release builds with the same design before and after each performance change.

## Architecture

- Keep React Native, platform dependencies and native projects in `apps/mobile`. Register tools in `src/editor/tools.tsx` and reuse controls in `src/components/ui`.
- `apps/mobile/modules/inkform-engine` exposes the TypeScript contract. Android uses Kotlin and JNI. iOS uses Objective-C and the C ABI.
- `packages/core` owns immutable scenes, operations, Effect Schema validation and history. Keep it independent of React and platform libraries.
- `packages/theme` contains interface colors and spacing. `packages/i18n` contains dictionaries. Import workspace packages by name.
- `packages/graphics-rs` prepares and composites pixels off the main thread. Previews can use downsampled copies. Always export from project sources.
- `packages/graphics-blood` is an unused experiment. Ignore it unless the task names Blood. Engine changes go in `packages/graphics-rs`.
- Process artwork locally. Use platform services for explicit share, print and project transfer actions.
- Report unexpected failures with `reportError` from `src/diagnostics`. Nexo receives diagnostics and feedback only, never artwork or client records. See [ADR 2](docs/adr/0002-error-reports-and-feedback.md).

## Editing and performance

Use one draft per gesture. Commit at the end and skip no-op changes. Exclude selection, zoom, active tool and credentials from persisted files. Add a migration and a test with older data before changing the version. Preserve incompatible files. Keep the scene format in sync with Rust.

Keep canvas pixel buffers out of JavaScript. Coalesce preview requests and reuse engine resources. Measure device latency and memory using the [performance guide](docs/performance.md).

## Review

Before shipping a view, review the local skills for [composition](.agents/skills/vercel-composition-patterns/SKILL.md), [React Native](.agents/skills/vercel-react-native-skills/SKILL.md) and [performance](.agents/skills/react-native-best-practices/SKILL.md). Describe issues found and fixed. Skills for Trimo-specific features are retained as reference material for that product.

## Development

Use pnpm and Bun. See [testing](docs/testing.md). Run `pnpm tc`, `pnpm test`, `pnpm lint:fix`, `pnpm fmt:fix` and `pnpm test:rust`. Keep Bun tests next to their implementation. Exercise the affected native path and record any untested platforms.

Prefer pure functions, inferred types, early returns and boundary validation. Avoid `any`, redundant aliases and comments that restate code. Comment only on decisions whose rationale is otherwise lost. Review `comments-baseline.json` when counts change. The hook limits text files to 20 KB except generated files, UI kit controls and workflows. Use conventional commits. Write all repository content and commit messages in English. Keep demo assets, video recordings, device telemetry and builds out of Git.
