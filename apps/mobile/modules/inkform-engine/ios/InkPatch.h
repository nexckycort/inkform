#pragma once
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>

typedef struct {
  int x, y, energy, sum, reference[81];
  float angle, scale;
} InkPatch;

static inline int InkOffsets(int *offsets, int stride, float angle, float scale) {
  float a = cosf(angle) * scale, b = sinf(angle) * scale;
  int i = 0, extent = 0;
  for (int y = -16; y <= 16; y += 4) {
    for (int x = -16; x <= 16; x += 4) {
      int u = (int)lroundf(a*x - b*y), v = (int)lroundf(b*x + a*y);
      if (abs(u) > extent) extent = abs(u);
      if (abs(v) > extent) extent = abs(v);
      offsets[i++] = v * stride + u;
    }
  }
  return extent;
}

static inline float InkScore(const InkPatch *p, const uint8_t *center, const int *offsets) {
  int sum = 0, square = 0, product = 0;
  for (int i = 0; i < 81; ++i) {
    int value = center[offsets[i]];
    product += p->reference[i] * value;
    sum += value;
    square += value * value;
  }
  int variance = square - sum * sum / 81;
  int dot = product - p->sum * sum / 81;
  return variance < 81 * 9 || dot <= 0 ? 0 : (float)dot * dot / ((float)p->energy * variance);
}

static inline bool InkFollow(InkPatch *p, const uint8_t *pixels, int width, int height, int stride) {
  enum { radius = 12, side = 2 * radius + 1 };
  if (!p->energy) p->scale = 1;
  int offsets[81];
  int margin = radius + InkOffsets(offsets, stride, p->angle, p->scale);
  if (p->x < margin || p->y < margin || p->x >= width - margin || p->y >= height - margin)
    return false;
  if (!p->energy) {
    p->sum = 0;
    for (int i = 0; i < 81; ++i) {
      p->reference[i] = pixels[p->y * stride + p->x + offsets[i]];
      p->sum += p->reference[i];
    }
    int mean = (p->sum + 40) / 81;
    p->sum -= mean * 81;
    for (int j = 0; j < 81; ++j) {
      p->reference[j] -= mean;
      p->energy += p->reference[j] * p->reference[j];
    }
    if (p->energy < 16 * 81) { p->energy = 0; return false; }
    return true;
  }
  float scores[side * side], score = 0.28f;
  int best = -1;
  for (int index = 0; index < side * side; ++index) {
    int cx = p->x + index % side - radius, cy = p->y + index / side - radius;
    scores[index] = InkScore(p, pixels + cy * stride + cx, offsets);
    if (scores[index] > score) {
      score = scores[index];
      best = index;
    }
  }
  if (best < 0) return false;
  for (int i = 0; i < side * side; ++i) {
    if (scores[i] >= score * 0.96f &&
        (abs(i % side - best % side) > 3 || abs(i / side - best / side) > 3)) return false;
  }

  // Refine around the translation peak without ever replacing the original template.
  int x = p->x + best % side - radius, y = p->y + best / side - radius;
  float angle = p->angle, scale = p->scale;
  for (float step = 0.06f; step > 0.02f && score < 0.999f; step *= 0.5f) {
    int cx = x, cy = y;
    float baseAngle = angle, baseScale = scale;
    for (int r = -1; r <= 1; ++r) {
      for (int s = -1; s <= 1; ++s) {
        float a = baseAngle + r * step, k = baseScale * (1 + s * step);
        if (k < 0.5f || k > 2) continue;
        int m = InkOffsets(offsets, stride, a, k);
        for (int v = cy - 1; v <= cy + 1; ++v) {
          for (int u = cx - 1; u <= cx + 1; ++u) {
            if (u < m || v < m || u >= width - m || v >= height - m) continue;
            float candidate = InkScore(p, pixels + v * stride + u, offsets);
            if (candidate > score) {
              score = candidate;
              x = u; y = v; angle = a; scale = k;
            }
          }
        }
      }
    }
  }
  if (score < 0.60f) return false;
  p->x = x; p->y = y; p->angle = angle; p->scale = scale;
  return true;
}
