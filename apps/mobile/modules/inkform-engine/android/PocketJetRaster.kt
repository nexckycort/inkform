package cc.evuo.inkform

import java.io.OutputStream

internal object PocketJetRaster {
    const val width = 2464
    const val height = 3200
    private const val bytes = width / 8

    fun supported(name: String?) = name != null &&
        Regex("""^(Brother )?PJ-(863|883)(?:[ _-].*|\d{4,})?$""", RegexOption.IGNORE_CASE).matches(name)

    fun write(output: OutputStream, readRow: (Int, IntArray) -> Unit) {
        output.write(ByteArray(700))
        output.write(byteArrayOf(
            27, 105, 97, 0, 27, 64,
            27, 126, 112, 0, 27, 126, 102, 1, 27, 126, 45, 0,
            27, 126, 119, bytes.toByte(), (bytes shr 8).toByte(),
            27, 126, 104, height.toByte(), (height shr 8).toByte()
        ))
        val pixels = IntArray(width)
        val row = ByteArray(bytes)
        val line = byteArrayOf(27, 126, 36, 0, 0, 27, 126, 42, bytes.toByte(), (bytes shr 8).toByte())
        var skip = 0
        fun feed() {
            if (skip > 0) output.write(byteArrayOf(27, 126, 74, skip.toByte()))
            skip = 0
        }
        for (y in 0 until height) {
            readRow(y, pixels)
            var blank = true
            for (i in row.indices) {
                var bits = 0
                for (bit in 0..7) {
                    val pixel = pixels[i * 8 + bit]
                    bits = (bits shl 1) or (if ((pixel and 255) < 128) 1 else 0)
                }
                if (bits != 0) blank = false
                row[i] = bits.toByte()
            }
            if (!blank) {
                feed()
                output.write(line)
                output.write(row)
            }
            if (++skip == 255) feed()
        }
        feed()
        output.write(byteArrayOf(27, 126, 12))
    }
}
