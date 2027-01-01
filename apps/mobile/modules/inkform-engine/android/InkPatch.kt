package cc.evuo.inkform

import java.nio.ByteBuffer
import kotlin.math.abs

private const val RADIUS = 12
private const val SIDE = 2 * RADIUS + 1
private const val SAMPLES = 81

internal class InkPatch(var x: Int, var y: Int) {
    private val reference = IntArray(SAMPLES)
    private var energy = 0
    private val scores = FloatArray(SIDE * SIDE)

    fun follow(pixels: ByteBuffer, width: Int, height: Int, stride: Int): Boolean {
        val margin = RADIUS + 16
        if (x !in margin until width - margin || y !in margin until height - margin) return false
        if (energy == 0) {
            var i = 0
            for (dy in -16..16 step 4) {
                for (dx in -16..16 step 4) {
                    reference[i++] = pixels[(y + dy) * stride + x + dx].toInt() and 255
                }
            }
            val mean = (reference.sum() + SAMPLES / 2) / SAMPLES
            for (j in reference.indices) {
                reference[j] -= mean
                energy += reference[j] * reference[j]
            }
            referenceSum = reference.sum()
            return energy >= 16 * SAMPLES
        }
        var best = -1
        var score = 0.60f
        for (index in scores.indices) {
            val cx = x + index % SIDE - RADIUS
            val cy = y + index / SIDE - RADIUS
            var sum = 0
            var square = 0
            var product = 0
            var i = 0
            for (dy in -16..16 step 4) {
                var offset = (cy + dy) * stride + cx - 16
                repeat(9) {
                    val value = pixels[offset].toInt() and 255
                    product += reference[i++] * value
                    sum += value
                    square += value * value
                    offset += 4
                }
            }
            val variance = square - sum * sum / SAMPLES
            val dot = product - referenceSum * sum / SAMPLES
            val correlation = if (variance < SAMPLES * 9 || dot <= 0) 0f
                else dot.toFloat() * dot / (energy.toFloat() * variance)
            scores[index] = correlation
            if (correlation > score) {
                score = correlation
                best = index
            }
        }
        if (best < 0) return false
        for (i in scores.indices) {
            if (scores[i] >= score * 0.96f &&
                (abs(i % SIDE - best % SIDE) > 3 || abs(i / SIDE - best / SIDE) > 3)) return false
        }
        x += best % SIDE - RADIUS
        y += best / SIDE - RADIUS
        return true
    }

    private var referenceSum = 0
}
