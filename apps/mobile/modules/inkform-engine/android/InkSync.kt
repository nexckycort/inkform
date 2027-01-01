package cc.evuo.inkform

import android.app.Activity
import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import android.system.Os
import android.system.OsConstants
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.FileInputStream
import java.io.InputStream
import java.io.OutputStream
import java.util.concurrent.Executors

private const val TREE_ACCESS =
    Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
private const val SYNC_LIMIT = 256L * 1024 * 1024
private val revision = Regex("Inkform-[0-9]+[.]inkform")
private val syncFiles = Executors.newSingleThreadExecutor()
private var nextFolderCode = 0x4a00

private class FolderRequest(val promise: Promise, val code: Int)
private class Revision(val id: String, val name: String, val directory: Boolean)

internal class InkSync(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context), LifecycleEventListener {
    private val main = Handler(Looper.getMainLooper())
    private val resolver get() = context.contentResolver
    private val preferences by lazy { context.getSharedPreferences("InkSync", Context.MODE_PRIVATE) }
    private var picker: FolderRequest? = null
    @Volatile private var invalidated = false

    private val results = object : BaseActivityEventListener() {
        override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
            val request = picker ?: return
            if (request.code != requestCode || invalidated) return
            picker = null
            if (resultCode == Activity.RESULT_CANCELED) {
                request.promise.resolve(false)
                return
            }
            val tree = data?.data
            if (resultCode != Activity.RESULT_OK || tree?.scheme != ContentResolver.SCHEME_CONTENT ||
                !DocumentsContract.isTreeUri(tree) || (data.flags and TREE_ACCESS) != TREE_ACCESS) {
                request.promise.reject("INK_SYNC", "Choose a folder with read and write access.")
                return
            }
            work(request.promise, "Could not save access to the selected folder.") {
                connect(tree)
                true
            }
        }
    }

    init {
        context.addActivityEventListener(results)
        context.addLifecycleEventListener(this)
    }

    override fun getName() = "InkSync"

    @ReactMethod
    fun choose(promise: Promise) {
        main.post {
            if (picker != null || invalidated) {
                promise.reject("INK_SYNC", "The folder picker is unavailable.")
                return@post
            }
            try {
                val host = context.currentActivity
                check(host != null && !host.isFinishing && !host.isDestroyed)
                if (nextFolderCode > 0x4aff) nextFolderCode = 0x4a00
                val request = FolderRequest(promise, nextFolderCode++)
                picker = request
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(
                    TREE_ACCESS or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or
                        Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
                )
                host.startActivityForResult(intent, request.code)
            } catch (_: Exception) {
                picker = null
                promise.reject("INK_SYNC", "Could not open the folder picker.")
            }
        }
    }

    private fun work(promise: Promise, error: String, action: () -> Any?) {
        syncFiles.execute {
            try {
                val result = action()
                if (!invalidated) promise.resolve(result)
            } catch (_: Exception) {
                if (!invalidated) promise.reject("INK_SYNC", error)
            }
        }
    }

    private fun saved() = preferences.getString("folder", null)?.let { Uri.parse(it) }

    private fun access(uri: Uri): Int {
        val grant = resolver.persistedUriPermissions.firstOrNull { it.uri == uri } ?: return 0
        val read = if (grant.isReadPermission) Intent.FLAG_GRANT_READ_URI_PERMISSION else 0
        val write = if (grant.isWritePermission) Intent.FLAG_GRANT_WRITE_URI_PERMISSION else 0
        return read or write
    }

    private fun folder(): Uri {
        check(!invalidated)
        val uri = checkNotNull(saved())
        check(access(uri) == TREE_ACCESS)
        return uri
    }

    private fun release(uri: Uri, owned: Int) {
        val flags = access(uri) and owned
        if (flags != 0) resolver.releasePersistableUriPermission(uri, flags)
    }

    private fun connect(tree: Uri) {
        check(!invalidated)
        val previous = saved()
        val owned = preferences.getInt("owned", 0)
        // Leave grants acquired by other features intact when unlinking.
        val added = TREE_ACCESS and access(tree).inv()
        val retain = if (previous == tree) owned else 0
        resolver.takePersistableUriPermission(tree, TREE_ACCESS)
        try {
            check(!invalidated && access(tree) == TREE_ACCESS)
            check(preferences.edit().putString("folder", tree.toString())
                .putInt("owned", retain or added).commit())
        } catch (e: Exception) {
            release(tree, added)
            throw e
        }
        if (previous != null && previous != tree) release(previous, owned)
    }

    @ReactMethod
    fun linked(promise: Promise) {
        work(promise, "Could not check the linked folder.") {
            !invalidated && saved()?.let { access(it) == TREE_ACCESS } == true
        }
    }

    @ReactMethod
    fun disconnect(promise: Promise) {
        work(promise, "Could not disconnect the folder.") {
            check(!invalidated)
            saved()?.let { release(it, preferences.getInt("owned", 0)) }
            check(preferences.edit().clear().commit())
            null
        }
    }

    private fun children(tree: Uri): List<Revision> {
        val uri = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
        val projection = arrayOf(Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE)
        val entries = mutableListOf<Revision>()
        checkNotNull(resolver.query(uri, projection, null, null, null)).use { cursor ->
            while (cursor.moveToNext()) {
                check(!invalidated)
                entries.add(Revision(cursor.getString(0), cursor.getString(1), cursor.getString(2) == Document.MIME_TYPE_DIR))
            }
            check(!cursor.extras.getBoolean(DocumentsContract.EXTRA_LOADING))
            check(cursor.extras.getString(DocumentsContract.EXTRA_ERROR) == null)
        }
        return entries
    }

    @ReactMethod
    fun list(promise: Promise) {
        work(promise, "Could not read the linked folder. Check your connection and try again.") {
            val entries = children(folder()).filter { !it.directory && revision.matches(it.name) }
            val names = entries.map { it.name }.distinct()
                .sortedWith(compareByDescending<String> { it.length }.thenByDescending { it })
            Arguments.createArray().apply { names.forEach { pushString(it) } }
        }
    }

    @ReactMethod
    fun push(name: String, promise: Promise) {
        work(promise, "Could not save a new revision. Check folder access, available space and the 256 MiB limit.") {
            require(revision.matches(name))
            val source = File(Engine.root(context), name)
            try {
                val stat = Os.lstat(source.path)
                require(OsConstants.S_ISREG(stat.st_mode) && stat.st_size in 1..SYNC_LIMIT)
                val tree = folder()
                val entries = children(tree)
                check(entries.none { it.name == name })
                val parent = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
                val destination = checkNotNull(DocumentsContract.createDocument(
                    resolver, parent, "application/octet-stream", name
                ))
                val id = DocumentsContract.getDocumentId(destination)
                check(destination.authority == tree.authority && id != DocumentsContract.getTreeDocumentId(tree))
                check(entries.none { it.id == id })
                try {
                    val columns = arrayOf(Document.COLUMN_DISPLAY_NAME)
                    checkNotNull(resolver.query(destination, columns, null, null, null)).use {
                        check(it.moveToFirst() && it.getString(0) == name)
                    }
                    FileInputStream(source).use { input ->
                        val opened = Os.fstat(input.fd)
                        check(opened.st_dev == stat.st_dev && opened.st_ino == stat.st_ino)
                        checkNotNull(resolver.openOutputStream(destination, "w")).use {
                            check(copy(input, it) == stat.st_size)
                        }
                    }
                } catch (e: Exception) {
                    runCatching { DocumentsContract.deleteDocument(resolver, destination) }
                    throw e
                }
            } finally {
                if (!source.isDirectory) source.delete()
            }
            null
        }
    }

    @ReactMethod
    fun pull(name: String, promise: Promise) {
        work(promise, "Could not restore this revision. Check the folder and the 256 MiB limit.") {
            require(revision.matches(name))
            val tree = folder()
            val entry = children(tree).single { !it.directory && it.name == name }
            val uri = DocumentsContract.buildDocumentUriUsingTree(tree, entry.id)
            val root = Engine.root(context)
            root.mkdirs()
            val temporary = File.createTempFile("sync-", ".tmp", root)
            try {
                checkNotNull(resolver.openInputStream(uri)).use { input ->
                    temporary.outputStream().use { copy(input, it) }
                }
                check(!invalidated)
                Os.rename(temporary.path, File(root, "incoming.inkform").path)
            } finally {
                temporary.delete()
            }
            null
        }
    }

    private fun copy(input: InputStream, output: OutputStream): Long {
        val buffer = ByteArray(64 * 1024)
        var total = 0L
        while (!invalidated) {
            val count = input.read(buffer)
            if (count < 0) {
                require(total > 0)
                return total
            }
            total += count
            require(count > 0 && total <= SYNC_LIMIT)
            output.write(buffer, 0, count)
        }
        error("Folder access ended.")
    }

    override fun onHostPause() = Unit
    override fun onHostResume() = Unit
    override fun onHostDestroy() {
        val request = picker ?: return
        picker = null
        request.promise.resolve(false)
    }

    override fun invalidate() {
        invalidated = true
        context.removeActivityEventListener(results)
        context.removeLifecycleEventListener(this)
        main.post { picker = null }
        super.invalidate()
    }
}
