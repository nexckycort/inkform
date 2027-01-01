import { expect, test } from 'bun:test'
import {
  commit,
  decodeStudio,
  editLayer,
  engineDecoders,
  sample,
} from './index.ts'
import { wrapProfiles, type Wrap } from './wrap.ts'

const extended: Wrap = {
  ...wrapProfiles.Sleeve,
  mesh: Array.from({ length: 9 }, (_, i) => [i / 10, (8 - i) / 10]),
  skin: 0.85,
  cover: 0.3,
  texture: 0.5,
  age: 0.2,
  occlusion: 1,
  pivot: -0.15,
}

test('mesh, joint and skin adjustments round-trip through saved history and fit results', () => {
  const state = sample()
  const base = state.entries[state.index]!.scene
  const updated = commit(state, editLayer(base, 0, { wrap: extended }), 'Mesh')
  const loaded = decodeStudio(JSON.parse(JSON.stringify(updated)))
  expect(loaded).toEqual(updated)
  expect(loaded.entries[state.index]!.scene.layers[0]!.wrap).toEqual(
    wrapProfiles.Flat
  )
  const fit = engineDecoders.fitWrap({
    x: 0,
    y: 0,
    scale: 0.8,
    rotation: 80,
    wrap: extended,
  })
  expect(fit.wrap).toEqual(extended)
})

test('controlled geometry and skin settings reject corrupt payloads', () => {
  const state = sample()
  const base = state.entries[state.index]!.scene
  for (const patch of [
    { mesh: [[0, 0]] },
    { mesh: Array.from({ length: 9 }, () => [1.05, 0]) },
    { mesh: Array.from({ length: 9 }, () => [0, 0, 1]) },
    { skin: 1.01 },
    { cover: -0.1 },
    { joint: -1.1 },
    { pivot: 1.001 },
    { texture: -0.01 },
    { age: 1.001 },
    { occlusion: -0.001 },
  ]) {
    const updated = commit(
      state,
      editLayer(base, 0, { wrap: extended }),
      'Mesh'
    )
    const payload = JSON.parse(JSON.stringify(updated))
    Object.assign(payload.entries[updated.index].scene.layers[0].wrap, patch)
    expect(() => decodeStudio(payload)).toThrow()
  }
})
