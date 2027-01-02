package cc.evuo.inkform

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.ImageFormat
import android.graphics.Matrix
import android.graphics.SurfaceTexture
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CaptureRequest
import android.media.ImageReader
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.util.Size
import android.view.Surface
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt

internal val cameraQueue by lazy { Handler(HandlerThread("InkLive").apply { start() }.looper) }
internal val liveUI = Handler(Looper.getMainLooper())

internal class LiveCamera(
    context: Context,
    private val texture: SurfaceTexture,
    private val configured: (Size, Int) -> Unit,
    private val motion: (Float, Float, Matrix, String) -> Unit,
    private val error: (String) -> Unit,
) : CameraDevice.StateCallback() {
    private val manager = context.getSystemService(CameraManager::class.java)
    private var camera: CameraDevice? = null
    private var reader: ImageReader? = null
    private var surface: Surface? = null
    private var session: CameraCaptureSession? = null
    @Volatile private var closed = false
    @Volatile private var anchor: Anchor? = null

    private class Anchor(val transform: Matrix, var patch: InkPatch?) {
        var misses = 0
        var reported = false
        val point = FloatArray(2)

        /** Expresses the sensor-space pose in view axes, without its position. */
        fun pose(patch: InkPatch?): Matrix {
            val result = Matrix()
            val m = patch?.pose ?: return result
            result.setValues(floatArrayOf(m[0], m[2], 0f, m[1], m[3], 0f, 0f, 0f, 1f))
            val inverse = Matrix()
            transform.invert(inverse)
            result.preConcat(inverse)
            result.postConcat(transform)
            val values = FloatArray(9).also(result::getValues)
            values[Matrix.MTRANS_X] = 0f
            values[Matrix.MTRANS_Y] = 0f
            return result.apply { setValues(values) }
        }
    }

    fun pauseTracking() { anchor = null }

    fun place(frame: Size, angle: Int, width: Int, height: Int, x: Float, y: Float, follow: Boolean) {
        val rotated = angle % 180 != 0
        val scale = max(
            width.toFloat() / (if (rotated) frame.height else frame.width),
            height.toFloat() / (if (rotated) frame.width else frame.height)
        )
        val transform = Matrix().apply {
            setTranslate(-frame.width / 2f, -frame.height / 2f)
            postRotate(angle.toFloat())
            postScale(scale, scale)
            postTranslate(width / 2f, height / 2f)
        }
        val point = floatArrayOf(x, y)
        val inverse = Matrix()
        if (!transform.invert(inverse)) return
        inverse.mapPoints(point)
        anchor = Anchor(transform, if (follow) InkPatch(point[0].roundToInt(), point[1].roundToInt()) else null)
    }

    private fun frame(source: ImageReader) {
        if (closed) return
        source.acquireLatestImage()?.use { image ->
            val target = anchor ?: return
            val patch = target.patch
            if (patch == null && target.reported) return
            val status = if (patch == null) "manual" else {
                val plane = image.planes[0]
                val valid = patch.follow(plane.buffer, image.width, image.height, plane.rowStride)
                if (!valid && ++target.misses < 3 && target.reported) return
                if (!valid) {
                    target.patch = null
                    "lost"
                } else {
                    target.misses = 0
                    target.point[0] = patch.x.toFloat()
                    target.point[1] = patch.y.toFloat()
                    target.transform.mapPoints(target.point)
                    "tracking"
                }
            }
            target.reported = true
            val x = target.point[0]
            val y = target.point[1]
            val pose = target.pose(patch)
            liveUI.post { if (!closed && anchor === target) motion(x, y, pose, status) }
        }
    }

    @SuppressLint("MissingPermission")
    fun start() {
        cameraQueue.post {
            if (closed) return@post
            try {
                val id = manager.cameraIdList.first {
                    manager.getCameraCharacteristics(it)[CameraCharacteristics.LENS_FACING] ==
                        CameraCharacteristics.LENS_FACING_BACK
                }
                val info = manager.getCameraCharacteristics(id)
                val formats = requireNotNull(info[CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP])
                val yuv = ImageFormat.YUV_420_888
                val sizes = formats.getOutputSizes(yuv).toSet()
                val size = formats.getOutputSizes(SurfaceTexture::class.java)
                    .filter { it in sizes && it.width <= 1920 && it.height <= 1080 }
                    .minBy { abs(it.width - 800) + abs(it.height - 600) }
                val sensor = requireNotNull(info[CameraCharacteristics.SENSOR_ORIENTATION])
                texture.setDefaultBufferSize(size.width, size.height)
                surface = Surface(texture)
                reader = ImageReader.newInstance(size.width, size.height, yuv, 3).apply {
                    setOnImageAvailableListener({ frame(it) }, cameraQueue)
                }
                liveUI.post { if (!closed) configured(size, sensor) }
                manager.openCamera(id, this, cameraQueue)
            } catch (_: SecurityException) { fail("denied") }
              catch (_: Exception) { fail() }
        }
    }

    @Suppress("DEPRECATION")
    override fun onOpened(device: CameraDevice) {
        if (closed) return device.close()
        camera = device
        try {
            val outputs = listOf(requireNotNull(surface), requireNotNull(reader).surface)
            val request = device.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW)
            outputs.forEach(request::addTarget)
            val modes = manager.getCameraCharacteristics(device.id)[CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES]
            val auto = CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE
            if (modes?.contains(auto) == true) request.set(CaptureRequest.CONTROL_AF_MODE, auto)
            device.createCaptureSession(outputs, object : CameraCaptureSession.StateCallback() {
                override fun onConfigured(result: CameraCaptureSession) {
                    if (closed) return result.close()
                    session = result
                    try { result.setRepeatingRequest(request.build(), null, cameraQueue) }
                    catch (_: Exception) { fail() }
                }
                override fun onConfigureFailed(result: CameraCaptureSession) { result.close(); fail() }
            }, cameraQueue)
        } catch (_: Exception) { fail() }
    }

    override fun onDisconnected(device: CameraDevice) { device.close(); fail() }
    override fun onError(device: CameraDevice, code: Int) { device.close(); fail() }

    private fun fail(reason: String = "unavailable") {
        liveUI.post {
            if (!closed) {
                stop()
                error(reason)
            }
        }
    }

    fun stop() {
        closed = true
        anchor = null
        cameraQueue.post {
            session?.close()
            camera?.close()
            reader?.close()
            surface?.release()
        }
    }
}
