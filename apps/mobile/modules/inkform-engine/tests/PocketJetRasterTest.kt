package cc.evuo.inkform

import java.io.ByteArrayOutputStream

fun main() {
    for (name in listOf("PJ-863", "Brother PJ-883", "PJ-8630001")) check(PocketJetRaster.supported(name))
    for (name in listOf(null, "PJ-862", "PJ-8630", "PJ-883X", "Other")) check(!PocketJetRaster.supported(name))
    val data = ByteArrayOutputStream()
    PocketJetRaster.write(data) { y, pixels ->
        pixels.fill(-1)
        if (y == 260) {
            pixels[0] = 0
            pixels[7] = 0
            pixels[9] = 0
            pixels[pixels.lastIndex] = 0
        }
    }
    val input = data.toByteArray().inputStream()
    fun expect(vararg bytes: Int) {
        for (b in bytes) check(input.read() == b)
    }
    repeat(700) { expect(0) }
    expect(27,105,97,0,27,64,27,126,112,0,27,126,102,1,27,126,45,0)
    expect(27,126,119,52,1,27,126,104,128,12)
    expect(27,126,74,255,27,126,74,5,27,126,36,0,0,27,126,42,52,1)
    expect(129,64)
    repeat(305) { expect(0) }
    expect(1)
    repeat(11) { expect(27,126,74,255) }
    expect(27,126,74,135,27,126,12)
    check(input.read() == -1)
}
