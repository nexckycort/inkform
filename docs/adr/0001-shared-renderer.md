# 0001 · Share the rendering engine between Android and iOS

React Native owns the controls and sends a scene description to a native view. Rust composites layers, applies transforms, rasterizes masks and writes PNGs. Kotlin and Objective-C adapt RGBA buffers to native images. The repository includes both native projects so Gradle and Xcode can invoke Cargo directly.

Layer positions are relative to canvas width and height. Rotation is in degrees. Lighting estimates relief from differences in luminance. Perspective transforms the image plane and cannot infer hidden surfaces.

Splitting and brush operations flatten the visible state before creating new images. Keeping the preceding scene in history makes that step reversible. Remote variations enter history only when the user selects a result.
