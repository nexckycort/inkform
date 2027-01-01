import java.lang.classfile.ClassFile;
import java.lang.classfile.ClassTransform;
import java.lang.classfile.CodeTransform;
import java.lang.classfile.instruction.InvokeInstruction;
import java.lang.constant.ClassDesc;
import java.lang.constant.MethodTypeDesc;
import java.lang.instrument.ClassFileTransformer;
import java.lang.instrument.Instrumentation;
import java.nio.Buffer;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.security.ProtectionDomain;

public final class InkformColors implements ClassFileTransformer {
    public static void premain(String options, Instrumentation instrumentation) {
        instrumentation.addTransformer(new InkformColors());
    }

    @Override
    public byte[] transform(ClassLoader loader, String name, Class<?> type,
                            ProtectionDomain domain, byte[] bytes) {
        if (!"cc/evuo/inkform/InkCanvas".equals(name)) return null;
        var api = ClassFile.of();
        CodeTransform fix = (builder, element) -> {
            if (element instanceof InvokeInstruction call
                    && call.owner().asInternalName().equals("android/graphics/Bitmap")
                    && call.name().equalsString("copyPixelsFromBuffer")
                    && call.type().equalsString("(Ljava/nio/Buffer;)V")) {
                builder.invokestatic(ClassDesc.of("InkformColors"), "toBgra",
                        MethodTypeDesc.ofDescriptor("(Ljava/nio/Buffer;)Ljava/nio/Buffer;"));
                System.err.println("Inkform preview adapted to APKsim BGRA");
            }
            builder.with(element);
        };
        return api.transformClass(api.parse(bytes), ClassTransform.transformingMethodBodies(fix));
    }

    // InkCanvas rewrites the entire scratch buffer on every successful draw.
    public static Buffer toBgra(Buffer source) {
        var pixels = ((ByteBuffer) source).duplicate().order(ByteOrder.nativeOrder());
        for (int offset = pixels.position(); offset < pixels.limit(); offset += 4) {
            int color = pixels.getInt(offset);
            int diff = (color ^ (color >>> 16)) & 0xff;
            pixels.putInt(offset, color ^ diff ^ (diff << 16));
        }
        return source;
    }
}
