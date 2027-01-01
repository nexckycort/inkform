import { expect, test } from 'bun:test'
import {
  commit,
  aimLight,
  decodeStudio,
  editLayer,
  neutralGrade,
  defaultLights,
  flatten,
  replace,
  sample,
} from './index.ts'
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
  expect(() => decodeStudio({ ...current, version: 3 })).toThrow('Update')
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

test('version 1 migration keeps every scene and initializes independent layer controls', () => {
  const old = JSON.parse(JSON.stringify(sample()))
  old.version = 1
  for (const entry of old.entries) {
    delete entry.scene.layers[0].grade
    delete entry.scene.layers[0].lights
  }
  const migrated = decodeStudio(old)
  expect(migrated).toEqual(sample())
  expect(migrated.entries[0]!.scene.layers[0]!.lights).not.toBe(
    migrated.entries[1]!.scene.layers[0]!.lights
  )
  expect(() => decodeStudio({ ...old, version: 2 })).toThrow('Missing layer')
})
test('layer adjustments survive saving and undo without affecting siblings', () => {
  const state = sample()
  const base = state.entries[1]!.scene
  const pair = flatten(base, [
    { name: 'A', file: '1.png' },
    { name: 'B', file: '2.png' },
  ])
  const edit = editLayer(pair, 1, {
    grade: { ...neutralGrade(), temperature: 0.8, red: [0.16, 0.55, 0.88] },
    lights: replace(defaultLights(), 0, { power: 0.95 }),
  })
  const next = commit(commit(state, pair, 'Add'), edit, 'Color')
  expect(decodeStudio(JSON.parse(JSON.stringify(next)))).toEqual(next)
  expect(next.entries[2]!.scene).toEqual(pair)
  expect(edit.layers[0]).toBe(pair.layers[0])
  expect(edit.lights).toBe(pair.lights)
  expect(commit(next, edit, 'Same')).toBe(next)
  for (const bad of [
    { temperature: 1.01 },
    { blue: [1, 2, 3] },
    { red: [0, 1] },
  ]) {
    const broken = JSON.parse(JSON.stringify(next))
    Object.assign(broken.entries[3].scene.layers[1].grade, bad)
    expect(() => decodeStudio(broken)).toThrow()
  }
})

test('aiming a light preserves framing, the other lamp and all other targets', () => {
  const base = sample().entries[0]!.scene
  const next = aimLight(base, 0, 1, 3, 4)
  expect(next.layers[0]!.lights[1]).toMatchObject({
    x: 0.6,
    y: 0.8,
    power: 0.8,
  })
  expect(next.layers[0]!.lights[0]).toBe(base.layers[0]!.lights[0])
  expect(next.lights).toBe(base.lights)
  expect(next.angle).toBe(base.angle)
  expect({ ...next.layers[0], lights: base.layers[0]!.lights }).toEqual(
    base.layers[0]!
  )
  const global = aimLight(next, -1, 0, -1, 0)
  expect(global.layers).toBe(next.layers)
  expect(global.lights[0]!.x).toBe(-1)
  expect(
    aimLight(editLayer(base, 0, { visible: false }), 0, 0, 1, 0).layers[0]!
      .lights
  ).toBe(base.layers[0]!.lights)
})
