import { expect, test } from 'bun:test'
import { commit, initial } from '@inkform/core'
import {
  turntablePlan,
  videoPlan,
} from '../../modules/inkform-engine/src/timelapse'
import { profile } from './body-mesh'
import { replayFrames } from './replay'

test('replay follows the saved editing branch without changing undo or redo', () => {
  const start = initial({ width: 200, height: 300, file: 'design.png' })
  const original = start.entries[0].scene
  const middle = { ...original, contrast: 0.2 }
  const end = { ...original, contrast: 0.4 }
  const saved = commit(commit(start, middle, 'First'), end, 'Second')
  const undo = { ...saved, index: 1 }
  expect(replayFrames(start)).toEqual([original])
  expect(replayFrames(undo)).toEqual([original, middle])
  expect(replayFrames(saved)).toEqual([original, middle, end])
  const replacement = { ...original, contrast: 0.6 }
  expect(replayFrames(commit(undo, replacement, 'New branch'))).toEqual([
    original,
    middle,
    replacement,
  ])
  expect(undo.entries).toHaveLength(3)
  expect(undo.index).toBe(1)
})

test('marking a photo as a reference hides it in earlier frames too', () => {
  const start = initial({ width: 200, height: 300, file: 'photo.png' })
  const original = start.entries[0].scene
  const photo = original.layers[0]
  const design = { ...photo, file: 'ink.png' }
  const saved = commit(
    start,
    { ...original, layers: [{ ...photo, reference: true }, design] },
    'Reference'
  )
  expect(replayFrames(saved).map((frame) => frame.layers)).toEqual([
    [],
    [design],
  ])
  expect(original.layers).toEqual([photo])
})

test('undoing a reference flag keeps the photo out of shared history', () => {
  const start = initial({ width: 200, height: 300, file: 'photo.png' })
  const scene = start.entries[0].scene
  const edited = commit(start, { ...scene, contrast: 0.2 }, 'Edit')
  const saved = commit(
    edited,
    {
      ...scene,
      layers: [{ ...scene.layers[0], reference: true }],
    },
    'Reference'
  )
  expect(
    replayFrames({ ...saved, index: 1 }).map((frame) => frame.layers)
  ).toEqual([[], []])
})

test('video fits each step without stretching and holds the last edit', () => {
  const scene = initial({ width: 301, height: 400, file: 'ink.png' }).entries[0]
    .scene
  const plan = videoPlan([{ ...scene, width: 800 }, scene])
  expect([plan.width, plan.height]).toEqual([544, 720])
  expect(plan.frames.map(({ w, h, timeMs }) => [w, h, timeMs])).toEqual([
    [544, 272, 0],
    [542, 720, 350],
  ])
  expect(plan.endMs).toBe(1850)
  expect(() => videoPlan([scene])).toThrow()
  expect(() => videoPlan(Array(61).fill(scene))).toThrow()
})

test('video alignment stays within the encoder limit for odd canvas sizes', () => {
  const scene = initial({ width: 169, height: 11, file: 'ink.png' }).entries[0]
    .scene
  const plan = videoPlan([scene, scene])
  expect([plan.width, plan.height]).toEqual([720, 128])
  expect(plan.frames[0]).toMatchObject({ w: 720, h: 47 })
})

test('a turntable makes one full turn without repeating the first frame', () => {
  const plan = turntablePlan({
    rings: profile('Neck'),
    image: 'turntable-1.png',
    rotation: 30,
    around: 0,
    coverage: 0.5,
    height: 0.5,
    vertical: 0.5,
    opacity: 1,
    skin: [1, 2, 3],
    backdrop: [0, 0, 0],
  })
  expect(plan.width % 16 || plan.height % 16).toBe(0)
  const angles = plan.frames.map((frame) => frame.body.rotation)
  const turn = angles[1] - angles[0]
  expect(angles[0]).toBe(30)
  expect(angles.at(-1)! + turn).toBeCloseTo(390)
  expect(plan.frames.at(-1)!.timeMs).toBeLessThan(plan.endMs)
})
