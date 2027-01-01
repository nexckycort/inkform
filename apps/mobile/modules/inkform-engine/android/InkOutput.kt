package cc.evuo.inkform

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.pdf.PdfRenderer
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintAttributes.MediaSize
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintManager
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import org.json.JSONObject
import java.io.File
import kotlin.math.abs
import kotlin.math.ceil

internal class InkOutput(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {
    override fun getName() = "InkOutput"

    private val profiles by lazy { context.getSharedPreferences("InkOutput", 0) }

    @ReactMethod
    fun printers(promise: Promise) {
        try {
            promise.resolve(profiles.getString("printers", "[]"))
        } catch (e: Exception) {
            promise.reject("INK_PROFILES", e)
        }
    }

    @ReactMethod
    fun savePrinters(value: String, promise: Promise) {
        Engine.commands.execute {
            try {
                check(profiles.edit().putString("printers", value).commit())
                promise.resolve(null)
            } catch (e: Exception) {
                promise.reject("INK_PROFILES", e)
            }
        }
    }

    private val fonts = LetteringFonts(context)

    override fun invalidate() {
        fonts.close()
        super.invalidate()
    }

    @ReactMethod
    fun importFont(promise: Promise) = fonts.pick(promise)

    @ReactMethod
    fun localFonts(promise: Promise) = fonts.list(promise)

    @ReactMethod
    fun lettering(text: String, font: String, tracking: Double, curve: Double, warp: Double,
                  preview: Boolean, promise: Promise) {
        Engine.commands.execute {
            try {
                require(text.isNotBlank() && text.length <= 80 && text.lines().size <= 4) {
                    "Use up to 80 characters across four lines."
                }
                val file = File.createTempFile("lettering-", ".png", context.cacheDir)
                try {
                    require(tracking in -1.0..1.0)
                    drawLetters(text, fonts.face(font), tracking.toFloat(), preview, file)
                    val request = JSONObject().put("op", "lettering").put("path", file.path)
                        .put("curve", curve).put("warp", warp).put("preview", preview)
                    val result = JSONObject(Engine.command(Engine.root(context).path, request.toString()))
                    if (result.has("error")) error(result.getString("error"))
                    if (preview) {
                        promise.resolve(android.net.Uri.fromFile(File(result.getString("path"))).toString())
                        return@execute
                    }
                    promise.resolve(Arguments.createMap().apply {
                        putString("file", result.getString("file"))
                        putInt("width", result.getInt("width"))
                        putInt("height", result.getInt("height"))
                    })
                } finally {
                    file.delete()
                }
            } catch (e: Exception) {
                promise.reject("INK_LETTERING", e)
            }
        }
    }

    @ReactMethod
    fun print(path: String, promise: Promise) {
        Engine.commands.execute {
            try {
                val file = File(path)
                require(file.isAbsolute && file.canonicalFile.parentFile == context.cacheDir.canonicalFile &&
                    file.extension == "pdf" && file.isFile) { "Choose an exported PDF." }
                val (pages, media) = inspectPdf(file)
                val attributes = PrintAttributes.Builder()
                    .setMediaSize(media)
                    .setDuplexMode(PrintAttributes.DUPLEX_MODE_NONE)
                    .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                    .build()
                context.runOnUiQueueThread {
                    try {
                        val activity = context.currentActivity
                        check(activity != null && !activity.isFinishing && !activity.isDestroyed) {
                            "Open Inkform to print."
                        }
                        val printer = activity.getSystemService(PrintManager::class.java)
                        check(printer?.print(file.name, InkPdf(file, pages), attributes) != null) {
                            "System printing is unavailable."
                        }
                        promise.resolve(null)
                    } catch (e: Exception) {
                        promise.reject("INK_PRINT", e)
                    }
                }
            } catch (e: Exception) {
                promise.reject("INK_PRINT", e)
            }
        }
    }
}

private fun drawLetters(text: String, font: Typeface, tracking: Float, preview: Boolean, file: File) {
    val paint = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
        typeface = font
        letterSpacing = tracking * if (tracking < 0) 0.12f else 0.5f
        textSize = 256f
        color = Color.BLACK
    }
    val advance = ceil(Layout.getDesiredWidth(text, paint)).toInt()
    require(advance > 0) { "Enter visible lettering." }
    val layout = StaticLayout.Builder.obtain(text, 0, text.length, paint, advance + 1)
        .setAlignment(Layout.Alignment.ALIGN_CENTER)
        .build()
    val margin = paint.textSize * 0.3f
    val width = layout.width + 2 * margin
    val height = layout.height + 2 * margin
    val scale = minOf(3072f / width, 1536f / height) / if (preview) 4f else 1f
    val bitmap = Bitmap.createBitmap(
        ceil(width * scale).toInt().coerceAtMost(3072),
        ceil(height * scale).toInt().coerceAtMost(1536),
        Bitmap.Config.ARGB_8888
    )
    try {
        val canvas = Canvas(bitmap)
        canvas.scale(scale, scale)
        canvas.translate(margin, margin)
        layout.draw(canvas)
        file.outputStream().use {
            check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)) { "Could not save lettering." }
        }
    } finally {
        bitmap.recycle()
    }
}

private fun inspectPdf(file: File): Pair<Int, MediaSize> =
    ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY).use { descriptor ->
        PdfRenderer(descriptor).use { pdf ->
            pdf.openPage(0).use { page ->
                val shortEdge = minOf(page.width, page.height) * 1000 / 72
                val longEdge = maxOf(page.width, page.height) * 1000 / 72
                val paper = listOf(
                    MediaSize.ISO_A4, MediaSize.ISO_A3, MediaSize.NA_LETTER,
                    MediaSize.NA_LEGAL, MediaSize.NA_TABLOID
                ).minBy { abs(it.widthMils - shortEdge) + abs(it.heightMils - longEdge) }
                pdf.pageCount to if (page.width > page.height) paper.asLandscape() else paper
            }
        }
    }

private class InkPdf(private val file: File, pages: Int) : PrintDocumentAdapter() {
    private val info = PrintDocumentInfo.Builder(file.name)
        .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT)
        .setPageCount(pages)
        .build()

    override fun onLayout(
        oldAttributes: PrintAttributes?,
        newAttributes: PrintAttributes,
        cancellationSignal: CancellationSignal,
        callback: LayoutResultCallback,
        extras: Bundle?
    ) {
        if (cancellationSignal.isCanceled) callback.onLayoutCancelled()
        else callback.onLayoutFinished(info, false)
    }

    override fun onWrite(
        pages: Array<out PageRange>,
        destination: ParcelFileDescriptor,
        cancellationSignal: CancellationSignal,
        callback: WriteResultCallback
    ) {
        Engine.commands.execute {
            try {
                ParcelFileDescriptor.AutoCloseOutputStream(destination).use { output ->
                    file.inputStream().use { input ->
                        val buffer = ByteArray(64 * 1024)
                        while (!cancellationSignal.isCanceled) {
                            val size = input.read(buffer)
                            if (size < 0) break
                            output.write(buffer, 0, size)
                        }
                    }
                }
            } catch (e: Exception) {
                if (cancellationSignal.isCanceled) callback.onWriteCancelled()
                else callback.onWriteFailed("Could not send the PDF to the print service.")
                return@execute
            }
            if (cancellationSignal.isCanceled) callback.onWriteCancelled()
            else callback.onWriteFinished(arrayOf(PageRange.ALL_PAGES))
        }
    }
}
