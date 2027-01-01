import { expect, test } from 'bun:test'
import { distance, mark } from './ruler'

const preview = { width: 90, height: 120 }

test('measure along either axis or diagonally at print scale', () => {
  const start = mark([], { x: 0, y: 0 }, preview, false)
  expect(distance(start, preview)).toBeUndefined()
  const pair = mark(start, { x: 45, y: 60 }, preview, false)
  expect(distance(pair, { width: 60, height: 80 })).toBeCloseTo(50)
  expect(distance(pair, { width: 120, height: 160 })).toBeCloseTo(100)
  expect(mark(pair, { x: 90, y: 120 }, preview, false)).toEqual([
    { x: 1, y: 1 },
  ])
})

test('keep marks relative to the artwork when mirroring and clip to edges', () => {
  const start = mark([], { x: -3, y: 0 }, preview, true)
  expect(
    distance(mark(start, { x: 90, y: 150 }, preview, false), preview)
  ).toBe(120)
  expect(distance(mark(start, { x: 90, y: 0 }, preview, true), preview)).toBe(
    90
  )
})
