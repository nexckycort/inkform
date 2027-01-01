package cc.evuo.inkform

import android.content.Context
import android.media.Image
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import org.json.JSONObject
import java.io.File
import java.nio.ByteBuffer

internal fun writeVideo(context: Context, plan: JSONObject): String {
    val width = plan.getInt("width")
    val height = plan.getInt("height")
    require(width in 128..720 && height in 128..720 && width % 16 == 0 && height % 16 == 0)
    val frames = plan.getJSONArray("frames")
    require(frames.length() in 2..60)
    val endUs = plan.getLong("endMs") * 1000
    require(endUs in 1..23_000_000L)
    val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
        setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
        setInteger(MediaFormat.KEY_BIT_RATE, 2_500_000)
        setInteger(MediaFormat.KEY_FRAME_RATE, 10)
        setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
    }
    // Share targets can open the URI after the chooser returns.
    val cutoff = System.currentTimeMillis() - 86_400_000L
    context.cacheDir.listFiles { _, name ->
        name.startsWith("Inkform-timelapse-") && name.endsWith(".mp4")
    }?.forEach { if (it.lastModified() in 1L until cutoff) it.delete() }
    val file = File.createTempFile("Inkform-timelapse-", ".mp4", context.cacheDir)
    var complete = false
    try {
        val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
        try {
            codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            codec.start()
            val muxer = MediaMuxer(file.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            try {
                val root = Engine.root(context).path
                val rgba = ByteBuffer.allocateDirect(width * height * 4)
                val info = MediaCodec.BufferInfo()
                var track = -1
                var next = 0
                var idle = 0
                var lastUs = -1L
                while (true) {
                    check(++idle < 1000) { "Video encoder stalled" }
                    val input = if (next <= frames.length()) codec.dequeueInputBuffer(10000) else -1
                    if (input >= 0) {
                        idle = 0
                        if (next == frames.length()) {
                            codec.queueInputBuffer(input, 0, 0, endUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                        } else {
                            val frame = frames.getJSONObject(next)
                            val time = frame.getLong("timeMs") * 1000
                            require(time > lastUs && time < endUs)
                            lastUs = time
                            val image = checkNotNull(codec.getInputImage(input))
                            fillImage(image, root, frame, rgba, width, height)
                            codec.queueInputBuffer(input, 0, width * height * 3 / 2, time, 0)
                        }
                        next++
                    }
                    val output = codec.dequeueOutputBuffer(info, if (input >= 0) 0L else 10000L)
                    if (output == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                        track = muxer.addTrack(codec.outputFormat)
                        muxer.start()
                    } else if (output >= 0) {
                        idle = 0
                        if (info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) {
                            muxer.writeSampleData(track, checkNotNull(codec.getOutputBuffer(output)), info)
                        }
                        codec.releaseOutputBuffer(output, false)
                        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) break
                    }
                }
                // An empty EOS sample sets the duration of the last still in the MP4 track.
                info.set(0, 0, endUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                muxer.writeSampleData(track, rgba, info)
                muxer.stop()
            } finally { muxer.release() }
        } finally { codec.release() }
        complete = true
        return file.path
    } finally {
        if (!complete) file.delete()
    }
}

private fun fillImage(image: Image, root: String, frame: JSONObject, rgba: ByteBuffer, width: Int, height: Int) {
    val w = frame.getInt("w")
    val h = frame.getInt("h")
    require(w in 1..width && h in 1..height)
    rgba.clear()
    rgba.limit(w * h * 4)
    check(Engine.draw(root, frame.toString(), rgba.slice())) { "Could not render time-lapse" }
    val left = (width - w) / 2
    val top = (height - h) / 2
    val (yPlane, uPlane, vPlane) = image.planes
    val luma = yPlane.buffer
    val u = uPlane.buffer
    val v = vPlane.buffer
    val yStride = yPlane.rowStride
    val uStride = uPlane.rowStride
    val vStride = vPlane.rowStride
    val uStep = uPlane.pixelStride
    val vStep = vPlane.pixelStride
    for (y in 0 until height step 2) {
        for (x in 0 until width step 2) {
            var red = 0
            var green = 0
            var blue = 0
            for (i in 0..3) {
                val px = x + i % 2
                val py = y + i / 2
                var r = 255
                var g = 255
                var b = 255
                if (px in left until left + w && py in top until top + h) {
                    val p = ((py - top) * w + px - left) * 4
                    r = rgba.get(p).toInt() and 255
                    g = rgba.get(p + 1).toInt() and 255
                    b = rgba.get(p + 2).toInt() and 255
                }
                luma.put(py * yStride + px, (16 + ((66*r + 129*g + 25*b + 128) shr 8)).toByte())
                red += r
                green += g
                blue += b
            }
            u.put(y / 2 * uStride + x / 2 * uStep, (128 + ((-38*red - 74*green + 112*blue + 512) shr 10)).toByte())
            v.put(y / 2 * vStride + x / 2 * vStep, (128 + ((112*red - 94*green - 18*blue + 512) shr 10)).toByte())
        }
    }
}
