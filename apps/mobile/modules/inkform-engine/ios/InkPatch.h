#pragma once
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>

typedef struct {
  int x, y, energy, sum, reference[81];
} InkPatch;

static inline bool InkFollow(InkPatch *p, const uint8_t *pixels, int width, int height, int stride) {
  enum { radius = 12, side = 2 * radius + 1, samples = 81, margin = radius + 16 };
  if (p->x < margin || p->y < margin || p->x >= width - margin || p->y >= height - margin)
    return false;
  if (!p->energy) {
    int i = 0;
    for (int dy = -16; dy <= 16; dy += 4) {
      for (int dx = -16; dx <= 16; dx += 4) {
        int pixel = pixels[(p->y + dy) * stride + p->x + dx];
        p->reference[i++] = pixel;
        p->sum += pixel;
      }
    }
    int mean = (p->sum + samples / 2) / samples;
    p->sum -= mean * samples;
    for (int j = 0; j < samples; ++j) {
      p->reference[j] -= mean;
      p->energy += p->reference[j] * p->reference[j];
    }
    return p->energy >= 16 * samples;
  }
  float scores[side * side], score = 0.60f;
  int best = -1;
  for (int index = 0; index < side * side; ++index) {
    int cx = p->x + index % side - radius, cy = p->y + index / side - radius;
    int sum = 0, square = 0, product = 0, i = 0;
    for (int dy = -16; dy <= 16; dy += 4) {
      const uint8_t *row = pixels + (cy + dy) * stride + cx;
      for (int dx = -16; dx <= 16; dx += 4) {
        int value = row[dx];
        product += p->reference[i++] * value;
        sum += value;
        square += value * value;
      }
    }
    int variance = square - sum * sum / samples;
    int dot = product - p->sum * sum / samples;
    scores[index] = variance < samples * 9 || dot <= 0 ? 0 :
      (float)dot * dot / ((float)p->energy * variance);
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
  p->x += best % side - radius;
  p->y += best / side - radius;
  return true;
}
