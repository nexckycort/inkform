package cc.evuo.inkform

import androidx.core.content.pm.PackageInfoCompat
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import org.json.JSONObject

private val diagnosticName = Regex("[A-Za-z0-9%_-][A-Za-z0-9%_.-]{0,199}")

// Synchronous on purpose: a fatal JavaScript error ends the process as soon as its handler returns.
internal class InkDiagnostics(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {
    override fun getName() = "InkDiagnostics"

    private fun file(name: String): File {
        require(diagnosticName.matches(name))
        return File(File(context.filesDir, "diagnostics").apply { mkdirs() }, name)
    }

    @ReactMethod(isBlockingSynchronousMethod = true)
    fun build(): String {
        val info = context.packageManager.getPackageInfo(context.packageName, 0)
        return JSONObject()
            .put("version", info.versionName)
            .put("buildNumber", PackageInfoCompat.getLongVersionCode(info).toString())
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
