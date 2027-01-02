import { test, expect } from 'bun:test'
import {
  type Layer,
  engineDecoders,
  sample,
  commit,
  decodeStudio,
  batch,
  moveGroup,
  joinGroup,
  separate,
  separateElements,
  replaceSource,
  setSkinMask,
} from './index.ts'
test('group movement preserves spacing at the edge, respects pins and persists blending', () => {
  const project = sample(),
    base = project.entries[project.index]!.scene
  const parts = separate(base, 0, {
    foreground: '101.png',
    background: '102.png',
  })
  const group = joinGroup(
    batch(parts, [0], { x: 0.5, reference: true }),
    [0, 1]
  )
  const moved = moveGroup(group, 1, 0.75, 0)
  expect(moved.layers[0]!.x).toBe(1)
  expect(moved.layers[1]!.x).toBe(0.5)
  const pinned = batch(moved, [0], { locked: true, blend: 'Overlay' })
  expect(moveGroup(pinned, 1, -0.5, 0)).toBe(pinned)
  const after = commit(project, pinned, 'Layer options')
  expect(decodeStudio(JSON.parse(JSON.stringify(after)))).toEqual(after)
})

const text: Layer['lettering'] = { text: 'Love', font: 'Serif' }

test('a rebuilt background uses new pixels while the subject keeps its source', () => {
  const base = sample().entries[0]!.scene
  const source = { ...base.layers[0]!, lettering: text, x: 0.2 }
  const scene = { ...base, layers: [source] }
  const [background, subject] = separate(scene, 0, {
    foreground: '1.png',
    filled: '2.png',
  }).layers
  expect(background).toMatchObject({ file: '2.png', x: 0.2 })
  expect(background).not.toHaveProperty('mask')
  expect(background).not.toHaveProperty('lettering')
  expect(subject).toEqual({ ...source, name: 'Subject', mask: '1.png' })
})

test('elements become layers in place and never exceed the layer limit', () => {
  const base = sample().entries[0]!.scene
  const layer = base.layers[0]!
  const scene = { ...base, layers: [layer, { ...layer, name: 'Top' }] }
  const next = separateElements(scene, 0, ['1.png', '2.png', '3.png'])
  expect(next.layers.map((l) => l.name)).toEqual([
    'Element 1',
    'Element 2',
    'Element 3',
    'Top',
  ])
  expect(next.layers[1]).toMatchObject({ file: layer.file, mask: '2.png' })
  const full = { ...base, layers: Array(12).fill(layer) }
  expect(separateElements(full, 0, ['1.png', '2.png'])).toBe(full)
  expect(
    separateElements(batch(scene, [0], { locked: true }), 0, ['1.png', '2.png'])
      .layers
  ).toHaveLength(2)
})

test('filled pixels replace the source and stop editable lettering', () => {
  const base = sample().entries[0]!.scene
  const layer = { ...base.layers[0]!, lettering: text, mask: '9.png' }
  const filled = replaceSource({ ...base, layers: [layer] }, 0, '1.png')
  expect(filled.layers[0]).toMatchObject({ file: '1.png', mask: '9.png' })
  expect(filled.layers[0]).not.toHaveProperty('lettering')
})

test('a skin mask persists with the project and clears without a trace', () => {
  const project = sample()
  const base = project.entries[0]!.scene
  const masked = setSkinMask(base, 0, '1.png')
  const saved = commit(project, masked, 'Keep on skin')
  expect(decodeStudio(JSON.parse(JSON.stringify(saved)))).toEqual(saved)
  expect(setSkinMask(masked, 0)).toEqual(base)
  expect(() =>
    decodeStudio(
      JSON.parse(
        JSON.stringify(commit(project, setSkinMask(base, 0, '../x'), 'Bad'))
      )
    )
  ).toThrow()
})

test('a turntable texture is accepted only under its own name and never as a layer', () => {
  const file = 'turntable-1798876662611.png'
  expect(engineDecoders.turntable({ file })).toEqual({ file })
  expect(() => engineDecoders.turntable({ file: '1.png' })).toThrow()
  expect(() => engineDecoders.skinMask({ file })).toThrow()
})
