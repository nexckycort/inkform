import { expect, test } from 'bun:test'
import {
  pinchTransform,
  pressureWidth,
  removeMask,
  pinchSample,
  penPressure,
} from './brush.ts'
import { layer, scene, initial, commit } from './index.ts'

const origin = { x: 0, y: 0 }

test('pinch scales and rotates around the moving midpoint on non-square canvases', () => {
  const start = { x: 10, y: 20 }
  const end = { x: 20, y: 30 }
  const adjusted = pinchTransform(
    layer('1.png'),
    100,
    200,
    start,
    end,
    2,
    Math.PI / 2
  )
  expect(adjusted.x).toBeCloseTo(0.6)
  expect(adjusted.y).toBeCloseTo(0.05)
  expect(adjusted.scale).toBe(2)
  expect(adjusted.rotation).toBe(90)
})

test('pinch preserves the anchor at the scale limit and wraps across 180 degrees', () => {
  const active = { ...layer('1.png'), scale: 4, x: 0.5, rotation: 170 }
  const adjusted = pinchTransform(
    active,
    200,
    200,
    origin,
    origin,
    5,
    Math.PI / 6
  )
  expect(adjusted.x).toBeCloseTo(Math.sqrt(3) / 4)
  expect(adjusted.y).toBeCloseTo(0.25)
  expect(adjusted.rotation).toBeCloseTo(-160)
  expect(adjusted.scale).toBe(4)
})

test('mask reset keeps original pixels, history and unaffected layers intact', () => {
  const base = scene({ file: '1.png', width: 400, height: 200 })
  base.layers.push({ ...layer('2.png'), mask: '3.png' })
  const after = removeMask(base, 1)
  expect(after.layers[1]).toEqual(layer('2.png'))
  expect(base.layers[1]!.mask).toBe('3.png')
  expect(after.layers[0]).toBe(base.layers[0])
  expect(removeMask(after, 1)).toBe(after)
})

test('stylus width is bounded and defaults to full diameter for touch', () => {
  expect(pressureWidth(undefined)).toBe(1)
  expect(pressureWidth(0)).toBe(1)
  expect(pressureWidth(0.5)).toBeCloseTo(0.6)
  expect(pressureWidth(1.2)).toBe(1)
})

test('pinch keeps direction when iOS sends the same touches in another order', () => {
  const left = {
    identifier: '2',
    pageX: 10,
    pageY: 44,
    locationX: 10,
    locationY: 4,
  }
  const right = {
    identifier: '11',
    pageX: 110,
    pageY: 44,
    locationX: 3,
    locationY: 39,
  }
  const sample = pinchSample(left, right)
  expect(pinchSample(right, left)).toEqual(sample)
  expect(sample).toEqual({ angle: 0, distance: 100, x: 60, y: 4, pair: '2.11' })
})

test('Android pressure follows the current pointer and matching motion time, even under queued events', () => {
  const samples = [
    { identifier: 0, time: 10, pressure: 0.25 },
    { identifier: 0, time: 12, pressure: 0.5 },
    { identifier: 0, time: 19, pressure: 0.8 },
    { identifier: 1, time: 13, pressure: 1 },
  ]
  expect(penPressure(samples, 0, 13)).toBe(0.5)
  expect(penPressure(samples, 0, 19)).toBe(0.8)
  expect(penPressure(samples, 1, 12)).toBeUndefined()
  expect(penPressure(samples, 0, 45)).toBeUndefined()
  expect(penPressure(samples, 2, 10)).toBeUndefined()
})

test('a frozen transfer and correction overlay share one undo step', () => {
  const studio = initial({ file: '1.png', width: 800, height: 600 })
  const original = studio.entries[0]!.scene
  original.style = 'transfer'
  original.layers[0]!.mask = '4.png'
  original.layers[0]!.rotation = 38
  original.angle = [0.1, -0.12]
  const snapshot = scene({ file: '2.png', width: 800, height: 600 })
  const edited = commit(
    studio,
    { ...snapshot, layers: [...snapshot.layers, layer('3.png', 'Drawing')] },
    'Retouch stencil'
  )
  expect(edited.index).toBe(1)
  expect(edited.entries[0]!.scene).toBe(original)
  expect(edited.entries[1]!.scene.style).toBe('original')
  expect(edited.entries[1]!.scene.angle).toEqual([0, 0])
  expect(edited.entries[1]!.scene.layers.map((l) => l.file)).toEqual([
    '2.png',
    '3.png',
  ])
})
