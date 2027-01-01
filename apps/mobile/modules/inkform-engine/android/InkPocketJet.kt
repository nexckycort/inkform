package cc.evuo.inkform

import android.annotation.SuppressLint
import android.bluetooth.BluetoothManager
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

@SuppressLint("MissingPermission")
internal class InkPocketJet(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {
    private val sending = AtomicBoolean()
    private val worker = Executors.newSingleThreadExecutor()
    private val timer = Executors.newSingleThreadScheduledExecutor()
    private val spp = UUID.fromString("00001101-0000-1000-8000-00805f9b34fb")

    override fun getName() = "InkPocketJet"

    override fun invalidate() {
        worker.shutdown()
        timer.shutdown()
        super.invalidate()
    }

    private fun paired() = context.getSystemService(BluetoothManager::class.java)
        ?.adapter?.bondedDevices.orEmpty().filter { PocketJetRaster.supported(it.name) }

    @ReactMethod
    fun list(promise: Promise) {
        try {
            promise.resolve(Arguments.createArray().apply {
                for (device in paired()) pushMap(Arguments.createMap().apply {
                    putString("name", device.name)
                    putString("address", device.address)
                })
            })
        } catch (e: Exception) {
            promise.reject("INK_BLUETOOTH", e)
        }
    }

    @ReactMethod
    fun send(path: String, address: String, promise: Promise) {
        if (!sending.compareAndSet(false, true)) {
            promise.reject("INK_BUSY", "Printer busy.")
            return
        }
        worker.execute {
            try {
                val file = File(path).canonicalFile
                require(file.parentFile == context.cacheDir.canonicalFile &&
                    file.name.startsWith("Inkform-") && file.extension == "pdf" && file.isFile)
                val device = paired().single { it.address == address }
                val bitmap = Bitmap.createBitmap(PocketJetRaster.width, PocketJetRaster.height, Bitmap.Config.ARGB_8888)
                try {
                    bitmap.eraseColor(Color.WHITE)
                    ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY).use { fd ->
                        PdfRenderer(fd).use { pdf ->
                            require(pdf.pageCount == 1)
                            pdf.openPage(0).use { page ->
                                require(page.width in 611..612 && page.height in 791..792)
                                val transform = Matrix().apply {
                                    setScale(300f / 72, 300f / 72)
                                    postTranslate(-43f, -50f)
                                }
                                page.render(bitmap, null, transform, PdfRenderer.Page.RENDER_MODE_FOR_PRINT)
                            }
                        }
                    }
                    device.createRfcommSocketToServiceRecord(spp).use { socket ->
                        val limit = timer.schedule({ socket.close() }, 120, TimeUnit.SECONDS)
                        try {
                            socket.connect()
                            val output = socket.outputStream.buffered()
                            PocketJetRaster.write(output) { y, row ->
                                bitmap.getPixels(row, 0, row.size, 0, y, row.size, 1)
                            }
                            output.flush()
                        } finally {
                            limit.cancel(false)
                        }
                    }
                } finally {
                    bitmap.recycle()
                }
                promise.resolve(null)
            } catch (e: Exception) {
                promise.reject("INK_BLUETOOTH", e)
            } finally {
                sending.set(false)
            }
        }
    }
}
