package cc.evuo.inkform

import java.nio.ByteBuffer
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin

private const val RADIUS = 12
private const val SIDE = 2 * RADIUS + 1
private const val SAMPLES = 81

internal class InkPatch(var x: Int, var y: Int) {
    private var angle = 0f
    private var scale = 1f
    private var stretch = 0f
    private var shear = 0f
    private val reference = IntArray(SAMPLES)
    private val offsets = IntArray(SAMPLES)
    private var energy = 0
    private var referenceSum = 0
    private val scores = FloatArray(SIDE * SIDE)

    /** Column-major rotation * scale * symmetric stretch. Keep in sync with InkPatch.h. */
    val pose: FloatArray get() = FloatArray(4).also { pose(it, angle, scale, stretch, shear) }
    private val matrix = FloatArray(4)

    private fun pose(m: FloatArray, rotation: Float, size: Float, t: Float, h: Float) {
        val a = cos(rotation) * size
        val b = sin(rotation) * size
        m[0] = a * (1 + t) - b * h
        m[1] = b * (1 + t) + a * h
        m[2] = a * h - b * (1 - t)
        m[3] = b * h + a * (1 - t)
    }

    private fun offsets(stride: Int, rotation: Float, size: Float, t: Float, h: Float): Int {
        val m = matrix
        pose(m, rotation, size, t, h)
        var extent = 0
        var i = 0
        for (dy in -16..16 step 4) {
            for (dx in -16..16 step 4) {
                val u = (m[0] * dx + m[2] * dy).roundToInt()
                val v = (m[1] * dx + m[3] * dy).roundToInt()
                extent = maxOf(extent, abs(u), abs(v))
                offsets[i++] = v * stride + u
            }
        }
        return extent
    }

    private fun correlation(pixels: ByteBuffer, center: Int): Float {
        var sum = 0
        var square = 0
        var product = 0
        for (i in offsets.indices) {
            val value = pixels[center + offsets[i]].toInt() and 255
            product += reference[i] * value
            sum += value
            square += value * value
        }
        val variance = square - sum * sum / SAMPLES
        val dot = product - referenceSum * sum / SAMPLES
        return if (variance < SAMPLES * 9 || dot <= 0) 0f
            else dot.toFloat() * dot / (energy.toFloat() * variance)
    }

    fun follow(pixels: ByteBuffer, width: Int, height: Int, stride: Int): Boolean {
        val margin = RADIUS + offsets(stride, angle, scale, stretch, shear)
        if (x !in margin until width - margin || y !in margin until height - margin) return false
        if (energy == 0) {
            for (i in offsets.indices)
                reference[i] = pixels[y * stride + x + offsets[i]].toInt() and 255
            val mean = (reference.sum() + SAMPLES / 2) / SAMPLES
            for (j in reference.indices) {
                reference[j] -= mean
                energy += reference[j] * reference[j]
            }
            referenceSum = reference.sum()
            if (energy < 16 * SAMPLES) { energy = 0; return false }
            return true
        }
        var best = -1
        var score = 0.28f
        for (index in scores.indices) {
            val cx = x + index % SIDE - RADIUS
            val cy = y + index / SIDE - RADIUS
            scores[index] = correlation(pixels, cy * stride + cx)
            if (scores[index] > score) {
                score = scores[index]
                best = index
            }
        }
        if (best < 0) return false
        for (i in scores.indices) {
            if (scores[i] >= score * 0.96f &&
                (abs(i % SIDE - best % SIDE) > 3 || abs(i / SIDE - best / SIDE) > 3)) return false
        }

        var nextX = x + best % SIDE - RADIUS
        var nextY = y + best / SIDE - RADIUS
        var nextAngle = angle
        var nextScale = scale
        var nextStretch = stretch
        var nextShear = shear
        var step = 0.06f
        while (step > 0.02f && score < 0.999f) {
            val cx = nextX
            val cy = nextY
            val baseAngle = nextAngle
            val baseScale = nextScale
            for (r in -1..1) for (s in -1..1) {
                val a = baseAngle + r * step
                val k = baseScale * (1 + s * step)
                if (k !in 0.5f..2f) continue
                val m = offsets(stride, a, k, nextStretch, nextShear)
                for (v in cy - 1..cy + 1) for (u in cx - 1..cx + 1) {
                    if (u !in m until width - m || v !in m until height - m) continue
                    val candidate = correlation(pixels, v * stride + u)
                    if (candidate > score) {
                        score = candidate
                        nextX = u
                        nextY = v
                        nextAngle = a
                        nextScale = k
                    }
                }
            }
            val tx = nextX
            val ty = nextY
            val baseStretch = nextStretch
            val baseShear = nextShear
            for (i in 0..3) {
                val change = if (i % 2 == 0) -step else step
                val t = baseStretch + if (i < 2) change else 0f
                val h = baseShear + if (i < 2) 0f else change
                if (t * t + h * h > 0.1225f) continue
                val m = offsets(stride, nextAngle, nextScale, t, h)
                for (v in ty - 1..ty + 1) for (u in tx - 1..tx + 1) {
                    if (u !in m until width - m || v !in m until height - m) continue
                    val candidate = correlation(pixels, v * stride + u)
                    // A clear gain is required so noise cannot warp a still design.
                    if (candidate > score + 0.004f) {
                        score = candidate
                        nextX = u
                        nextY = v
                        nextStretch = t
                        nextShear = h
                    }
                }
            }
            step *= 0.5f
        }
        if (score < 0.60f) return false
        x = nextX
        y = nextY
        angle = nextAngle
        scale = nextScale
        stretch = nextStretch
        shear = nextShear
        return true
    }
}
