import { expect, test } from 'bun:test'
import { psdDecoders } from './psd.ts'

test('PSD layer metadata preserves order and validates local sources', () => {
  const base = { name: 'Ink', visible: false, opacity: 0.4, file: '12.png' }
  const doc = {
    width: 4096,
    height: 1,
    layers: [base, { ...base, file: '13.png' }],
  }
  expect(psdDecoders.importPsd(doc)).toEqual(doc)
  for (const layers of [
    [],
    Array.from({ length: 13 }, () => ({ ...base })),
    [{ ...base, file: '../12.png' }],
    [{ ...base, opacity: 2 }],
  ]) {
    expect(() => psdDecoders.importPsd({ ...doc, layers })).toThrow()
  }
  expect(() => psdDecoders.importPsd({ ...doc, height: 4097 })).toThrow()
  expect(() => psdDecoders.exportPsd({ path: '/studio.json' })).toThrow()
  expect(psdDecoders.exportPsd({ path: '/tmp/Inkform-123.psd' }).path).toBe(
    '/tmp/Inkform-123.psd'
  )
})
