package cc.evuo.inkform;

import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;

/** Calls the library through JNI and compares its frames with those written by the driver. */
public class BloodEngine {
  static native long open(String models);
  static native boolean close(long handle);
  static native String command(long handle, String dir, String request);
  static native boolean draw(long handle, String dir, String request, ByteBuffer pixels);

  /** Arguments: LIBRARY MODELS ROOT JOBS DRIVER_OUT */
  public static void main(String[] a) throws Exception {
    System.load(a[0]);
    long handle = open(a[1]);
    List<String> jobs = Files.readAllLines(Path.of(a[3]));
    int same = 0;
    for (int i = 0; i < jobs.size(); i++) {
      String[] job = jobs.get(i).split("\t", 4);
      ByteBuffer pixels = ByteBuffer.allocateDirect(Integer.parseInt(job[1]) * Integer.parseInt(job[2]) * 4);
      boolean done = draw(handle, a[2], job[3], pixels);
      byte[] got = new byte[pixels.capacity()];
      pixels.get(got);
      if (done && Arrays.equals(got, Files.readAllBytes(Path.of(a[4], i + ".raw")))) same++;
      else System.out.println("differs: job " + i);
    }
    System.out.println(same + " of " + jobs.size() + " frames equal");
    String error = command(handle, a[2], "{\"op\":\"import\",\"path\":\"/none/Árbol 🌲.png\"}");
    boolean closed = close(handle) && command(handle, a[2], "{\"op\":\"open\"}") == null;
    System.out.println("unicode error: " + error.contains("Árbol 🌲") + ", closed: " + closed);
  }
}
