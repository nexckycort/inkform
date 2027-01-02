package cc.evuo.inkform

import android.content.Context
import androidx.core.content.pm.PackageInfoCompat
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.common.JavascriptException
import java.io.File
import org.json.JSONObject

private val diagnosticName = Regex("[A-Za-z0-9%_-][A-Za-z0-9%_.-]{0,199}")

private fun diagnosticFile(context: Context, name: String) =
    File(File(context.filesDir, "diagnostics").apply { mkdirs() }, name)

private fun buildOf(context: Context) =
    context.packageManager.getPackageInfo(context.packageName, 0).let {
        it.versionName to PackageInfoCompat.getLongVersionCode(it).toString()
    }

/** Saves the cause of a crash for the next start. Rust covers signals and writes the same format. */
internal fun watchCrashes(context: Context) {
    val file = diagnosticFile(context, "native-crash.txt")
    val build = buildOf(context).let { (version, number) -> "$version ($number)" }
    val next = Thread.getDefaultUncaughtExceptionHandler()
    Thread.setDefaultUncaughtExceptionHandler { thread, error ->
        runCatching {
            // JavaScript reports its own fatal errors before they arrive here.
            if (generateSequence(error) { it.cause }.take(10).none { it is JavascriptException }) {
                val message = error.message.orEmpty().replace(Regex("\\s+"), " ")
                val time = System.currentTimeMillis() / 1000
                file.writeText("${error.javaClass.name}\n$message\n$build\n$time\n" + stackOf(error))
            }
        }
        next?.uncaughtException(thread, error)
    }
    try {
        Engine.watchCrashes(file.path, build)
    } catch (_: LinkageError) {
        // The editor reports this failure when it opens the engine.
    }
}

private fun stackOf(error: Throwable) = generateSequence(error) { it.cause }.take(4).joinToString("\n") {
    (if (it === error) "" else "Caused by: ${it.javaClass.name}\n") +
        it.stackTrace.take(40).joinToString("\n") { frame -> "at $frame" }
}

// Synchronous on purpose: a fatal JavaScript error ends the process as soon as its handler returns.
internal class InkDiagnostics(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {
    override fun getName() = "InkDiagnostics"

    private fun file(name: String): File {
        require(diagnosticName.matches(name))
        return diagnosticFile(context, name)
    }

    @ReactMethod(isBlockingSynchronousMethod = true)
    fun build(): String {
        val (version, number) = buildOf(context)
        return JSONObject()
            .put("version", version)
            .put("buildNumber", number)
            .toString()
    }

    /** Null when nothing was saved. An empty text means that the file could not be read. */
    @ReactMethod(isBlockingSynchronousMethod = true)
    fun read(name: String): String? =
        runCatching { file(name).takeIf(File::exists)?.readText() }.getOrDefault("")

    @ReactMethod(isBlockingSynchronousMethod = true)
    fun write(name: String, text: String): Boolean = runCatching {
        val target = file(name)
        val temporary = File(target.path + ".tmp")
        temporary.writeText(text)
        check(temporary.renameTo(target))
    }.isSuccess

    @ReactMethod(isBlockingSynchronousMethod = true)
    fun remove(name: String): Boolean = runCatching {
        val target = file(name)
        check(!target.exists() || target.delete())
    }.isSuccess
}
