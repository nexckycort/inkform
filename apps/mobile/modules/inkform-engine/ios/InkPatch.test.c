#include "InkPatch.h"

enum { width = 128, height = 96, stride = 144 };

static void pattern(uint8_t *pixels, int dx, int dy, int brightness) {
  for (int y = 0; y < height; ++y) {
    for (int x = 0; x < width; ++x) {
      int u = x - dx, v = y - dy;
      pixels[y * stride + x] = ((u * v + u * u + 17 * v) & 127) + brightness;
    }
  }
}

int checkTracking(void) {
  uint8_t frame[height * stride] = {0};
  InkPatch patch = {.x = 64, .y = 48};
  if (InkFollow(&patch, frame, width, height, stride)) return 1;
  pattern(frame, 0, 0, 10);
  InkPatch edge = {.x = 10, .y = 48};
  if (InkFollow(&edge, frame, width, height, stride)) return 2;
  if (!InkFollow(&patch, frame, width, height, stride)) return 3;
  pattern(frame, 7, -5, 47);
  if (!InkFollow(&patch, frame, width, height, stride) || patch.x != 71 || patch.y != 43) return 4;
  pattern(frame, -3, 2, 3);
  if (!InkFollow(&patch, frame, width, height, stride) || patch.x != 61 || patch.y != 50) return 5;
  for (int i = 0; i < height * stride; ++i) frame[i] = 100;
  if (InkFollow(&patch, frame, width, height, stride) || patch.x != 61 || patch.y != 50) return 6;
  for (int i = 0; i < height * stride; ++i) frame[i] = (i % 8) * 20;
  InkPatch stripes = {.x = 64, .y = 48};
  if (!InkFollow(&stripes, frame, width, height, stride)) return 7;
  if (InkFollow(&stripes, frame, width, height, stride)) return 8;
  return 0;
}

static void target(uint8_t *pixels, float angle, float scale, int dx, int dy) {
  for (int y = 0; y < height; ++y) {
    for (int x = 0; x < width; ++x) {
      float u = (x - 64 - dx) / scale, v = (y - 48 - dy) / scale;
      float a = u * cosf(angle) + v * sinf(angle);
      float b = v * cosf(angle) - u * sinf(angle);
      pixels[y * stride + x] = 120 + 35*sinf(a*.61f) + 26*cosf(b*.43f)
        + 32*sinf((a+b)*.32f) + 21*cosf((a-b)*.73f);
    }
  }
}

int checkPose(void) {
  uint8_t frame[height * stride] = {0};
  for (int direction = -1; direction <= 1; direction += 2) {
    InkPatch patch = {.x = 64, .y = 48};
    for (int i = 0; i <= 6; ++i) {
      float angle = direction * i * .06f, scale = 1 + direction * i * .04f;
      target(frame, angle, scale, i, -i);
      if (!InkFollow(&patch, frame, width, height, stride)) return 10 + i;
      if (abs(patch.x - 64 - i) > 1 || abs(patch.y - 48 + i) > 1 ||
          fabsf(patch.angle - angle) > .04f || fabsf(patch.scale - scale) > .04f) return 20 + i;
    }
    InkPatch last = patch;
    for (int i = 0; i < height * stride; ++i) frame[i] = 100;
    if (InkFollow(&patch, frame, width, height, stride) || patch.x != last.x || patch.y != last.y ||
        patch.angle != last.angle || patch.scale != last.scale) return 30;
  }
  return 0;
}
