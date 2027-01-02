# 0002 · Report errors and feedback through Nexo

Failures on other people's phones were invisible, and there was no way to report a problem from the app. Trimo and Granea already use Nexo, evuo's own service. Inkform follows the same design.

## Decisions

- `src/diagnostics/nexo.ts` creates the client. `index.js` loads it first, so it also captures JavaScript errors and unhandled rejections raised while the editor loads.
- `NexoErrorBoundary` covers the editor. Trying again reopens the project from disk. The project held by `App` predates every edit of the session, and mounting the editor with it would save over newer work.
- Handled failures go through `reportError(area, error)`. Messages that advise the person about their design are listed there and are not sent. The same failure is sent at most three times per session.
- `InkDiagnostics` stores the queue and the choice with synchronous native calls. A fatal JavaScript error ends the process as soon as its handler returns, so an asynchronous write could be lost. The folder stays out of backups.
- Native crashes are saved when they happen and sent at the next start. `packages/graphics-rs/src/crash.rs` handles signals and Rust panics for both platforms. `InkDiagnostics` adds uncaught Java and Objective-C exceptions. Fatal JavaScript errors also end as native exceptions, so those are skipped.
- The signal handler lives in the engine because the app always loads it, and a second Rust library would duplicate the standard library. It uses preallocated memory, limits unwinding to three seconds and then calls the previous handler, so Play Console and App Store Connect still receive the crash.
- A panic reports its source location. Its formatted message is dropped because it can quote a project.
- Requests are cleaned before leaving the device. File locations and the values quoted by the engine are removed, because they can hold a client's name. Text written in the feedback form is sent as written.
- Reports are on by default and can be turned off in Studio. When the saved choice cannot be read, nothing is sent.
- A random installation identifier and the release metadata measure adoption. This check runs once per start and is independent of error reports.
- Android release builds used to remove the `INTERNET` permission. They now keep it, and `network_security_config.xml` trusts no certificate for any host except `nexo.evuo.cc`.
- The key comes from the `NEXO_KEY` environment variable, which Babel inlines. Without it the client is off and the help section is hidden.

## Consequences

- The app is no longer provably offline from its permissions. Native code that opens its own sockets would not follow the network security configuration.
- A crash that repeats before JavaScript starts is never sent, because only JavaScript sends reports. Each one replaces the previous file.
- Memory pressure, unresponsive app and watchdog kills leave no report. Neither does a stack overflow on an iOS thread without an alternate signal stack. Play Console and App Store Connect show them.
- A failed canvas preview draws nothing and is not reported either.
- Native frames are library offsets. Android symbols travel inside the AAB. iOS keeps its symbol table in the app, so frames include function names. See [releases](../releases.md).
- Inkform has no over-the-air updates, so reports identify a release by its version and build number.
- Release stacks point to positions in the Hermes bundle. Nexo does not resolve source maps.
- The privacy policy, `PrivacyInfo.xcprivacy`, the App Store privacy answers and the Play data safety form must describe this data before a version with Nexo reaches production.
