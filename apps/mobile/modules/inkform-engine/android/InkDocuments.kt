package cc.evuo.inkform

import android.app.Activity
import android.content.ContentResolver
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.system.Os
import android.system.OsConstants
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.InputStream
import java.io.OutputStream
import java.util.concurrent.Executors

private const val MAX_BYTES = 256L * 1024 * 1024
private val projectName = Regex("Inkform-[0-9]+[.]inkform")
private val documents = Executors.newSingleThreadExecutor()
private var nextCode = 0x4900

private class Request(val name: String?, val promise: Promise) {
    val code = nextCode++
    var waiting = false
}

internal class InkDocuments(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context), LifecycleEventListener {
    private val main = Handler(Looper.getMainLooper())
    @Volatile private var active: Request? = null
    private var invalidated = false

    private val results = object : BaseActivityEventListener() {
        override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
            val request = active ?: return
            if (request.code != requestCode || !request.waiting) return
            request.waiting = false
            if (resultCode == Activity.RESULT_CANCELED) {
                finish(request, false)
                return
            }
            val uri = data?.data
            if (resultCode != Activity.RESULT_OK || uri == null || uri.scheme != ContentResolver.SCHEME_CONTENT) {
                finish(request, false, "Could not access the selected file.")
                return
            }
            documents.execute {
                if (active !== request) return@execute
                try {
                    if (request.name == null) readDocument(request, uri)
                    else writeDocument(request, uri)
                    main.post { finish(request, true) }
                } catch (_: Exception) {
                    main.post { finish(request, false, "Could not copy the project. Maximum size is 256 MiB.") }
                }
            }
        }
    }

    init {
        documents.execute {
            val prefs = context.getSharedPreferences("InkSync", android.content.Context.MODE_PRIVATE)
            val folder = prefs.getString("folder", null) ?: return@execute
            val owned = prefs.getInt("owned", 0)
            if (owned != 0) {
                try {
                    context.contentResolver.releasePersistableUriPermission(Uri.parse(folder), owned)
                } catch (_: SecurityException) {
                    // The user or provider already revoked the folder grant.
                }
            }
            prefs.edit().clear().apply()
        }
        context.addActivityEventListener(results)
        context.addLifecycleEventListener(this)
    }

    override fun getName() = "InkDocuments"

    @ReactMethod
    fun save(name: String, promise: Promise) {
        if (!projectName.matches(name)) {
            promise.reject("INK_DOCUMENT", "Invalid project name.")
            return
        }
        main.post { begin(name, promise) }
    }

    @ReactMethod
    fun open(promise: Promise) {
        main.post { begin(null, promise) }
    }

    private fun begin(name: String?, promise: Promise) {
        if (invalidated || active != null) {
            val discard = name?.takeUnless { it == active?.name }
            documents.execute {
                discard?.let { File(Engine.root(context), it).delete() }
                promise.reject("INK_DOCUMENT", "The file picker is unavailable.")
            }
            return
        }
        if (nextCode > 0x49ff) nextCode = 0x4900
        val request = Request(name, promise)
        active = request
        documents.execute {
            try {
                if (name != null) {
                    val stat = Os.lstat(File(Engine.root(context), name).path)
                    require(OsConstants.S_ISREG(stat.st_mode) && stat.st_size <= MAX_BYTES)
                }
                main.post { present(request) }
            } catch (_: Exception) {
                main.post { finish(request, false, "Choose a project up to 256 MiB.") }
            }
        }
    }

    private fun present(request: Request) {
        if (active !== request) return
        try {
            val activity = context.currentActivity
            check(activity != null && !activity.isFinishing && !activity.isDestroyed)
            val intent = if (request.name == null) {
                Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*")
            } else {
                Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/octet-stream")
                    .putExtra(Intent.EXTRA_TITLE, request.name)
            }
            request.waiting = true
            activity.startActivityForResult(intent.addCategory(Intent.CATEGORY_OPENABLE), request.code)
        } catch (_: Exception) {
            finish(request, false, "Could not open the file picker.")
        }
    }

    private fun readDocument(request: Request, uri: Uri) {
        val root = Engine.root(context)
        root.mkdirs()
        val temporary = File.createTempFile("incoming-", ".tmp", root)
        try {
            checkNotNull(context.contentResolver.openInputStream(uri)).use { input ->
                temporary.outputStream().use { copy(request, input, it) }
            }
            if (active === request) Os.rename(temporary.path, File(root, "incoming.inkform").path)
        } finally {
            temporary.delete()
        }
    }

    private fun writeDocument(request: Request, uri: Uri) {
        File(Engine.root(context), checkNotNull(request.name)).inputStream().use { input ->
            checkNotNull(context.contentResolver.openOutputStream(uri, "wt")).use { copy(request, input, it) }
        }
    }

    private fun copy(request: Request, input: InputStream, output: OutputStream) {
        val buffer = ByteArray(64 * 1024)
        var total = 0L
        while (active === request) {
            val count = input.read(buffer)
            if (count < 0) return
            total += count
            require(count > 0 && total <= MAX_BYTES)
            output.write(buffer, 0, count)
        }
        error("File picker closed.")
    }

    private fun finish(request: Request, success: Boolean, error: String? = null) {
        if (active !== request) return
        active = null
        documents.execute {
            request.name?.let { File(Engine.root(context), it).delete() }
            if (error == null) request.promise.resolve(success)
            else request.promise.reject("INK_DOCUMENT", error)
        }
    }

    override fun onHostResume() = Unit
    override fun onHostPause() = Unit
    override fun onHostDestroy() {
        active?.let { finish(it, false) }
    }

    override fun invalidate() {
        context.removeActivityEventListener(results)
        context.removeLifecycleEventListener(this)
        main.post {
            invalidated = true
            onHostDestroy()
        }
        super.invalidate()
    }
}
