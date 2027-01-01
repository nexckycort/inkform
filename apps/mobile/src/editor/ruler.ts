import { clamp } from '@inkform/core'

type Size = { width: number; height: number }
type Point = { x: number; y: number }
export type Measurement = [] | [Point] | [Point, Point]

export function mark(
  points: Measurement,
  touch: Point,
  preview: Size,
  mirror: boolean
): Measurement {
  const x = clamp(touch.x / preview.width, 0, 1)
  const y = clamp(touch.y / preview.height, 0, 1)
  const point = { x: mirror ? 1 - x : x, y }
  return points.length === 1 ? [points[0], point] : [point]
}

export function distance(points: Measurement, print: Size) {
  if (points.length !== 2) return undefined
  const [a, b] = points
  return Math.hypot((a.x - b.x) * print.width, (a.y - b.y) * print.height)
}
