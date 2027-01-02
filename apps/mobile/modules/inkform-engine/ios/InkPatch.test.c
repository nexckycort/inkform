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

static void surface(uint8_t *pixels, float direction, float squash, float angle, int noise) {
  float c = cosf(direction), d = sinf(direction);
  unsigned seed = 7;
  for (int y = 0; y < height; ++y) {
    for (int x = 0; x < width; ++x) {
      float u = (x - 64) * cosf(angle) + (y - 48) * sinf(angle);
      float v = (y - 48) * cosf(angle) - (x - 64) * sinf(angle);
      float along = (u * c + v * d) / squash, across = v * c - u * d;
      float a = along * c - across * d, b = along * d + across * c;
      seed = seed * 1103515245u + 12345u;
      int grain = noise ? (int)((seed >> 16) % (2 * noise + 1)) - noise : 0;
      pixels[y * stride + x] = 120 + 35*sinf(a*.61f) + 26*cosf(b*.43f)
        + 32*sinf((a+b)*.32f) + 21*cosf((a-b)*.73f) + grain;
    }
  }
}

int checkTilt(void) {
  uint8_t frame[height * stride] = {0};
  for (int axis = 0; axis < 4; ++axis) {
    float direction = axis * .7854f;
    InkPatch patch = {.x = 64, .y = 48};
    for (int i = 0; i <= 10; ++i) {
      float squash = 1 - i * .04f, angle = i * .01f;
      surface(frame, direction, squash, angle, 4);
      if (!InkFollow(&patch, frame, width, height, stride)) return 100 + 20 * axis + i;
      float m[4], worst = 0;
      InkPose(m, patch.angle, patch.scale, patch.tilt);
      float c = cosf(direction), d = sinf(direction), e = squash - 1;
      float s[4] = {1 + e*c*c, e*c*d, e*c*d, 1 + e*d*d};
      float g = cosf(angle), h = sinf(angle);
      float want[4] = {g*s[0] - h*s[1], h*s[0] + g*s[1], g*s[2] - h*s[3], h*s[2] + g*s[3]};
      for (int j = 0; j < 4; ++j) worst = fmaxf(worst, fabsf(m[j] - want[j]));
      if (worst > .09f || abs(patch.x - 64) > 1 || abs(patch.y - 48) > 1) return 200 + 20 * axis + i;
    }
  }
  InkPatch still = {.x = 64, .y = 48};
  for (int i = 0; i < 40; ++i) {
    surface(frame, 0, 1, 0, 2 + i % 5);
    if (!InkFollow(&still, frame, width, height, stride)) return 300;
    if (fabsf(still.tilt[0]) > .04f || fabsf(still.tilt[1]) > .04f) return 301;
  }
  return 0;
}
