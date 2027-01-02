package cc.evuo.inkform

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.core.content.FileProvider
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.SurfaceTexture
import android.hardware.display.DisplayManager
import android.util.Size
import android.view.MotionEvent
import android.view.TextureView
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.common.LifecycleState
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.events.Event
import java.io.File
import kotlin.math.max

private fun designFile(context: Context, path: String): File? =
    File(path).takeIf {
        it.parentFile == context.cacheDir && it.name.startsWith("Inkform-") && it.name.endsWith(".png")
    }

internal class LiveFiles(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName() = "LiveFiles"
    @ReactMethod fun remove(path: String) { designFile(context, path)?.delete() }
}

private class CameraStatus(view: View, val status: String) :
    Event<CameraStatus>(UIManagerHelper.getSurfaceId(view), view.id) {
    override fun getEventName() = "topCameraStatus"
    override fun getEventData() = Arguments.createMap().apply { putString("status", status) }
}

private class CaptureResult(view: View, val success: Boolean) :
    Event<CaptureResult>(UIManagerHelper.getSurfaceId(view), view.id) {
    override fun getEventName() = "topCaptureResult"
    override fun getEventData() = Arguments.createMap().apply { putBoolean("success", success) }
}

internal class InkLive(private val react: ThemedReactContext) : FrameLayout(react),
    LifecycleEventListener, TextureView.SurfaceTextureListener, DisplayManager.DisplayListener {
    private val displays = context.getSystemService(DisplayManager::class.java)
    private val video = TextureView(context)
    private val ink = ImageView(context)
    private var camera: LiveCamera? = null
    private var frame: Size? = null
    private var sensor = 0
    private var rotationDegrees = 0
    private var resumed = false
    private var lastStatus = ""
    private var design: String? = null
    private var centerX = 0f
    private var centerY = 0f
    private var dragging = false
    private var tracking = true
    private var size = 1f
    private var degrees = 0f
    private val pose = Matrix()
    private val basePose = Matrix()

    init {
        video.surfaceTextureListener = this
        ink.scaleType = ImageView.ScaleType.MATRIX
        clipChildren = false
        addView(video, LayoutParams(-1, -1))
        addView(ink, LayoutParams(-1, -1))
    }

    fun load(path: String?) {
        if (design == path) return
        design = path
        ink.setImageDrawable(null)
        if (path == null) return stop()
        cameraQueue.post {
            val cutoff = System.currentTimeMillis() - 600_000
            context.cacheDir.listFiles { _, name -> name.startsWith("Live-") && name.endsWith(".jpg") }
                ?.forEach { if (it.lastModified() < cutoff) it.delete() }
            val file = designFile(context, path)
            val bitmap = file?.let {
                val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeFile(path, options)
                options.inJustDecodeBounds = false
                options.inSampleSize = 1
                while (max(options.outWidth, options.outHeight) / options.inSampleSize > 1536)
                    options.inSampleSize *= 2
                BitmapFactory.decodeFile(path, options)
            }
            liveUI.post {
                if (design == path) {
                    if (bitmap == null) report("invalid") else {
                        ink.setImageBitmap(bitmap)
                        transformInk()
                        start()
                    }
                }
            }
        }
    }

    private fun report(status: String) {
        if (lastStatus == status) return
        lastStatus = status
        UIManagerHelper.getEventDispatcher(react)?.dispatchEvent(CameraStatus(this, status))
    }

    private fun captured(success: Boolean) {
        UIManagerHelper.getEventDispatcher(react)?.dispatchEvent(CaptureResult(this, success))
    }

    fun capture(request: Int) {
        if (request <= 0) return
        val session = camera ?: return captured(false)
        val drawable = ink.drawable ?: return captured(false)
        if (!video.isAvailable || video.alpha == 0f || width <= 0 || height <= 0) return captured(false)
        val ratio = minOf(1f, 1536f / max(width, height))
        val w = maxOf(1, (width * ratio).toInt())
        val h = maxOf(1, (height * ratio).toInt())
        val bitmap = runCatching {
            val raw = requireNotNull(video.getBitmap(w, h))
            val image = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(image)
            canvas.scale(w.toFloat() / width, h.toFloat() / height)
            // TextureView.getBitmap ignores the transform that fixes aspect ratio and rotation.
            canvas.save()
            canvas.concat(video.getTransform(null))
            canvas.drawBitmap(raw, null, Rect(0, 0, width, height), Paint(Paint.FILTER_BITMAP_FLAG))
            canvas.restore()
            raw.recycle()
            canvas.concat(ink.matrix)
            canvas.concat(ink.imageMatrix)
            val layer = canvas.saveLayerAlpha(null, (ink.alpha * 255).toInt())
            drawable.draw(canvas)
            canvas.restoreToCount(layer)
            image
        }.getOrNull() ?: return captured(false)
        cameraQueue.post {
            val file = runCatching {
                val temp = File.createTempFile("Live-", ".jpg", context.cacheDir)
                cameraQueue.postDelayed({ temp.delete() }, 600_000)
                temp.outputStream().use { check(bitmap.compress(Bitmap.CompressFormat.JPEG, 94, it)) }
                temp
            }.getOrNull()
            bitmap.recycle()
            liveUI.post {
                if (file == null || session !== camera || !isAttachedToWindow) {
                    file?.delete()
                    if (isAttachedToWindow) captured(false)
                } else {
                    val shared = runCatching {
                        val uri = FileProvider.getUriForFile(context, context.packageName + ".rnshare.fileprovider", file)
                        val send = Intent(Intent.ACTION_SEND).apply {
                            type = "image/jpeg"
                            putExtra(Intent.EXTRA_STREAM, uri)
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        requireNotNull(react.currentActivity).startActivity(Intent.createChooser(send, null))
                    }.isSuccess
                    if (!shared) file.delete()
                    captured(shared)
                }
            }
        }
    }

    private fun start() {
        if (!resumed || !isAttachedToWindow || camera != null || ink.drawable == null) return
        val texture = video.surfaceTexture ?: return
        camera = LiveCamera(context, texture, { size, angle ->
            frame = size
            sensor = angle
            transform()
        }, { x, y, change, status ->
            video.alpha = 1f
            if (status == "tracking" && !dragging) {
                if (x !in 0f..width.toFloat() || y !in 0f..height.toFloat()) {
                    camera?.pauseTracking()
                    report("lost")
                    return@LiveCamera
                }
                pose.setConcat(change, basePose)
                transformInk()
                move(x, y)
            }
            report(status)
        }, ::report).also { it.start() }
    }

    private fun stop() {
        video.alpha = 0f
        camera?.stop()
        camera = null
        frame = null
        dragging = false
        lastStatus = ""
    }

    private fun transform() {
        val size = frame ?: return
        if (width == 0 || height == 0) return
        rotationDegrees = (display?.rotation ?: 0) * 90
        val w = if (sensor % 180 == 0) size.width else size.height
        val h = if (sensor % 180 == 0) size.height else size.width
        val scale = if (rotationDegrees % 180 == 0) max(width.toFloat() / w, height.toFloat() / h)
            else max(width.toFloat() / h, height.toFloat() / w)
        video.setTransform(Matrix().apply {
            setScale(w * scale / width, h * scale / height, width / 2f, height / 2f)
            postRotate(-rotationDegrees.toFloat(), width / 2f, height / 2f)
        })
        anchor()
    }

    private fun move(x: Float, y: Float) {
        centerX = x
        centerY = y
        ink.translationX = x - width / 2f
        ink.translationY = y - height / 2f
    }

    private fun anchor() {
        val size = frame ?: return
        if (width <= 0 || height <= 0) return
        basePose.set(pose)
        camera?.place(size, (sensor - rotationDegrees + 360) % 360, width, height,
            centerX, centerY, tracking && !dragging)
    }

    fun center() {
        pose.reset()
        transformInk()
        move(width / 2f, height / 2f)
        anchor()
    }
    fun follow(enabled: Boolean) { tracking = enabled; anchor() }
    fun resize(value: Float) { size = value; transformInk() }
    fun angle(value: Float) { degrees = value; transformInk() }
    private fun transformInk() {
        val image = ink.drawable ?: return
        if (width == 0 || height == 0) return
        val w = image.intrinsicWidth.toFloat()
        val h = image.intrinsicHeight.toFloat()
        val fit = minOf(width / w, height / h) * size
        ink.imageMatrix = Matrix().apply {
            setTranslate(-w / 2, -h / 2)
            postScale(fit, fit)
            postRotate(degrees)
            postConcat(pose)
            postTranslate(width / 2f, height / 2f)
        }
    }
    fun opacity(value: Float) { ink.alpha = value }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> { dragging = true; camera?.pauseTracking() }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> dragging = false
        }
        if (event.actionMasked != MotionEvent.ACTION_CANCEL)
            move(event.x.coerceIn(0f, width.toFloat()), event.y.coerceIn(0f, height.toFloat()))
        if (!dragging) anchor()
        return true
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        displays.registerDisplayListener(this, liveUI)
        react.addLifecycleEventListener(this)
        if (react.lifecycleState == LifecycleState.RESUMED) onHostResume()
    }

    override fun onDetachedFromWindow() {
        displays.unregisterDisplayListener(this)
        react.removeLifecycleEventListener(this)
        onHostPause()
        super.onDetachedFromWindow()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        move(if (oldw > 0) centerX * w / oldw else w / 2f, if (oldh > 0) centerY * h / oldh else h / 2f)
        clipBounds = Rect(0, 0, w, h)
        transformInk()
        transform()
    }

    override fun onDisplayChanged(id: Int) {
        if (id == display?.displayId && (display?.rotation ?: 0) * 90 != rotationDegrees) transform()
    }
    override fun onDisplayAdded(id: Int) = Unit
    override fun onDisplayRemoved(id: Int) = Unit
    override fun onHostResume() {
        resumed = true
        if (!video.isAvailable) video.alpha = 1f
        start()
    }
    override fun onHostPause() { resumed = false; stop() }
    override fun onHostDestroy() = onHostPause()
    override fun onSurfaceTextureAvailable(texture: SurfaceTexture, w: Int, h: Int) = start()
    override fun onSurfaceTextureSizeChanged(texture: SurfaceTexture, w: Int, h: Int) = transform()
    override fun onSurfaceTextureUpdated(texture: SurfaceTexture) = Unit
    override fun onSurfaceTextureDestroyed(texture: SurfaceTexture): Boolean {
        stop()
        cameraQueue.post { texture.release() }
        return false
    }
}

internal class LiveManager : SimpleViewManager<InkLive>() {
    override fun getName() = "InkLive"
    override fun createViewInstance(context: ThemedReactContext) = InkLive(context)
    override fun getExportedCustomDirectEventTypeConstants(): Map<String, Any> =
        mapOf("topCameraStatus" to mapOf("registrationName" to "onCameraStatus"),
            "topCaptureResult" to mapOf("registrationName" to "onCaptureResult"))

    @ReactProp(name = "capture")
    fun capture(view: InkLive, value: Int) = view.capture(value)

    @ReactProp(name = "designPath")
    fun path(view: InkLive, value: String?) = view.load(value)
    @ReactProp(name = "inkSize")
    fun size(view: InkLive, value: Float) = view.resize(value)
    @ReactProp(name = "inkOpacity")
    fun opacity(view: InkLive, value: Float) = view.opacity(value)
    @ReactProp(name = "inkAngle")
    fun angle(view: InkLive, value: Float) = view.angle(value)
    @ReactProp(name = "follow")
    fun follow(view: InkLive, value: Boolean) = view.follow(value)
    @ReactProp(name = "recenter")
    fun reset(view: InkLive, value: Int) = view.center()
}
