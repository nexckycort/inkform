package cc.evuo.inkform

import android.app.Activity
import android.content.Intent
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import java.io.File
import java.security.MessageDigest

private const val PICK_FONT = 0x4a10
private val fontId = Regex("[0-9a-f]{64}")

internal class LetteringFonts(private val context: ReactApplicationContext) : BaseActivityEventListener() {
    private val directory = File(context.filesDir, "lettering-fonts")
    private var cached: Pair<String, Typeface>? = null
    private var pending: Promise? = null

    init { context.addActivityEventListener(this) }

    fun close() {
        context.removeActivityEventListener(this)
        context.runOnUiQueueThread {
            pending?.resolve(null)
            pending = null
        }
    }

    fun face(name: String): Typeface {
        if (!name.startsWith("local:")) return Typeface.create(name, Typeface.NORMAL)
        val id = name.removePrefix("local:")
        require(fontId.matches(id))
        cached?.let { if (it.first == id) return it.second }
        return load(File(directory, id)).also { cached = id to it }
    }

    private fun load(file: File): Typeface {
        require(file.isFile)
        return if (Build.VERSION.SDK_INT >= 26) requireNotNull(Typeface.Builder(file).build())
        else Typeface.createFromFile(file)
    }

    fun list(promise: Promise) {
        Engine.commands.execute {
            try {
                val result = Arguments.createArray()
                directory.listFiles()?.filter { fontId.matches(it.name) }?.forEach { file ->
                    val label = File(directory, file.name + ".txt")
                    if (label.isFile) result.pushMap(Arguments.createMap().apply {
                        putString("id", file.name)
                        putString("name", label.readText())
                    })
                }
                promise.resolve(result)
            } catch (e: Exception) {
                promise.reject("INK_FONT", e)
            }
        }
    }

    fun pick(promise: Promise) {
        context.runOnUiQueueThread {
            if (pending != null) {
                promise.reject("INK_FONT", "The file picker is unavailable.")
                return@runOnUiQueueThread
            }
            pending = promise
            try {
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*")
                    .addCategory(Intent.CATEGORY_OPENABLE)
                checkNotNull(context.currentActivity).startActivityForResult(intent, PICK_FONT)
            } catch (e: Exception) {
                pending = null
                promise.reject("INK_FONT", e)
            }
        }
    }

    override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode != PICK_FONT) return
        val promise = pending ?: return
        pending = null
        val uri = data?.data
        if (resultCode != Activity.RESULT_OK || uri == null) {
            promise.resolve(null)
            return
        }
        Engine.commands.execute {
            try {
                promise.resolve(install(uri))
            } catch (e: Exception) {
                promise.reject("INK_FONT", e)
            }
        }
    }

    private fun install(uri: Uri): String {
        require(uri.scheme == "content")
        val resolver = context.contentResolver
        val label = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
            if (it.moveToFirst()) it.getString(0) else null
        } ?: "Local"
        directory.mkdirs()
        val temp = File.createTempFile("pick", ".tmp", directory)
        try {
            val digest = MessageDigest.getInstance("SHA-256")
            requireNotNull(resolver.openInputStream(uri)).use { input ->
                temp.outputStream().use { output ->
                    val buffer = ByteArray(65536)
                    var total = 0
                    while (true) {
                        val count = input.read(buffer)
                        if (count < 0) break
                        total += count
                        require(count > 0 && total <= 16 * 1024 * 1024)
                        digest.update(buffer, 0, count)
                        output.write(buffer, 0, count)
                    }
                }
            }
            val signature = temp.inputStream().buffered().use { java.io.DataInputStream(it).readInt() }
            require(signature == 0x00010000 || signature == 0x4f54544f || signature == 0x74727565)
            load(temp)
            val id = digest.digest().joinToString("") { "%02x".format(it) }
            check(temp.renameTo(File(directory, id)))
            File(directory, "$id.txt").writeText(label.substringBeforeLast('.').take(100))
            return id
        } finally {
            temp.delete()
        }
    }
}
