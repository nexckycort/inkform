import { expect, test } from 'bun:test'
import { commit, decodeStudio, flatten, replace, sample } from './index.ts'
test('a gesture adds one entry, duplicate updates add none', () => {
  const state = sample()
  const base = state.entries[1]!.scene
  const next = commit(
    state,
    { ...base, layers: replace(base.layers, 0, { scale: 2 }) },
    'Scale'
  )
  expect(state.entries[1]!.scene.layers[0]!.scale).toBe(1)
  expect(next.index).toBe(2)
  expect(commit(next, next.entries[2]!.scene, 'Scale')).toBe(next)
})
test('branching from original drops redo and bounded history keeps original', () => {
  const state = sample()
  const base = state.entries[0]!.scene
  let next = commit(
    { ...state, index: 0 },
    { ...base, contrast: 0.3 },
    'Contrast'
  )
  expect(next.entries.length).toBe(2)
  for (let i = 0; i < 90; i++)
    next = commit(next, { ...base, contrast: i / 100 }, 'Contrast')
  expect(next.entries).toHaveLength(60)
  expect(next.entries[0]).toBe(state.entries[0])
  expect(next.index).toBe(59)
})
test('project schema accepts saved projects and rejects corrupt or newer versions', () => {
  const current = sample()
  expect(decodeStudio(JSON.parse(JSON.stringify(current)))).toEqual(current)
  expect(() => decodeStudio({ ...current, version: 2 })).toThrow('Update')
  expect(() => decodeStudio({ ...current, index: 87 })).toThrow()
  expect(() => decodeStudio({})).toThrow()
})
test('baked layers reset effects once', () => {
  const state = sample()
  const result = flatten(state.entries[1]!.scene, [
    { name: 'Ink', file: '23.png' },
  ])
  expect(result.layers[0]?.file).toBe('23.png')
  expect(result.lights[0]?.power).toBe(0)
})
