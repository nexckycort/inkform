import { expect, test } from 'bun:test'
import {
  commit,
  moveLight,
  decodeStudio,
  editLayer,
  neutralGrade,
  defaultLights,
  flatten,
  replace,
  sample,
  tryOn,
  upscaleSize,
  engineDecoders,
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
  expect(() => decodeStudio({ ...current, version: 7 })).toThrow('Update')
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

test('moving a light preserves framing, the other lamp and all other targets', () => {
  const base = sample().entries[0]!.scene
  const next = moveLight(base, 0, 1, { x: 3, y: 0.9 })
  const lamp = next.layers[0]!.lights[1]!
  expect(lamp).toMatchObject({
    x: 1,
    y: 0.9,
    z: base.layers[0]!.lights[1]!.z,
    power: 0.8,
  })
  expect(moveLight(next, 0, 1, { z: -2 }).layers[0]!.lights[1]).toEqual({
    ...lamp,
    z: -1,
  })
  expect(next.layers[0]!.lights[0]).toBe(base.layers[0]!.lights[0])
  expect(next.lights).toBe(base.lights)
  expect(next.angle).toBe(base.angle)
  expect({ ...next.layers[0], lights: base.layers[0]!.lights }).toEqual(
    base.layers[0]!
  )
  const global = moveLight(next, -1, 0, { x: -1 })
  expect(global.layers).toBe(next.layers)
  expect(global.lights[0]!.x).toBe(-1)
  expect(
    moveLight(editLayer(base, 0, { visible: false }), 0, 0, { x: 1 }).layers[0]!
      .lights
  ).toBe(base.layers[0]!.lights)
})

test('v2 history retains its legacy stencil and migrates to independent controls', () => {
  const old = JSON.parse(JSON.stringify(sample()))
  old.version = 2
  for (const { scene } of old.entries) {
    delete scene.stencil
    delete scene.layers[0].ink
    delete scene.layers[0].flip
  }
  old.entries[1].scene.style = 'stencil'
  const state = decodeStudio(old)
  const base = state.entries[1]!.scene
  expect(base.style).toBe('stencil')
  expect(base.layers[0]).toMatchObject({ ink: false, flip: false })
  const next = commit(
    state,
    {
      ...editLayer(base, 0, { ink: true, flip: true }),
      style: 'transfer',
      stencil: { detail: 0.42, weight: 0.4, shade: 0.7 },
    },
    'Stencil'
  )
  expect(decodeStudio(JSON.parse(JSON.stringify(next)))).toEqual(next)
  expect(next.entries[1]!.scene).toEqual(base)
  expect(() => decodeStudio({ ...old, version: 3 })).toThrow()
  const broken = JSON.parse(JSON.stringify(next))
  broken.entries[2].scene.stencil.detail = 1.1
  expect(() => decodeStudio(broken)).toThrow()
})

test('photo placement keeps the editable design available one step back', () => {
  const state = sample()
  const photo = { file: '1001.png', width: 900, height: 1200 }
  const design = { file: '1002.png', width: 800, height: 400 }
  const next = commit(state, tryOn(photo, design), 'Try on photo')
  expect(next.entries[next.index - 1]).toBe(state.entries[state.index])
  const preview = next.entries[next.index]!.scene
  expect(preview.width).toBe(photo.width)
  expect(preview.layers[0]).toMatchObject({ file: photo.file, ink: false })
  expect(preview.layers[1]).toMatchObject({ file: design.file, ink: true })
  expect(decodeStudio(next)).toEqual(next)
})

test('v3 placement migrates flat and wrap changes stay local to the layer and history entry', () => {
  const photo = tryOn(
    { file: '1.png', width: 350, height: 500 },
    { file: '2.png', width: 100, height: 300 }
  )
  const old = JSON.parse(
    JSON.stringify(commit(sample(), photo, 'Try on photo'))
  )
  old.version = 3
  for (const entry of old.entries)
    for (const item of entry.scene.layers) delete item.wrap
  const migrated = decodeStudio(old)
  const base = migrated.entries[migrated.index]!.scene
  expect(base).toEqual(photo)
  expect(base.layers[0]!.wrap).not.toBe(base.layers[1]!.wrap)
  const wrap = { curve: 0.77, taper: 0.36, bend: -0.28, dome: 0.3 }
  const next = editLayer(base, 1, { wrap })
  const history = commit(migrated, next, 'Wrap')
  expect(next.layers[0]).toBe(base.layers[0])
  expect(base.layers[1]!.wrap.curve).toBe(0)
  expect(decodeStudio(JSON.parse(JSON.stringify(history)))).toEqual(history)
  expect(
    commit(history, editLayer(next, 1, { wrap: { ...wrap } }), 'Repeat')
  ).toBe(history)
  expect(() => decodeStudio({ ...old, version: 4 })).toThrow(
    'Missing anatomical wrap'
  )
  for (const bad of [
    { curve: -0.1 },
    { taper: 1.1 },
    { dome: 2 },
    { bend: -1.1 },
  ]) {
    expect(() =>
      decodeStudio(
        commit(
          migrated,
          editLayer(base, 1, { wrap: { ...wrap, ...bad } }),
          'Invalid'
        )
      )
    ).toThrow()
  }
})

test('v4 history migrates without inventing masks, and v5 preserves mask references', () => {
  const legacy = { ...sample(), version: 4 }
  const migrated = decodeStudio(legacy)
  expect(migrated.version).toBe(6)
  expect(migrated.entries).toEqual(legacy.entries)
  const base = migrated.entries[1]!.scene
  const next = commit(migrated, editLayer(base, 0, { mask: '302.png' }), 'Mask')
  expect(decodeStudio(JSON.parse(JSON.stringify(next)))).toEqual(next)
  expect(() =>
    decodeStudio(
      commit(next, editLayer(base, 0, { mask: '../bad.png' }), 'Bad')
    )
  ).toThrow()
  expect(() =>
    decodeStudio(commit(next, { ...base, width: 4097 }, 'Oversize'))
  ).toThrow()
})

test('version 5 lamps keep their direction in front of the subject after migration', () => {
  const project = JSON.parse(JSON.stringify(sample()))
  const scene = project.entries[1].scene
  scene.layers[0].skinMask = '7.png'
  scene.lights[0] = { ...scene.lights[0], x: -0.6, y: 0 }
  for (const entry of project.entries)
    for (const target of [entry.scene, ...entry.scene.layers])
      for (const light of target.lights) delete light.z
  expect(() => decodeStudio(project)).toThrow('Missing light depth')
  for (const entry of project.entries) delete entry.scene.backdrop
  const migrated = decodeStudio({ ...project, version: 5 })
  const next = migrated.entries[1]!.scene
  expect(migrated.version).toBe(6)
  expect(next.lights[0]).toMatchObject({ x: -0.6, y: 0, z: 0.8 })
  expect(next.backdrop).toBe(true)
  expect(() =>
    decodeStudio({
      ...migrated,
      entries: [{ title: 'Old', scene: { ...next, backdrop: undefined } }],
      index: 0,
    })
  ).toThrow()
  expect(next.layers[0]!.skinMask).toBe('7.png')
  expect(next.layers[0]!.lights).toEqual(defaultLights())
  expect(decodeStudio(JSON.parse(JSON.stringify(migrated)))).toEqual(migrated)
})

test('editable lettering persists with the rasterized source in saved designs', () => {
  const state = sample()
  const base = state.entries[1]!.scene
  const letter = editLayer(base, 0, {
    lettering: { font: 'Script', text: 'Moon\nRose' },
  })
  const project = commit(state, letter, 'Lettering')
  expect(decodeStudio(JSON.parse(JSON.stringify(project)))).toEqual(project)
  expect(() =>
    decodeStudio(
      commit(
        state,
        editLayer(base, 0, {
          lettering: { font: 'Hand', text: 'x'.repeat(81) },
        }),
        'Too long'
      )
    )
  ).toThrow()
})

test('local enlargement keeps aspect ratio and stops at the long edge limit', () => {
  expect(upscaleSize({ width: 64, height: 72 })).toBe('128 × 144')
  expect(upscaleSize({ width: 3000, height: 1500 })).toBe('4096 × 2048')
  expect(upscaleSize({ width: 1, height: 4096 })).toBeUndefined()
  expect(
    engineDecoders.upscale({ file: '123.png', width: 4096, height: 2048 }).width
  ).toBe(4096)
  expect(() =>
    engineDecoders.upscale({ file: '123.png', width: 4097, height: 2048 })
  ).toThrow()
})

test('previously saved artwork and history labels open without remote tools', () => {
  const project = sample()
  const label = 'Edit design · example'
  project.entries[1]!.title = label
  project.entries[1]!.scene.layers[0]!.name = label
  expect(decodeStudio(JSON.parse(JSON.stringify(project)))).toEqual(project)
})
