import { cc } from 'bun:ffi'
import { expect, test } from 'bun:test'

test('iOS tracker follows translated ink anchors across exposure changes and rejects ambiguous matches', () => {
  const tracker = cc({
    source: new URL(
      '../../modules/inkform-engine/ios/InkPatch.test.c',
      import.meta.url
    ),
    symbols: { checkTracking: { args: [], returns: 'int' } },
  })
  try {
    expect(tracker.symbols.checkTracking()).toBe(0)
  } finally {
    tracker.close()
  }
})
