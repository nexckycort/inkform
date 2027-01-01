import { expect, test } from 'bun:test'
import * as Schema from 'effect/Schema'
import { commit, decodeStudio, editLayer, sample } from './index.ts'
import { letteringSchema } from './lettering.ts'

const decode = Schema.decodeUnknownSync(letteringSchema)
test('lettering preserves old layers and stores local font references without paths', () => {
  const old = { text: 'One\nTwo', font: 'Serif' } as const
  expect(decode(old)).toEqual(old)
  const spec = {
    ...old,
    font: 'Local',
    fontId: 'ab'.repeat(32),
    curve: 1,
    tracking: -1,
    warp: 0.25,
  } as const
  const state = sample()
  const layer = editLayer(state.entries[1]!.scene, 0, { lettering: spec })
  const project = commit(state, layer, 'Lettering')
  expect(decodeStudio(JSON.parse(JSON.stringify(project)))).toEqual(project)
  expect(decode({ ...spec, path: '/private/fonts/custom.ttf' })).toEqual(spec)
  for (const field of [
    { fontId: '../font' },
    { fontId: undefined },
    { curve: 1.1 },
    { tracking: NaN },
    { warp: -2 },
    { text: '1\n2\n3\n4\n5' },
  ]) {
    expect(() => decode({ ...spec, ...field })).toThrow()
  }
})
