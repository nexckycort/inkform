import { expect, test } from 'bun:test'
import { spanish, translate } from '@inkform/i18n'
import {
  editPlan,
  generateVariants,
  modes as editModes,
  parseModels,
  parseResult,
  upscaleSize,
  uploads,
} from './ai.ts'

const strokes = [{ restore: false, size: 0.2, points: [[0.5, 0.5]] }]
const refs = ['a.png', 'b.png']
const source = { image: 'canvas.png', mask: 'mask.png' }
const image = { file: '123.png', width: 64, height: 72 }
test('input disclosure and file list follow the chosen tool, even with stale photos and masks', () => {
  const reference = editPlan('reference', strokes, refs)
  expect(reference.inputs).toBe('2 references, your prompt')
  expect(uploads(reference, source)).toEqual(
    refs.map((file) => ({ field: 'reference', file }))
  )
  expect(uploads(editPlan('edit', strokes, refs), source)).toEqual([
    { field: 'image', file: 'canvas.png' },
  ])
  expect(
    uploads(editPlan('blend', strokes, refs), source).map((f) => f.file)
  ).toEqual(['canvas.png', ...refs])
  for (const mode of ['region', 'expand', 'repair'] as const) {
    const plan = editPlan(mode, strokes, refs)
    expect(plan.strokes).toEqual(mode === 'expand' ? [] : strokes)
    expect(uploads(plan, source).map((f) => f.field)).toEqual(['image', 'mask'])
    expect(() => uploads(plan, { image: source.image })).toThrow()
  }
})
test('incomplete and canceled requests skip rendering and generation', async () => {
  let calls = 0
  const modes = ['blend', 'region', 'reference', 'repair', 'edit'] as const
  await Promise.all(
    modes.map(async (mode) => {
      const ctrl = new AbortController()
      if (mode === 'edit') ctrl.abort()
      await generateVariants(editPlan(mode, [], []), ['a'], ctrl.signal, {
        prepare: async () => {
          calls++
          return source
        },
        discard: async () => {
          calls++
        },
        generate: async () => {
          calls++
          return image
        },
      })
    })
  )
  expect(calls).toBe(0)
})
test('reference-only generation does not render or upload the canvas and keeps partial successes', async () => {
  const requests: string[] = []
  const result = await generateVariants(
    editPlan('reference', [], refs),
    ['a', 'b'],
    new AbortController().signal,
    {
      prepare: async () => {
        throw new Error('unexpected render')
      },
      discard: async () => {
        throw new Error('unexpected discard')
      },
      generate: async (model, files) => {
        requests.push(model, ...files.map((file) => file.file))
        if (model === 'a') throw new Error('failed')
        return image
      },
    }
  )
  expect(requests).toEqual(['a', ...refs, 'b', ...refs])
  expect(result.variants).toEqual([{ ...image, model: 'b' }])
  expect(result.failures).toEqual(['a · failed'])
})
test('canceling stops later models, removes temporary files and ignores late results', async () => {
  await Promise.all(
    ['prepare', 'generate'].map(async (during) => {
      const ctrl = new AbortController()
      const calls: string[] = []
      const result = await generateVariants(
        editPlan('region', strokes, refs),
        ['a', 'b'],
        ctrl.signal,
        {
          prepare: async () => {
            if (during === 'prepare') ctrl.abort()
            return source
          },
          discard: async (input) => {
            calls.push(input.image)
          },
          generate: async (model) => {
            calls.push(model)
            ctrl.abort()
            return image
          },
        }
      )
      expect(calls).toEqual(
        during === 'prepare' ? [source.image] : ['a', source.image]
      )
      expect(result.variants).toEqual([])
    })
  )
})
test('server responses are bounded and local output size respects the canvas limit', () => {
  for (const bad of [
    [],
    ['a', 'a'],
    ['a', 'b', 'c', 'd', 'e'],
    [' '],
    {},
    null,
  ])
    expect(() => parseModels(bad)).toThrow()
  expect(parseModels(['a', 'b'])).toEqual(['a', 'b'])
  for (const bad of [
    { image: '' },
    { image: true },
    { image: 'x'.repeat(24 * 1024 * 1024 + 1) },
    null,
  ])
    expect(() => parseResult(bad)).toThrow()
  expect(parseResult({ image: 'x' })).toBe('x')
  expect(upscaleSize(image)).toBe('128 × 144')
  expect(upscaleSize({ width: 1500, height: 3000 })).toBe('2048 × 4096')
})

test('localized upload disclosures match the files and keep model identifiers intact', async () => {
  const t = translate.bind(null, 'es')
  for (const [title, description] of Object.values(editModes)) {
    expect(t(title)).not.toBe(title)
    expect(t(description)).not.toBe(description)
  }
  const localized = editPlan('reference', strokes, refs, t)
  expect(localized.inputs).toBe(
    ['2 ' + spanish.references, spanish['your prompt']].join(', ')
  )
  expect(uploads(localized)).toEqual(
    uploads(editPlan('reference', strokes, refs))
  )
  expect(editPlan('region', strokes, refs, t).inputs).toBe(
    [
      spanish['the entire visible canvas'],
      spanish['a mask'],
      spanish['your prompt'],
    ].join(', ')
  )
  const result = await generateVariants(
    localized,
    ['Light'],
    new AbortController().signal,
    {
      prepare: async () => source,
      discard: async () => undefined,
      formatError: t,
      generate: async () => {
        throw new Error('Invalid model response.')
      },
    }
  )
  expect(result.failures).toEqual([
    'Light · ' + spanish['Invalid model response.'],
  ])
})
