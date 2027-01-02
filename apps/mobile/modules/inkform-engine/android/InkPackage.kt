package cc.evuo.inkform

import android.content.Context
import android.graphics.Bitmap
import android.widget.ImageView
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp
import org.json.JSONObject
import java.io.File
import java.nio.ByteBuffer
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicReference

internal object Engine {
    init { System.loadLibrary("inkform") }
    val commands = Executors.newSingleThreadExecutor()
    val frames = Executors.newSingleThreadExecutor()
    fun root(context: Context) = File(context.filesDir, "studio")
    external fun command(dir: String, request: String): String
    external fun draw(dir: String, request: String, pixels: ByteBuffer): Boolean
    external fun watchCrashes(path: String, build: String): Boolean
}

internal class InkEngine(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {
    override fun getName() = "InkEngine"

    @ReactMethod
    fun exportVideo(request: String, promise: Promise) {
        Engine.commands.execute {
            try {
                promise.resolve(writeVideo(context, JSONObject(request)))
            } catch (e: Exception) { promise.reject("INK_VIDEO", e) }
        }
    }

    @ReactMethod
    fun run(request: String, promise: Promise) {
        Engine.commands.execute {
            try {
                val root = Engine.root(context)
                root.mkdirs()
                val payload = JSONObject(request)
                if (payload.getString("op") == "open") {
                    val sample = File(root, "aurora.png")
                    if (!sample.exists()) {
                        context.assets.open("aurora.png").use { input ->
                            sample.outputStream().use { input.copyTo(it) }
                        }
                    }
                }
                val output = Engine.command(root.path, request)
                if (payload.getString("op") in setOf("export", "exportPsd", "timelapse")) {
                    val result = JSONObject(output)
                    if (result.has("path")) {
                        val src = File(result.getString("path"))
                        val dst = File(context.cacheDir, src.name)
                        src.copyTo(dst, overwrite = true)
                        src.delete()
                        result.put("path", dst.path)
                    }
                    promise.resolve(result.toString())
                } else promise.resolve(output)
            } catch (e: Exception) { promise.reject("INK_ENGINE", e) }
        }
    }
}

internal class InkCanvas(context: Context) : ImageView(context) {
    private val pending = AtomicReference<String?>(null)
    private var buffer: ByteBuffer? = null
    private val root = Engine.root(context).path

    init { scaleType = ScaleType.FIT_XY }

    // Replace queued gestures with the latest state, keeping one render in flight.
    fun submit(frame: String) {
        if (pending.getAndSet(frame) != null) return
        Engine.frames.execute {
            val next = pending.getAndSet(null) ?: return@execute
            val data = JSONObject(next)
            val width = data.getInt("w")
            val height = data.getInt("h")
            if (width !in 1..2048 || height !in 1..2048) return@execute
            val bytes = width * height * 4
            val pixels = buffer?.takeIf { it.capacity() == bytes } ?:
                ByteBuffer.allocateDirect(bytes).also { buffer = it }
            if (Engine.draw(root, next, pixels)) {
                val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
                pixels.rewind()
                bitmap.copyPixelsFromBuffer(pixels)
                post { setImageBitmap(bitmap) }
            }
        }
    }
}

internal class CanvasManager : SimpleViewManager<InkCanvas>() {
    override fun getName() = "InkCanvas"
    override fun createViewInstance(context: ThemedReactContext) = InkCanvas(context)
    @ReactProp(name = "frameData")
    fun setFrameData(view: InkCanvas, value: String?) { value?.let(view::submit) }
}

class InkPackage : ReactPackage {
    @Deprecated("Compatibility with React Native module interop")
    override fun createNativeModules(reactContext: ReactApplicationContext) = listOf<NativeModule>(
        InkEngine(reactContext),
        InkOutput(reactContext),
        InkPocketJet(reactContext),
        InkDocuments(reactContext),
        InkDiagnostics(reactContext),
        LiveFiles(reactContext)
    )
    override fun createViewManagers(reactContext: ReactApplicationContext): List<com.facebook.react.uimanager.ViewManager<*, *>> = listOf(CanvasManager(), LiveManager())
}
