import { expect, test } from 'bun:test'
import { commit, initial } from '@inkform/core'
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
